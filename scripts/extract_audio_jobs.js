const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "web", "data");
const OUT_FILE = path.join(__dirname, "audio-jobs.json");

const FEMALE = "ru-RU-SvetlanaNeural";
const MALE = "ru-RU-DmitryNeural";

function loadData() {
  const ctx = { window: {} };
  const files = [
    "course-meta.js",
    "diagnostic.js",
    "appendices.js",
    ...fs.readdirSync(DATA_DIR).filter((f) => /^unit-\d+\.js$/.test(f)).sort()
  ];
  for (const f of files) {
    const p = path.join(DATA_DIR, f);
    if (fs.existsSync(p)) vm.runInNewContext(fs.readFileSync(p, "utf8"), ctx, { filename: f });
  }
  return ctx.window.TEXTBOOK_DATA;
}

function cleanForTts(raw, { stripParens = false } = {}) {
  let s = String(raw || "");
  s = s.replace(/\u0301/g, "");
  s = s.replace(/[↗↘|]/g, " ");
  s = s.replace(/\(с\/у\)/gi, "");
  s = s.replace(/(?<![а-яА-ЯёЁ])с\/у(?![а-яА-ЯёЁ])/gi, "санузел");
  s = s.replace(/1-к\.\s*кв\./gi, "однокомнатная квартира");
  s = s.replace(/2-к\.\s*кв\./gi, "двухкомнатная квартира");
  s = s.replace(/3-к\.\s*кв\./gi, "трёхкомнатная квартира");
  s = s.replace(/(\d+)\s*м²/g, "$1 квадратных метров");
  s = s.replace(/(\d+)\s*мин\./g, "$1 минут");
  s = s.replace(/от\s+м\.\s+/gi, "от метро ");
  s = s.replace(/до\s+м\.\s+/gi, "до метро ");
  s = s.replace(/₽/g, "рублей");
  s = s.replace(/\((?:НСВ|СВ|m\.\/f\.|Or:[^)]*|\+[^)]*|lit\.[^)]*|slang|casual|formal)\)/gi, "");
  if (stripParens) s = s.replace(/\([^)]*\)/g, "");
  s = s.replace(/\s*\/\s*/g, ", ");
  s = s.replace(/—\s*/g, "— ").replace(/\s+/g, " ").trim();
  return s;
}

function voiceForGender(gender, fallbackIdx = 0) {
  if (gender === "male") return MALE;
  if (gender === "female") return FEMALE;
  return fallbackIdx % 2 === 0 ? FEMALE : MALE;
}

function main() {
  const data = loadData();
  data.units.sort((a, b) => a.num - b.num);
  const jobs = [];
  jobs.push({ id: "preview_sample", relPath: "audio/shared/preview_sample.mp3", voice: FEMALE, text: "Привет! Давай на ты!" });

  if (data.diagnostic) {
    const readingSec = data.diagnostic.sections.find((s) => s.passage);
    if (readingSec?.passage) jobs.push({ id: "diag_pass", relPath: "audio/shared/diag_pass.mp3", voice: MALE, text: cleanForTts(readingSec.passage.text) });
  }
  if (data.appendices?.mockExam) {
    const m = data.appendices.mockExam;
    jobs.push({ id: "mock_read", relPath: "audio/shared/mock_read.mp3", voice: voiceForGender(m.readingSection.passage.gender, 0), text: cleanForTts(m.readingSection.passage.text) });
    jobs.push({ id: "mock_model", relPath: "audio/shared/mock_model.mp3", voice: MALE, text: cleanForTts(m.writingSection.model) });
  }
  for (const u of data.units) {
    const pad = String(u.num).padStart(2, "0");
    const apfx = `u${pad}`;
    const folder = `audio/unit-${pad}`;
    u.dialogue.lines.forEach((line, i) => jobs.push({ id: `${apfx}_dlg_${String(i).padStart(2, "0")}`, relPath: `${folder}/${apfx}_dlg_${String(i).padStart(2, "0")}.mp3`, voice: voiceForGender(line.gender, i), text: cleanForTts(line.ru) }));
    u.slang.forEach((s, i) => jobs.push({ id: `${apfx}_slang_${String(i).padStart(2, "0")}`, relPath: `${folder}/${apfx}_slang_${String(i).padStart(2, "0")}.mp3`, voice: i % 2 === 0 ? FEMALE : MALE, text: cleanForTts(s.example) }));
    let vi = 0;
    u.vocabGroups.forEach((g) => g.items.forEach((it) => { const id = `${apfx}_vocab_${String(vi).padStart(2, "0")}`; jobs.push({ id, relPath: `${folder}/${id}.mp3`, voice: vi % 2 === 0 ? FEMALE : MALE, text: cleanForTts(it.ru) }); vi++; }));
    u.reading.passages.forEach((p, i) => jobs.push({ id: `${apfx}_read_${String(i).padStart(2, "0")}`, relPath: `${folder}/${apfx}_read_${String(i).padStart(2, "0")}.mp3`, voice: voiceForGender(p.gender, i), text: cleanForTts(p.text) }));
    jobs.push({ id: `${apfx}_model`, relPath: `${folder}/${apfx}_model.mp3`, voice: voiceForGender(u.practice.writingModelGender, u.num), text: cleanForTts(u.practice.writingModel) });
    u.practice.shadowing.forEach((sh, i) => jobs.push({ id: `${apfx}_shad_${String(i).padStart(2, "0")}`, relPath: `${folder}/${apfx}_shad_${String(i).padStart(2, "0")}.mp3`, voice: voiceForGender(sh.gender, i), text: cleanForTts(sh.speak || sh.ru) }));
    u.drills.translations.items.forEach((tr, i) => jobs.push({ id: `${apfx}_tr_${String(i).padStart(2, "0")}`, relPath: `${folder}/${apfx}_tr_${String(i).padStart(2, "0")}.mp3`, voice: i % 2 === 0 ? FEMALE : MALE, text: cleanForTts(tr.model, { stripParens: true }) }));
  }
  fs.writeFileSync(OUT_FILE, JSON.stringify(jobs, null, 2), "utf8");
  console.log(`Extracted ${jobs.length} audio jobs across ${data.units.length} units.`);
}

main();
