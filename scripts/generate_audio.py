"""
High-speed, resilient batched 64 kbps mono MP3 generator for Живой русский: B1
Requires: pip install edge-tts imageio-ffmpeg
"""
import asyncio
import json
import random
import re
import sys
import tempfile
import time
from pathlib import Path

import edge_tts
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "web"
JOBS_FILE = Path(__file__).resolve().parent / "audio-jobs.json"
MANIFEST_FILE = WEB_DIR / "data" / "audio-manifest.js"
FFMPEG_EXE = imageio_ffmpeg.get_ffmpeg_exe()

SENTINEL_TEXT = "Конец блока."
MAX_CLIPS_PER_BATCH = 18
MAX_CHARS_PER_BATCH = 1350
CONCURRENCY = 10
ENC_CONCURRENCY = 4
MAX_NET_RETRIES = 45


def normalize_sent(s: str) -> str:
    return re.sub(r"[^а-яёa-z0-9]+", " ", s.lower()).strip()


def ensure_terminal_punct(text: str) -> str:
    t = text.strip()
    return "." if not t else (t if t[-1] in ".!?…" else t + ".")


async def encode_slice(src_mp3: Path, dst_mp3: Path, enc_sem: asyncio.Semaphore, start_s: float = None, end_s: float = None):
    dst_mp3.parent.mkdir(parents=True, exist_ok=True)
    cmd = [FFMPEG_EXE, "-y", "-loglevel", "error", "-i", str(src_mp3)]
    if start_s is not None and end_s is not None:
        cmd += ["-ss", f"{start_s:.3f}", "-to", f"{end_s:.3f}"]
    cmd += ["-ac", "1", "-ar", "24000", "-b:a", "64k", "-codec:a", "libmp3lame", str(dst_mp3)]
    async with enc_sem:
        proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        _, stderr = await proc.communicate()
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg error: {stderr.decode('utf-8', 'ignore')}")


async def synth_with_boundaries(text: str, voice: str):
    last_err = None
    for attempt in range(1, MAX_NET_RETRIES + 1):
        try:
            comm = edge_tts.Communicate(text, voice, boundary="SentenceBoundary", max_retries=0, connect_timeout=8, receive_timeout=25)
            audio_chunks, events = bytearray(), []
            async for ch in comm.stream():
                if ch["type"] == "audio":
                    audio_chunks.extend(ch["data"])
                elif ch["type"] == "SentenceBoundary":
                    events.append(ch)
            if len(audio_chunks) < 500:
                raise RuntimeError("Empty audio returned")
            return bytes(audio_chunks), events, attempt
        except Exception as e:
            last_err = e
            await asyncio.sleep(random.uniform(0.15, 0.7))
    raise RuntimeError(f"TTS failed after {MAX_NET_RETRIES} attempts: {last_err}")


async def generate_single(job: dict, sem: asyncio.Semaphore, enc_sem: asyncio.Semaphore, stats: dict):
    out_path = WEB_DIR / job["relPath"]
    if out_path.exists() and out_path.stat().st_size > 1500:
        stats["skipped"] += 1
        return
    tmp_raw = None
    try:
        async with sem:
            raw_bytes, _, _ = await synth_with_boundaries(job["text"], job["voice"])
        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
            tf.write(raw_bytes)
            tmp_raw = Path(tf.name)
        await encode_slice(tmp_raw, out_path, enc_sem)
        stats["done"] += 1
    except Exception as e:
        stats["failed"] += 1
        stats["errors"].append({"id": job["id"], "error": str(e)})
    finally:
        if tmp_raw and tmp_raw.exists():
            tmp_raw.unlink(missing_ok=True)


async def process_batch(batch_idx: int, total_batches: int, voice: str, batch_jobs: list[dict], sem: asyncio.Semaphore, enc_sem: asyncio.Semaphore, stats: dict):
    if len(batch_jobs) == 1:
        await generate_single(batch_jobs[0], sem, enc_sem, stats)
        return
    combined_text = "\n\n".join(x for j in batch_jobs for x in (ensure_terminal_punct(j["text"]), SENTINEL_TEXT))
    boundary_mismatch, tmp_raw = False, None
    try:
        async with sem:
            raw_bytes, events, _ = await synth_with_boundaries(combined_text, voice)
        sentinel_norm = normalize_sent(SENTINEL_TEXT)
        sentinel_indices = [i for i, ev in enumerate(events) if normalize_sent(ev.get("text", "")) == sentinel_norm]
        if len(sentinel_indices) != len(batch_jobs):
            boundary_mismatch = True
        else:
            with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
                tf.write(raw_bytes)
                tmp_raw = Path(tf.name)
            prev_ev_idx, slices = 0, []
            for job, sent_ev_idx in zip(batch_jobs, sentinel_indices):
                clip_evs = events[prev_ev_idx:sent_ev_idx]
                prev_ev_idx = sent_ev_idx + 1
                if not clip_evs:
                    boundary_mismatch = True
                    break
                start_s = max(0.0, clip_evs[0]["offset"] / 1e7 - 0.04)
                raw_end_s = (clip_evs[-1]["offset"] + clip_evs[-1]["duration"]) / 1e7
                sent_start_s = events[sent_ev_idx]["offset"] / 1e7
                end_s = min(raw_end_s + 0.14, max(raw_end_s + 0.02, sent_start_s - 0.04))
                slices.append((job, start_s, end_s))
            if not boundary_mismatch:
                await asyncio.gather(*(encode_slice(tmp_raw, WEB_DIR / job["relPath"], enc_sem, s, e) for job, s, e in slices))
                stats["done"] += len(slices)
                return
    except Exception as e:
        stats["failed"] += len(batch_jobs)
        stats["errors"].append({"batch": batch_idx, "error": str(e)})
        return
    finally:
        if tmp_raw and tmp_raw.exists():
            tmp_raw.unlink(missing_ok=True)
    if boundary_mismatch:
        for j in batch_jobs:
            await generate_single(j, sem, enc_sem, stats)


def build_batches(jobs: list[dict]):
    by_voice = {}
    for j in jobs:
        by_voice.setdefault(j["voice"], []).append(j)
    batches = []
    for voice, vjobs in by_voice.items():
        cur, cur_chars = [], 0
        for j in vjobs:
            jlen = len(j["text"]) + len(SENTINEL_TEXT) + 4
            if cur and (len(cur) >= MAX_CLIPS_PER_BATCH or cur_chars + jlen > MAX_CHARS_PER_BATCH):
                batches.append((voice, cur))
                cur, cur_chars = [], 0
            cur.append(j)
            cur_chars += jlen
        if cur:
            batches.append((voice, cur))
    return batches


async def main():
    jobs = json.loads(JOBS_FILE.read_text(encoding="utf-8"))
    force = "--force" in sys.argv
    pending = [j for j in jobs if force or not (WEB_DIR / j["relPath"]).exists() or (WEB_DIR / j["relPath"]).stat().st_size <= 1500]
    batches = build_batches(pending)
    stats = {"pending": len(pending), "done": 0, "skipped": len(jobs) - len(pending), "failed": 0, "errors": []}
    sem, enc_sem = asyncio.Semaphore(CONCURRENCY), asyncio.Semaphore(ENC_CONCURRENCY)
    await asyncio.gather(*(process_batch(i + 1, len(batches), v, bj, sem, enc_sem, stats) for i, (v, bj) in enumerate(batches)))
    manifest = {j["id"]: j["relPath"] for j in jobs if (WEB_DIR / j["relPath"]).exists() and (WEB_DIR / j["relPath"]).stat().st_size > 1000}
    MANIFEST_FILE.write_text("window.AUDIO_MANIFEST = " + json.dumps(manifest, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
    print(f"Manifest clips: {len(manifest)}/{len(jobs)} | Failed: {stats['failed']}")


if __name__ == "__main__":
    asyncio.run(main())
