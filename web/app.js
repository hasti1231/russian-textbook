(() => {
  const DATA = window.TEXTBOOK_DATA;
  const AUDIO_MANIFEST = window.AUDIO_MANIFEST || {};
  const STORAGE_KEY = "zhivoy_russkiy_b1_state_v2";

  // Ensure units are sorted by unit number
  DATA.units.sort((a, b) => a.num - b.num);

  const defaultState = {
    view: "unit-01", // "home" | "diagnostic" | "unit-01".."unit-12" | "grammar-ref" | "glossary" | "mock-exam"
    showStress: true,
    darkMode: false,
    ttsRate: 0.9,
    voiceURI: "__mp3__",
    completedSections: {},
    diagAnswers: {},
    mockAnswers: {},
    unitAnswers: {},
    unitDrafts: {},
    translationRatings: {},
    checklist: {},
    flashcardMastered: {},
    showAllTranslations: false,
    slangFilter: "ALL",
    vocabTab: "table",
    glossaryTab: "vocab",
    glossaryUnit: "ALL",
    glossaryQuery: ""
  };

  const COURSE_MODULES = [
    "Module 1: Everyday Life, People & Opinions",
    "Module 2: Movement, Travel & Survival",
    "Module 3: Work, Studies & Complex Ideas",
    "Module 4: Media, Culture & Bridging to B2"
  ];

  const UNIT_SECTIONS = [
    { key: "goals", num: 1, label: "1. Goals", short: "Unit Goals" },
    { key: "dialogue", num: 2, label: "2. Dialogue", short: "Dialogue" },
    { key: "slang", num: 3, label: "3. Жива́я речь (Slang)", short: "Slang & Spoken" },
    { key: "vocab", num: 4, label: "4. Vocabulary & Cards", short: "Vocabulary & Cards" },
    { key: "grammar", num: 5, label: "5. Grammar Workshop", short: "Grammar Workshop" },
    { key: "reading", num: 6, label: "6. Reading & Culture", short: "Reading & Culture" },
    { key: "practice", num: 7, label: "7. Writing & Speaking", short: "Writing & Speaking" },
    { key: "drills", num: 8, label: "8. Self-Check Drills", short: "Self-Check Drills" }
  ];

  let state = loadState();
  const expandedGroups = new Set(["front", "mod-0", "mod-1", "mod-2", "mod-3", "back"]);
  const expandedUnits = new Set(state.view && state.view.startsWith("unit-") ? [state.view] : ["unit-01"]);
  const originalTextMap = new WeakMap();
  let activeBlankInput = null;
  let dialoguePlaying = false;
  let audioSeq = 0;
  let sharedAudio = typeof Audio !== "undefined" ? new Audio() : null;
  if (sharedAudio) {
    sharedAudio.preload = "auto";
    sharedAudio.playsInline = true;
  }
  let timerInterval = null;
  let timerSeconds = 120;
  let fcIndex = 0;
  let fcFlipped = false;
  let fcDeck = [];

  function createFreshDefaultState() {
    return {
      ...defaultState,
      completedSections: {},
      diagAnswers: {},
      mockAnswers: {},
      unitAnswers: {},
      unitDrafts: {},
      translationRatings: {},
      checklist: {},
      flashcardMastered: {}
    };
  }

  function loadState() {
    try {
      const rawV2 = localStorage.getItem(STORAGE_KEY);
      if (rawV2) return { ...createFreshDefaultState(), ...JSON.parse(rawV2) };
      const rawV1 = localStorage.getItem("zhivoy_russkiy_b1_state_v1");
      if (rawV1) {
        const parsed = JSON.parse(rawV1);
        // Upgrade smoothly to Studio MP3 default when migrating from v1
        return { ...createFreshDefaultState(), ...parsed, voiceURI: "__mp3__" };
      }
      return createFreshDefaultState();
    } catch {
      return createFreshDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage errors
    }
    updateProgressWidget();
  }

  // Progress Export / Import Engine (Compact JSON -> Gzip -> URL-safe Base64)
  const SYNC_PREFIX_GZIP = "ZRB1-G:";
  const SYNC_PREFIX_RAW = "ZRB1-1:";
  const SYNC_PRIMITIVE_KEYS = [
    "view", "showStress", "darkMode", "ttsRate", "voiceURI",
    "showAllTranslations", "slangFilter", "vocabTab",
    "glossaryTab", "glossaryUnit", "glossaryQuery"
  ];
  const SYNC_MAP_KEYS = [
    "completedSections", "diagAnswers", "mockAnswers", "unitAnswers", "unitDrafts",
    "translationRatings", "checklist", "flashcardMastered"
  ];
  const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

  function isPlainObject(v) {
    return !!v && typeof v === "object" && !Array.isArray(v);
  }

  function buildCompactPayload(srcState) {
    const payload = { _app: "zrb1", _v: 2 };
    SYNC_PRIMITIVE_KEYS.forEach((k) => {
      if (srcState[k] !== undefined && srcState[k] !== defaultState[k]) {
        payload[k] = srcState[k];
      }
    });
    SYNC_MAP_KEYS.forEach((k) => {
      const m = srcState[k];
      if (!isPlainObject(m)) return;
      const clean = {};
      let count = 0;
      Object.keys(m).forEach((mk) => {
        if (UNSAFE_KEYS.has(mk)) return;
        const val = m[mk];
        if (val === undefined || val === null) return;
        if ((k === "checklist" || k === "flashcardMastered" || k === "completedSections") && !val) return;
        if (k === "unitDrafts" && typeof val === "string" && val.trim() === "") return;
        clean[mk] = val;
        count++;
      });
      if (count > 0) payload[k] = clean;
    });
    return payload;
  }

  function bytesToBase64Url(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64UrlToBytes(str) {
    const clean = str.replace(/\s+/g, "");
    if (!clean || /[^A-Za-z0-9\-_=]/.test(clean)) {
      throw new Error("Sync code contains invalid characters.");
    }
    const norm = clean.replace(/-/g, "+").replace(/_/g, "/");
    const pad = norm.length % 4 ? "=".repeat(4 - (norm.length % 4)) : "";
    const bin = atob(norm + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function gzipBytes(bytes) {
    const cs = new CompressionStream("gzip");
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function gunzipBytes(bytes) {
    const ds = new DecompressionStream("gzip");
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function encodeProgressCode(srcState = state) {
    const json = JSON.stringify(buildCompactPayload(srcState));
    const rawBytes = new TextEncoder().encode(json);
    if (typeof CompressionStream === "function" && typeof Response === "function") {
      try {
        const gzBytes = await gzipBytes(rawBytes);
        if (gzBytes.length < rawBytes.length) {
          return SYNC_PREFIX_GZIP + bytesToBase64Url(gzBytes);
        }
      } catch {
        // Fall through to raw UTF-8 encoding
      }
    }
    return SYNC_PREFIX_RAW + bytesToBase64Url(rawBytes);
  }

  function sanitizeImportedState(rawObj) {
    const source = isPlainObject(rawObj) && isPlainObject(rawObj.state) && rawObj.format === "zhivoy-russkiy-b1-backup"
      ? rawObj.state
      : rawObj;
    if (!isPlainObject(source)) {
      throw new Error("Backup data is not a valid object.");
    }

    const recognized = source._app === "zrb1" ||
      rawObj.format === "zhivoy-russkiy-b1-backup" ||
      SYNC_MAP_KEYS.some((k) => k in source) ||
      SYNC_PRIMITIVE_KEYS.some((k) => k in source);
    if (!recognized) {
      throw new Error("This doesn't look like a Живо́й ру́сский B1 backup.");
    }

    const out = createFreshDefaultState();
    SYNC_PRIMITIVE_KEYS.forEach((k) => {
      if (source[k] === undefined) return;
      if (typeof source[k] === typeof defaultState[k]) {
        if (k === "ttsRate" && !(source[k] > 0.4 && source[k] <= 2.0)) return;
        out[k] = source[k];
      }
    });
    SYNC_MAP_KEYS.forEach((k) => {
      const m = source[k];
      if (!isPlainObject(m)) {
        out[k] = {};
        return;
      }
      const clean = {};
      Object.keys(m).forEach((mk) => {
        if (UNSAFE_KEYS.has(mk)) return;
        const val = m[mk];
        if (k === "diagAnswers" || k === "mockAnswers") {
          if (typeof val === "number" && Number.isInteger(val) && val >= 0) clean[mk] = val;
        } else if (k === "unitAnswers") {
          if (typeof val === "number" && Number.isInteger(val) && val >= 0) clean[mk] = val;
          else if (isPlainObject(val) && typeof val.correct === "boolean") clean[mk] = { correct: val.correct };
        } else if (k === "unitDrafts" || k === "translationRatings") {
          if (typeof val === "string") clean[mk] = val;
        } else if (k === "checklist" || k === "flashcardMastered" || k === "completedSections") {
          if (typeof val === "boolean") clean[mk] = val;
        }
      });
      out[k] = clean;
    });
    return out;
  }

  async function decodeProgressInput(rawText) {
    const trimmed = String(rawText || "").trim();
    if (!trimmed) throw new Error("Paste a sync code or upload a backup file first.");

    let jsonStr;
    if (trimmed.startsWith(SYNC_PREFIX_GZIP)) {
      if (typeof DecompressionStream !== "function" || typeof Response !== "function") {
        throw new Error("This browser can't decompress gzip sync codes. Use a .json backup file instead.");
      }
      const gzBytes = base64UrlToBytes(trimmed.slice(SYNC_PREFIX_GZIP.length));
      const rawBytes = await gunzipBytes(gzBytes);
      jsonStr = new TextDecoder().decode(rawBytes);
    } else if (trimmed.startsWith(SYNC_PREFIX_RAW)) {
      const rawBytes = base64UrlToBytes(trimmed.slice(SYNC_PREFIX_RAW.length));
      jsonStr = new TextDecoder().decode(rawBytes);
    } else if (trimmed.startsWith("{")) {
      jsonStr = trimmed;
    } else {
      throw new Error("Unrecognized backup format. Codes start with ZRB1-G: or ZRB1-1: (or JSON).");
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      throw new Error("Backup data appears truncated or corrupted.");
    }
    return sanitizeImportedState(parsed);
  }

  function mergeStates(localState, incomingState) {
    const merged = { ...localState };
    merged.diagAnswers = { ...localState.diagAnswers, ...incomingState.diagAnswers };
    merged.mockAnswers = { ...localState.mockAnswers, ...incomingState.mockAnswers };

    const mergedUnitAns = { ...localState.unitAnswers };
    Object.keys(incomingState.unitAnswers).forEach((k) => {
      const loc = mergedUnitAns[k];
      const inc = incomingState.unitAnswers[k];
      if (isPlainObject(loc) && loc.correct && isPlainObject(inc) && !inc.correct) {
        return; // Keep already-correct fill-in-the-blank
      }
      mergedUnitAns[k] = inc;
    });
    merged.unitAnswers = mergedUnitAns;

    const mergedDrafts = { ...localState.unitDrafts };
    Object.keys(incomingState.unitDrafts).forEach((k) => {
      if (incomingState.unitDrafts[k].trim() !== "") mergedDrafts[k] = incomingState.unitDrafts[k];
    });
    merged.unitDrafts = mergedDrafts;

    merged.translationRatings = { ...localState.translationRatings, ...incomingState.translationRatings };

    const mergedCheck = { ...localState.checklist };
    Object.keys(incomingState.checklist).forEach((k) => {
      mergedCheck[k] = Boolean(mergedCheck[k] || incomingState.checklist[k]);
    });
    merged.checklist = mergedCheck;

    const mergedCards = { ...localState.flashcardMastered };
    Object.keys(incomingState.flashcardMastered).forEach((k) => {
      mergedCards[k] = Boolean(mergedCards[k] || incomingState.flashcardMastered[k]);
    });
    merged.flashcardMastered = mergedCards;

    const mergedSections = { ...(localState.completedSections || {}) };
    Object.keys(incomingState.completedSections || {}).forEach((k) => {
      mergedSections[k] = Boolean(mergedSections[k] || incomingState.completedSections[k]);
    });
    merged.completedSections = mergedSections;

    return merged;
  }

  function summarizeProgress(st = state) {
    const courseSec = getCourseSectionStats(st);
    let drillsDone = 0;
    let drillsTotal = 0;
    DATA.units.forEach((u) => {
      drillsTotal +=
        u.drills.fillBlanks.items.length +
        u.drills.grammarMc.items.length +
        u.drills.registerRadar.items.length +
        u.drills.translations.items.length;
      u.drills.fillBlanks.items.forEach((it) => { if (st.unitAnswers[it.id]?.correct) drillsDone++; });
      u.drills.grammarMc.items.forEach((it) => { if (st.unitAnswers[it.id] !== undefined) drillsDone++; });
      u.drills.registerRadar.items.forEach((it) => { if (st.unitAnswers[it.id] !== undefined) drillsDone++; });
      u.drills.translations.items.forEach((it) => { if (st.translationRatings[it.id]) drillsDone++; });
    });
    const mastered = Object.values(st.flashcardMastered || {}).filter(Boolean).length;
    const drafts = Object.values(st.unitDrafts || {}).filter((v) => typeof v === "string" && v.trim()).length;
    const exams = Object.keys(st.diagAnswers || {}).length + Object.keys(st.mockAnswers || {}).length;
    return {
      sectionsDone: courseSec.done,
      sectionsTotal: courseSec.total,
      drillsDone,
      drillsTotal,
      mastered,
      drafts,
      exams
    };
  }

  function copyTextRobust(text, fallbackTextarea) {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => copyViaExecCommand(text, fallbackTextarea));
    }
    return Promise.resolve(copyViaExecCommand(text, fallbackTextarea));
  }

  function copyViaExecCommand(text, textarea) {
    if (!textarea) return false;
    try {
      textarea.value = text;
      textarea.focus();
      textarea.select();
      if (typeof textarea.setSelectionRange === "function") textarea.setSelectionRange(0, text.length);
      return Boolean(document.execCommand && document.execCommand("copy"));
    } catch {
      return false;
    }
  }

  function stripStress(str) {
    return String(str || "").replace(/([а-яА-Я])\u0301/g, "$1");
  }

  function normalizeRussian(str) {
    return stripStress(str)
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[.,!?;:«»"()—-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  // Stress-Mark DOM Transformer (preserves scroll, inputs & quiz state!)
  function applyStressMode(root = document.body) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA" || tag === "INPUT" || tag === "OPTION") {
          return NodeFilter.FILTER_REJECT;
        }
        if (parent.closest("#stress-toggle")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && /\u0301/.test(node.nodeValue) && !originalTextMap.has(node)) {
        originalTextMap.set(node, node.nodeValue);
      }
      if (originalTextMap.has(node)) {
        const orig = originalTextMap.get(node);
        node.nodeValue = state.showStress ? orig : stripStress(orig);
      }
    }

    const btn = document.getElementById("stress-toggle");
    if (btn) {
      btn.classList.toggle("active", state.showStress);
      btn.querySelector(".pill-label").textContent = state.showStress ? "Stress: ON" : "Stress: OFF";
    }
  }

  // Audio Engine: Prefers pre-generated 64 kbps Svetlana/Dmitry MP3s, falls back cleanly to Web Speech API
  function hasStudioMp3s() {
    return Object.keys(AUDIO_MANIFEST).length > 0;
  }

  function getRussianVoices() {
    if (!("speechSynthesis" in window)) return [];
    const all = window.speechSynthesis.getVoices() || [];
    const ru = all.filter(
      (v) =>
        (v.lang && v.lang.toLowerCase().startsWith("ru")) ||
        /russian|русск/i.test(v.name || "")
    );
    return ru.sort((a, b) => {
      const score = (v) =>
        (/natural|neural/i.test(v.name) ? 3 : 0) +
        (/online|google/i.test(v.name) ? 2 : 0) +
        (v.lang.toLowerCase() === "ru-ru" ? 1 : 0);
      return score(b) - score(a);
    });
  }

  function formatVoiceLabel(v) {
    return v.name
      .replace(/^Microsoft\s+/i, "")
      .replace(/\s*-\s*Russian\s*\(Russia\)/i, "")
      .replace(/\s*\(Russian,\s*Russia\)/i, "")
      .replace(/\s+Online\s+\(Natural\)/i, " (Natural)")
      .trim();
  }

  function populateVoiceSelector() {
    const select = document.getElementById("voice-select");
    if (!select) return;
    const ruVoices = getRussianVoices();
    const mp3Ready = hasStudioMp3s();
    const options = [];

    if (mp3Ready) {
      options.push({ value: "__mp3__", label: "Studio MP3 (Svetlana & Dmitry)" });
    }
    ruVoices.forEach((v) => {
      options.push({ value: v.voiceURI, label: `Browser: ${formatVoiceLabel(v)}` });
    });
    if (!options.length) {
      options.push({ value: "", label: "Browser Default (ru-RU)" });
    }

    if (!options.some((o) => o.value === state.voiceURI)) {
      state.voiceURI = options[0].value;
    }

    select.innerHTML = options
      .map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
      .join("");
    select.value = state.voiceURI;
  }

  function stopAudio() {
    audioSeq++;
    dialoguePlaying = false;
    if (sharedAudio) {
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      sharedAudio.pause();
      try { sharedAudio.currentTime = 0; } catch {}
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    document.querySelectorAll(".dialogue-line.speaking-now").forEach((el) => el.classList.remove("speaking-now"));
    const playBtn = document.getElementById("play-dialogue-btn");
    if (playBtn) playBtn.textContent = "▶ Play Full Dialogue";
  }

  function playRussianAudio(text, audioId, onEnd) {
    const seq = ++audioSeq;
    if (sharedAudio) {
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      sharedAudio.pause();
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();

    // 1. Reuse one unlocked Audio element (required for continuous playback on iOS WebKit/Chrome!)
    const mp3RelPath = audioId && AUDIO_MANIFEST[audioId];
    if (state.voiceURI === "__mp3__" && mp3RelPath && sharedAudio) {
      sharedAudio.src = mp3RelPath;
      sharedAudio.defaultPlaybackRate = state.ttsRate;
      sharedAudio.playbackRate = state.ttsRate;
      if ("preservesPitch" in sharedAudio) sharedAudio.preservesPitch = true;
      if ("webkitPreservesPitch" in sharedAudio) sharedAudio.webkitPreservesPitch = true;
      sharedAudio.onended = () => {
        if (seq !== audioSeq) return;
        sharedAudio.onended = null;
        sharedAudio.onerror = null;
        if (onEnd) onEnd();
      };
      sharedAudio.onerror = () => {
        if (seq !== audioSeq) return;
        sharedAudio.onended = null;
        sharedAudio.onerror = null;
        speakViaBrowserTTS(text, onEnd, seq);
      };
      const playPromise = sharedAudio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch((err) => {
          if (seq !== audioSeq || (err && err.name === "AbortError")) return;
          sharedAudio.onended = null;
          sharedAudio.onerror = null;
          speakViaBrowserTTS(text, onEnd, seq);
        });
      }
      return;
    }

    // 2. Otherwise use Browser Web Speech API
    speakViaBrowserTTS(text, onEnd, seq);
  }

  function speakViaBrowserTTS(text, onEnd, seq = audioSeq) {
    if (!("speechSynthesis" in window)) {
      showToast("Audio playback isn't supported in this browser.");
      if (onEnd && seq === audioSeq) onEnd();
      return;
    }
    const clean = stripStress(text).replace(/[↗↘|]/g, " ").replace(/\s+/g, " ").trim();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = "ru-RU";
    utter.rate = state.ttsRate;

    const ruVoices = getRussianVoices();
    const chosen = ruVoices.find((v) => v.voiceURI === state.voiceURI) || ruVoices[0];
    if (chosen) utter.voice = chosen;

    utter.onend = () => { if (seq === audioSeq && onEnd) onEnd(); };
    utter.onerror = () => {
      if (seq !== audioSeq) return;
      if (onEnd) onEnd();
      showToast("Tip: Choose Studio MP3 or install a Russian voice in OS Speech settings.");
    };
    window.speechSynthesis.speak(utter);
  }

  function getUnitById(id) {
    return DATA.units.find((u) => u.id === id);
  }

  function getSectionKey(unitId, sectionKey) {
    return `${unitId}-${sectionKey}`;
  }

  function isSectionCompleted(unitId, sectionKey, st = state) {
    return Boolean(st.completedSections && st.completedSections[getSectionKey(unitId, sectionKey)]);
  }

  function getUnitSectionStats(unitId, st = state) {
    const total = UNIT_SECTIONS.length;
    let done = 0;
    UNIT_SECTIONS.forEach((sec) => {
      if (isSectionCompleted(unitId, sec.key, st)) done++;
    });
    return { done, total };
  }

  function getModuleSectionStats(modName, st = state) {
    const modUnits = DATA.roadmap.filter((r) => r.module === modName && getUnitById(r.id));
    let done = 0;
    let total = 0;
    modUnits.forEach((r) => {
      const s = getUnitSectionStats(r.id, st);
      done += s.done;
      total += s.total;
    });
    return { done, total };
  }

  function getCourseSectionStats(st = state) {
    let done = 0;
    let total = 0;
    DATA.units.forEach((u) => {
      const s = getUnitSectionStats(u.id, st);
      done += s.done;
      total += s.total;
    });
    return { done, total };
  }

  function updateProgressWidget() {
    const course = getCourseSectionStats(state);
    const pct = course.total ? Math.round((course.done / course.total) * 100) : 0;
    document.getElementById("progress-pct").textContent = `${pct}%`;
    document.getElementById("progress-bar-fill").style.width = `${pct}%`;

    const activeUnit = getUnitById(state.view);
    if (activeUnit) {
      const modIdx = COURSE_MODULES.indexOf(activeUnit.module);
      const modStats = getModuleSectionStats(activeUnit.module, state);
      const uStats = getUnitSectionStats(activeUnit.id, state);
      const modLabel = modIdx >= 0 ? `Mod ${modIdx + 1}: ${modStats.done}/${modStats.total} · ` : "";
      document.getElementById("progress-meta").textContent = `${modLabel}Unit ${activeUnit.num}: ${uStats.done}/${uStats.total} · Total: ${course.done}/${course.total}`;
    } else {
      document.getElementById("progress-meta").textContent = `${course.done}/${course.total} sections completed across ${COURSE_MODULES.length} modules`;
    }
  }

  // Sidebar Navigation
  function renderSidebar() {
    const sidebarEl = document.getElementById("sidebar");
    const savedScrollTop = sidebarEl ? sidebarEl.scrollTop : 0;
    const nav = document.getElementById("sidebar-nav");

    const frontOpen = expandedGroups.has("front");
    let html = `
      <button type="button" class="nav-group-toggle" data-toggle-group="front" aria-expanded="${frontOpen ? "true" : "false"}">
        <span class="nav-group-left"><span class="nav-group-chev">${frontOpen ? "▾" : "▸"}</span><span>Front Matter</span></span>
      </button>
    `;
    if (frontOpen) {
      html += `
        <div class="nav-group-body">
          <button class="nav-item ${state.view === "home" ? "active" : ""}" data-view="home">
            <span>How to Study &amp; Syllabus</span>
          </button>
          <button class="nav-item ${state.view === "diagnostic" ? "active" : ""}" data-view="diagnostic">
            <span>A2 → B1 Diagnostic</span>
            <span class="nav-badge ready">18 Qs</span>
          </button>
        </div>
      `;
    }

    COURSE_MODULES.forEach((modName, mi) => {
      const groupId = `mod-${mi}`;
      const modOpen = expandedGroups.has(groupId);
      const modStats = getModuleSectionStats(modName, state);
      const modComplete = modStats.total > 0 && modStats.done === modStats.total;
      html += `
        <button type="button" class="nav-group-toggle" data-toggle-group="${groupId}" aria-expanded="${modOpen ? "true" : "false"}">
          <span class="nav-group-left"><span class="nav-group-chev">${modOpen ? "▾" : "▸"}</span><span>Module ${mi + 1}</span></span>
          <span class="nav-mod-badge ${modComplete ? "ready" : ""}" title="${escapeHtml(modName)}: ${modStats.done} of ${modStats.total} sections completed">
            ${modComplete ? "✓ " : ""}${modStats.done}/${modStats.total}
          </span>
        </button>
      `;
      if (!modOpen) return;

      html += `<div class="nav-group-body">`;
      DATA.roadmap
        .filter((r) => r.module === modName)
        .forEach((r) => {
          const loaded = !!getUnitById(r.id);
          const stats = loaded ? getUnitSectionStats(r.id, state) : { done: 0, total: UNIT_SECTIONS.length };
          const allDone = loaded && stats.done === stats.total && stats.total > 0;
          const partial = loaded && stats.done > 0 && stats.done < stats.total;
          const isExpanded = loaded && expandedUnits.has(r.id);

          const unitIconCls = allDone ? "is-done" : partial ? "is-partial" : "";
          const unitIconGlyph = allDone ? "✓" : partial ? "◐" : "";
          const unitIconLabel = allDone ? "Completed" : partial ? "In progress" : "Not started";

          const badge = loaded
            ? `<span class="nav-badge ${allDone ? "ready" : ""}">${stats.done}/${stats.total}</span>`
            : `<span class="nav-badge">Soon</span>`;

          html += `<div class="nav-unit-block">`;
          html += `
            <div class="nav-unit-row">
              ${loaded
                ? `<button type="button" class="nav-expand-btn" data-toggle-expand="${r.id}" aria-expanded="${isExpanded ? "true" : "false"}" title="${isExpanded ? "Hide sections" : "Show sections"}">${isExpanded ? "▾" : "▸"}</button>`
                : ""}
              <button class="nav-item ${state.view === r.id ? "active" : ""} ${loaded ? "" : "locked"}" ${loaded ? `data-view="${r.id}"` : `data-upcoming="${r.num}"`}>
                <span class="nav-item-main">
                  <span class="sec-status-icon ${unitIconCls}" title="Unit ${r.num}: ${unitIconLabel}" aria-label="${unitIconLabel}">${unitIconGlyph}</span>
                  <span class="nav-item-label">${r.num}. ${r.titleRu}</span>
                </span>
                ${badge}
              </button>
            </div>
          `;

          if (loaded && isExpanded) {
            html += `<div class="nav-sublist">${UNIT_SECTIONS.map((s) => {
              const secId = getSectionKey(r.id, s.key);
              const secDone = isSectionCompleted(r.id, s.key, state);
              return `
                <a class="nav-sublink ${secDone ? "is-done" : ""}" href="#${secId}" data-jump-unit="${r.id}" data-jump-sec="${secId}">
                  <span class="sec-status-icon ${secDone ? "is-done" : ""}" title="${secDone ? "Completed" : "Not completed"}" aria-label="${secDone ? "Completed" : "Not completed"}">${secDone ? "✓" : ""}</span>
                  <span>${s.label}</span>
                </a>
              `;
            }).join("")}</div>`;
          } else if (loaded) {
            html += `<div class="nav-sec-dots" aria-label="Unit ${r.num} section progress: ${stats.done} of ${stats.total} completed">${UNIT_SECTIONS.map((s) => {
              const secDone = isSectionCompleted(r.id, s.key, state);
              return `<span class="nav-sec-dot ${secDone ? "is-done" : ""}" title="${s.label}: ${secDone ? "Completed" : "Not completed"}"></span>`;
            }).join("")}</div>`;
          }
          html += `</div>`;
        });
      html += `</div>`;
    });

    if (DATA.appendices) {
      const backOpen = expandedGroups.has("back");
      html += `
        <button type="button" class="nav-group-toggle" data-toggle-group="back" aria-expanded="${backOpen ? "true" : "false"}">
          <span class="nav-group-left"><span class="nav-group-chev">${backOpen ? "▾" : "▸"}</span><span>Back Matter &amp; Reference</span></span>
        </button>
      `;
      if (backOpen) {
        html += `
          <div class="nav-group-body">
            <button class="nav-item ${state.view === "grammar-ref" ? "active" : ""}" data-view="grammar-ref">
              <span>Grammar Reference Hub</span>
            </button>
            <button class="nav-item ${state.view === "glossary" ? "active" : ""}" data-view="glossary">
              <span>Full Glossary &amp; Slang Index</span>
            </button>
            <button class="nav-item ${state.view === "mock-exam" ? "active" : ""}" data-view="mock-exam">
              <span>ТРКИ-1 Capstone Mock</span>
              <span class="nav-badge ready">B1</span>
            </button>
          </div>
        `;
      }
    }

    nav.innerHTML = html;

    nav.querySelectorAll("[data-toggle-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const gid = btn.dataset.toggleGroup;
        if (expandedGroups.has(gid)) expandedGroups.delete(gid);
        else expandedGroups.add(gid);
        renderSidebar();
        applyStressMode(nav);
      });
    });

    nav.querySelectorAll("[data-toggle-expand]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const uid = btn.dataset.toggleExpand;
        if (expandedUnits.has(uid)) expandedUnits.delete(uid);
        else expandedUnits.add(uid);
        renderSidebar();
        applyStressMode(nav);
      });
    });

    nav.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView(btn.dataset.view);
        setSidebarOpen(false);
      });
    });

    nav.querySelectorAll("[data-upcoming]").forEach((btn) => {
      btn.addEventListener("click", () => showToast(`Unit ${btn.dataset.upcoming} is still loading.`));
    });

    nav.querySelectorAll(".nav-sublink").forEach((link) => {
      link.addEventListener("click", (e) => {
        const targetUnit = link.dataset.jumpUnit;
        const targetSec = link.dataset.jumpSec;
        if (targetUnit && targetUnit !== state.view) {
          e.preventDefault();
          switchView(targetUnit, targetSec);
        }
        setSidebarOpen(false);
      });
    });

    if (sidebarEl) sidebarEl.scrollTop = savedScrollTop;
  }

  // View: Home / Syllabus
  function renderHomeView() {
    const main = document.getElementById("main-content");
    const h = DATA.howToUse;
    const totalVocab = DATA.units.reduce((acc, u) => acc + u.vocabGroups.reduce((a, g) => a + g.items.length, 0), 0);
    const totalSlang = DATA.units.reduce((acc, u) => acc + u.slang.length, 0);

    main.innerHTML = `
      <section class="hero-card">
        <div class="kicker">Complete Self-Study Course · CEFR B1 (ТРКИ-1)</div>
        <h1 class="hero-title-ru">${DATA.meta.titleRu}</h1>
        <div class="hero-title-en">${DATA.meta.titleEn}</div>
        <p>${DATA.meta.subtitle}</p>
        <p style="font-size:14px; color:var(--cobalt); font-weight:600;">
          ${DATA.units.length} Complete Units · ${totalVocab} Core Vocabulary Chunks · ${totalSlang} Colloquial &amp; Slang Expressions · Full Grammar Hub &amp; ТРКИ-1 Capstone
        </p>
        <div class="hero-actions">
          <button class="btn btn-primary" id="go-diag-btn">Take A2 → B1 Diagnostic (15 min)</button>
          <button class="btn btn-secondary" id="go-u1-btn">Start Unit 1 →</button>
          <button class="btn btn-secondary" id="go-gloss-btn">Browse Full Glossary</button>
        </div>
      </section>

      <section class="section-card">
        <div class="section-header">
          <div>
            <span class="section-num">Study Method</span>
            <h2 class="section-title">How to Study Solo Effectively</h2>
          </div>
        </div>
        <p>${h.intro}</p>
        <div class="grid-2">
          ${h.rhythm.map((r) => `
            <div class="profile-card" style="margin:0;">
              <div class="profile-head">
                <span class="profile-name">${r.session}</span>
                <span class="nav-badge">${r.time}</span>
              </div>
              <p style="margin:0; font-size:14.5px;">${r.desc}</p>
            </div>
          `).join("")}
        </div>
      </section>

      <section class="section-card">
        <div class="section-header">
          <div>
            <span class="section-num">Stress &amp; Register Guide</span>
            <h2 class="section-title">Stress Marks &amp; Real-World Slang Badges</h2>
          </div>
        </div>
        <div class="callout callout-info">
          <div class="callout-title">How Stress Marks (Ударе́ние) Work</div>
          <ul>${h.stressGuide.map((s) => `<li>${s}</li>`).join("")}</ul>
        </div>
        <div class="grid-2" style="margin-top:14px;">
          ${h.registers.map((r) => `
            <div class="slang-card">
              <div><span class="reg-badge ${r.cls}">${r.tag}</span></div>
              <div style="font-size:14px;">${r.desc}</div>
            </div>
          `).join("")}
        </div>
      </section>

      <section class="section-card">
        <div class="section-header">
          <div>
            <span class="section-num">Table of Contents</span>
            <h2 class="section-title">All 12 Units</h2>
          </div>
        </div>
        ${DATA.roadmap.map((u) => {
          const loaded = !!getUnitById(u.id);
          const uStats = loaded ? getUnitSectionStats(u.id, state) : null;
          const allDone = loaded && uStats.done === uStats.total;
          const badgeText = !loaded
            ? "Planned"
            : allDone
              ? `✓ ${uStats.done}/${uStats.total}`
              : uStats.done > 0
                ? `${uStats.done}/${uStats.total} sections`
                : "Open →";
          return `
            <div class="roadmap-card ${loaded ? "is-ready" : ""}" ${loaded ? `data-open-unit="${u.id}"` : ""}>
              <div>
                <div style="font-size:12px; color:var(--ink-muted);">${u.module}</div>
                <div style="font-weight:700; font-size:16px;">Unit ${u.num}: ${u.titleRu} — <span style="font-weight:500;">${u.titleEn}</span></div>
                <div style="font-size:13.5px; color:var(--cobalt); margin-top:2px;">Grammar: ${u.grammar}</div>
              </div>
              <span class="nav-badge ${allDone || (loaded && uStats.done === 0) ? "ready" : ""}">${badgeText}</span>
            </div>
          `;
        }).join("")}
      </section>
    `;

    document.getElementById("go-diag-btn").addEventListener("click", () => switchView("diagnostic"));
    document.getElementById("go-u1-btn").addEventListener("click", () => switchView("unit-01"));
    document.getElementById("go-gloss-btn").addEventListener("click", () => switchView("glossary"));
    main.querySelectorAll("[data-open-unit]").forEach((el) => {
      el.addEventListener("click", () => switchView(el.dataset.openUnit));
    });
  }

  // View: Diagnostic
  function renderDiagnosticView() {
    const d = DATA.diagnostic;
    const main = document.getElementById("main-content");

    let qCounter = 0;
    const sectionsHtml = d.sections.map((sec) => {
      const passageHtml = sec.passage
        ? `<div class="profile-card">
            <div class="profile-head">
              <span class="profile-name">${sec.passage.sender}</span>
              <button class="speak-btn" data-speak="${escapeHtml(sec.passage.text)}" data-audio-id="diag_pass">🔊 Listen</button>
            </div>
            <p class="profile-text">${sec.passage.text}</p>
          </div>`
        : "";

      const qsHtml = sec.questions.map((q) => {
        qCounter++;
        const chosen = state.diagAnswers[q.id];
        const isAnswered = chosen !== undefined;
        const isCorrect = isAnswered && chosen === q.answer;
        const cardCls = isAnswered ? (isCorrect ? "is-correct" : "is-wrong") : "";

        return `
          <div class="question-card ${cardCls}">
            <div class="q-prompt">${qCounter}. ${q.prompt}</div>
            <div class="options-list">
              ${q.options.map((opt, idx) => {
                let optCls = "";
                if (isAnswered) {
                  if (idx === chosen && idx === q.answer) optCls = "selected-correct";
                  else if (idx === chosen && idx !== q.answer) optCls = "selected-wrong";
                  else if (idx === q.answer) optCls = "reveal-right";
                }
                return `<button class="option-btn ${optCls}" data-diag-pick="${q.id}" data-idx="${idx}">${String.fromCharCode(65 + idx)}) ${opt}</button>`;
              }).join("")}
            </div>
            ${isAnswered ? `<div class="q-feedback"><strong>${isCorrect ? "✅ Correct!" : "❌ Not quite."}</strong> ${q.explanation}</div>` : ""}
          </div>
        `;
      }).join("");

      return `
        <section class="section-card">
          <div class="section-header">
            <div>
              <span class="section-num">Diagnostic Section</span>
              <h2 class="section-title">${sec.title}</h2>
            </div>
          </div>
          <p style="margin-top:0; color:var(--ink-muted);">${sec.subtitle}</p>
          ${passageHtml}
          ${qsHtml}
        </section>
      `;
    }).join("");

    const total = d.sections.reduce((sum, s) => sum + s.questions.length, 0);
    const answered = Object.keys(state.diagAnswers).length;
    let totalCorrect = 0;
    const catStats = d.sections.map((s) => {
      let c = 0;
      s.questions.forEach((q) => { if (state.diagAnswers[q.id] === q.answer) { c++; totalCorrect++; } });
      return { title: s.title, correct: c, total: s.questions.length };
    });

    let verdict = "Answer the questions above to see your personalized B1 readiness diagnosis.";
    if (answered === total) {
      if (totalCorrect >= 15) verdict = "Solid A2+ Launchpad! Jump straight into Unit 1—your core cases, aspect, and motion instincts are in great shape.";
      else if (totalCorrect >= 11) verdict = "Ready for B1 with light patching! Start Unit 1 and spend 10 minutes skimming the A2 Refresher below for any category under 75%.";
      else verdict = "Quick A2 Refresher recommended! Review the Emergency A2 Refresher Cheat Sheet below for 2–3 days, then retake this check before Unit 1.";
    }

    main.innerHTML = `
      <section class="hero-card">
        <div class="kicker">Diagnostic Self-Check</div>
        <h1 class="hero-title-ru">${d.titleRu}</h1>
        <div class="hero-title-en">${d.titleEn}</div>
        <p>${d.intro}</p>
      </section>
      ${sectionsHtml}
      <section class="scorecard">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div class="kicker">Diagnostic Summary</div>
            <div class="score-big">${totalCorrect} / ${total}</div>
            <div style="font-size:13px; color:var(--ink-muted);">${answered} of ${total} questions answered</div>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="clear-diag-btn">Retake Diagnostic</button>
            <button class="btn btn-primary btn-sm" id="diag-to-u1-btn">Start Unit 1 →</button>
          </div>
        </div>
        <p style="margin-top:12px; font-weight:600;">${verdict}</p>
        <div class="cat-bars">
          ${catStats.map((cs) => `
            <div class="cat-bar-item">
              <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:4px;">
                <span>${cs.title}</span><strong>${cs.correct}/${cs.total}</strong>
              </div>
              <div class="progress-bar-track"><div class="progress-bar-fill" style="width:${Math.round((cs.correct / cs.total) * 100)}%"></div></div>
            </div>
          `).join("")}
        </div>
      </section>
      <section class="section-card" style="margin-top:24px;">
        <div class="section-header">
          <div><span class="section-num">Reference</span><h2 class="section-title">Emergency A2 Refresher Cheat Sheet</h2></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr>${d.refresherTable.headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
            <tbody>${d.refresherTable.rows.map((r) => `<tr>${r.map((c, i) => `<td>${i === 0 ? `<strong>${c}</strong>` : c}</td>`).join("")}</tr>`).join("")}</tbody>
          </table>
        </div>
      </section>
    `;

    main.querySelectorAll("[data-diag-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.diagAnswers[btn.dataset.diagPick] = Number(btn.dataset.idx);
        saveState();
        const y = window.scrollY;
        renderDiagnosticView();
        applyStressMode(main);
        window.scrollTo(0, y);
      });
    });

    document.getElementById("clear-diag-btn").addEventListener("click", () => {
      state.diagAnswers = {};
      saveState();
      renderDiagnosticView();
      applyStressMode(main);
      showToast("Diagnostic cleared!");
    });
    document.getElementById("diag-to-u1-btn").addEventListener("click", () => switchView("unit-01"));
    bindSpeakButtons(main);
  }

  // Grammar Pillar Renderer (unified across all 12 units!)
  function renderGrammarPillars(pillars) {
    return pillars.map((pillar, pIdx) => {
      const blocksHtml = pillar.blocks.map((blk) => {
        if (blk.type === "subheading") {
          return `<h4 style="margin-top:18px; margin-bottom:8px;">${blk.text}</h4>`;
        }
        if (blk.type === "paragraph") {
          return `<p>${blk.text}</p>`;
        }
        if (blk.type === "table") {
          return `
            <div class="table-wrap">
              <table>
                <thead><tr>${blk.headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
                <tbody>
                  ${blk.rows.map((r) => `<tr>${r.map((c, idx) => `<td>${idx === 0 ? `<strong>${c}</strong>` : c}</td>`).join("")}</tr>`).join("")}
                </tbody>
              </table>
            </div>
          `;
        }
        if (blk.type === "cards") {
          const gridCls = blk.cols === 2 ? "grid-2" : "";
          return `
            <div class="${gridCls}" style="${blk.cols === 2 ? "" : "display:grid; gap:10px;"} margin:12px 0;">
              ${blk.items.map((it) => `
                <div class="slang-card">
                  <div style="font-weight:800; color:var(--cobalt);">${it.title}</div>
                  ${it.subtitle ? `<div style="font-size:13.5px; color:var(--ink-muted);">${it.subtitle}</div>` : ""}
                  <div style="font-size:14.5px; background:var(--surface); padding:8px 10px; border-radius:6px; border:1px solid var(--border);">${it.body}</div>
                </div>
              `).join("")}
            </div>
          `;
        }
        if (blk.type === "trap") {
          return `
            <div class="callout callout-trap">
              <div class="callout-title">⚠️ ${blk.title}</div>
              <div>${blk.body}</div>
              ${blk.examples?.length ? `<ul>${blk.examples.map((ex) => `<li>${ex}</li>`).join("")}</ul>` : ""}
            </div>
          `;
        }
        if (blk.type === "callout") {
          return `
            <div class="callout callout-info">
              <div class="callout-title">💡 ${blk.title}</div>
              ${blk.body ? `<div>${blk.body}</div>` : ""}
              ${blk.items?.length ? `<ul>${blk.items.map((ex) => `<li>${ex}</li>`).join("")}</ul>` : ""}
            </div>
          `;
        }
        return "";
      }).join("");

      return `
        ${pIdx > 0 ? `<hr style="border:none; border-top:1px solid var(--border); margin:28px 0;">` : ""}
        <h3>${pillar.title}</h3>
        <p>${pillar.lead}</p>
        ${blocksHtml}
      `;
    }).join("");
  }

  // View: Any Unit (1..12)
  function renderUnitView(unit) {
    const main = document.getElementById("main-content");
    const uid = unit.id; // "unit-01"
    const apfx = `u${String(unit.num).padStart(2, "0")}`; // "u01"
    const monologueSec = /3-minute|three-minute|3 мину́т/i.test(unit.practice.monologuePrompt || "") ? 180 : 120;
    const monologueLabel = monologueSec === 180 ? "3:00" : "2:00";
    if (!timerInterval) timerSeconds = monologueSec;

    fcDeck = [];
    let vCounter = 0;
    unit.vocabGroups.forEach((g) => {
      g.items.forEach((it) => {
        fcDeck.push({ ...it, group: g.title, audioId: `${apfx}_vocab_${String(vCounter).padStart(2, "0")}` });
        vCounter++;
      });
    });
    if (fcIndex >= fcDeck.length) fcIndex = 0;

    const registers = ["ALL", "Neutral-Spoken", "Casual / Friends", "Modern Slang", "Fast Speech / Texting"];
    const indexedSlang = unit.slang.map((s, idx) => ({ ...s, audioId: `${apfx}_slang_${String(idx).padStart(2, "0")}` }));
    const filteredSlang = state.slangFilter === "ALL"
      ? indexedSlang
      : indexedSlang.filter((s) => s.register === state.slangFilter);

    const cyrillicChars = "а б в г д е ё ж з и й к л м н о п р с т у ф х ц ч ш щ ъ ы ь э ю я".split(" ");

    const unitTocItems = [
      { id: `${uid}-goals`, num: 1, ru: "Це́ли уро́ка", en: "Unit Goals" },
      { id: `${uid}-dialogue`, num: 2, ru: "Разгово́р", en: `Dialogue: ${unit.dialogue.titleEn}` },
      { id: `${uid}-slang`, num: 3, ru: "Жива́я речь", en: `Real-World Slang & Spoken Russian (${unit.slang.length})` },
      { id: `${uid}-vocab`, num: 4, ru: "Слова́рь", en: `Core Vocabulary & Flashcards (${fcDeck.length})` },
      { id: `${uid}-grammar`, num: 5, ru: "Грамма́тика", en: unit.grammar.pillars.map((p) => p.title.replace(/^Pillar [A-Z]:\s*/i, "")).join(" · ") },
      { id: `${uid}-reading`, num: 6, ru: "Чте́ние и культу́ра", en: `${unit.reading.titleEn} & Culture` },
      { id: `${uid}-practice`, num: 7, ru: "Пра́ктика", en: "Writing Workshop & Solo Speaking Lab" },
      { id: `${uid}-drills`, num: 8, ru: "Прове́рка", en: "Interactive Self-Check Drills (4 Exercises)" }
    ];

    const prevUnit = DATA.units.find((u) => u.num === unit.num - 1);
    const nextUnit = DATA.units.find((u) => u.num === unit.num + 1);

    const secDone = (key) => isSectionCompleted(uid, key, state);
    const renderDonePill = (key) => {
      const done = secDone(key);
      return `<span class="section-done-pill" data-sec-pill="${uid}-${key}" ${done ? "" : "hidden"}>✓ Completed</span>`;
    };
    const renderCompleteBar = (key, num) => {
      const secId = `${uid}-${key}`;
      const done = secDone(key);
      return `
        <div class="section-complete-bar" data-sec-bar="${secId}">
          <button type="button" class="btn ${done ? "btn-completed" : "btn-primary"} btn-sm section-complete-btn" data-toggle-section="${secId}" data-sec-num="${num}" aria-pressed="${done ? "true" : "false"}">
            ${done ? "✓ Completed (Undo)" : "✓ Mark Section Completed"}
          </button>
        </div>
      `;
    };

    main.innerHTML = `
      <section class="hero-card">
        <div class="kicker">${unit.module} · ${unit.level}</div>
        <h1 class="hero-title-ru">Unit ${unit.num}: ${unit.titleRu}</h1>
        <div class="hero-title-en">${unit.titleEn}</div>
        <nav class="unit-toc" aria-label="Unit ${unit.num} table of contents">
          <div class="unit-toc-label">Table of Contents</div>
          <div class="unit-toc-grid">
            ${unitTocItems.map((item) => {
              const done = Boolean(state.completedSections && state.completedSections[item.id]);
              return `
              <a class="toc-link ${done ? "is-completed" : ""}" href="#${item.id}" data-toc-sec="${item.id}" data-toc-num="${item.num}">
                <span class="toc-num">${done ? "✓" : item.num}</span>
                <span class="toc-text">
                  <span class="toc-ru">${item.ru}</span>
                  <span class="toc-en">${item.en}</span>
                </span>
              </a>
            `;
            }).join("")}
          </div>
        </nav>
      </section>

      <!-- 1. Goals -->
      <section class="section-card ${secDone("goals") ? "is-completed" : ""}" id="${uid}-goals">
        <div class="section-header">
          <div>
            <span class="section-num">Section 1 · Це́ли уро́ка${renderDonePill("goals")}</span>
            <h2 class="section-title">Unit Goals</h2>
          </div>
        </div>
        <ul class="goal-list">
          ${unit.goals.map((g) => `<li><span class="goal-check">✓</span><span>${g}</span></li>`).join("")}
        </ul>
        ${renderCompleteBar("goals", 1)}
      </section>

      <!-- 2. Dialogue -->
      <section class="section-card ${secDone("dialogue") ? "is-completed" : ""}" id="${uid}-dialogue">
        <div class="section-header">
          <div>
            <span class="section-num">Section 2 · Разгово́р${renderDonePill("dialogue")}</span>
            <h2 class="section-title">«${unit.dialogue.titleRu}»</h2>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="toggle-all-tr-btn">${state.showAllTranslations ? "Hide All Translations" : "Show All Translations"}</button>
            <button class="btn btn-primary btn-sm" id="play-dialogue-btn">▶ Play Full Dialogue</button>
          </div>
        </div>
        <div class="context-box">
          <strong>Context (${unit.dialogue.titleEn}):</strong> ${unit.dialogue.context}
        </div>
        <div class="dialogue-stream">
          ${unit.dialogue.lines.map((line, i) => `
            <div class="dialogue-line side-${line.side} ${state.showAllTranslations ? "revealed" : ""}" data-line-idx="${i}">
              <div class="dialogue-top">
                <span class="speaker-name">${line.speaker}</span>
                <div class="line-actions">
                  <button class="speak-btn" data-speak="${escapeHtml(line.ru)}" data-audio-id="${apfx}_dlg_${String(i).padStart(2, "0")}" title="Listen to this line">🔊 Listen</button>
                  <button class="btn btn-secondary btn-sm" data-toggle-line="${i}">Translate</button>
                </div>
              </div>
              <p class="dialogue-ru">${line.ru}</p>
              <div class="dialogue-en-wrap">
                <p class="dialogue-en">${line.en}</p>
                <p class="dialogue-note"><strong>Note:</strong> ${line.note}</p>
              </div>
            </div>
          `).join("")}
        </div>

        <h3 style="margin-top:24px; margin-bottom:8px;">Spoken vs. Textbook Breakdown</h3>
        <div class="table-wrap">
          <table class="mobile-stack-table">
            <thead><tr><th>What they actually said</th><th>Stiff textbook version</th><th>Why spoken wins</th></tr></thead>
            <tbody>
              ${unit.dialogue.spokenVsTextbook.map((row) => `
                <tr>
                  <td data-label="Spoken"><strong>${row.spoken}</strong></td>
                  <td data-label="Textbook" style="color:var(--ink-muted);">${row.textbook}</td>
                  <td data-label="Why">${row.why}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
        ${renderCompleteBar("dialogue", 2)}
      </section>

      <!-- 3. Живая речь -->
      <section class="section-card ${secDone("slang") ? "is-completed" : ""}" id="${uid}-slang">
        <div class="section-header">
          <div>
            <span class="section-num">Section 3 · Жива́я речь${renderDonePill("slang")}</span>
            <h2 class="section-title">Real-World Slang &amp; Spoken Russian</h2>
          </div>
        </div>
        <p style="margin-top:0; color:var(--ink-muted);">Filter by register to see what's safe everywhere vs. friends-only vs. texting shorthand.</p>
        <div class="filter-bar">
          ${registers.map((r) => `<button class="filter-chip ${state.slangFilter === r ? "active" : ""}" data-slang-filter="${r}">${r === "ALL" ? `All (${unit.slang.length})` : r}</button>`).join("")}
        </div>
        <div class="slang-grid">
          ${filteredSlang.map((s) => `
            <div class="slang-card">
              <div class="slang-head">
                <div>
                  <div class="slang-expr">${s.expr}</div>
                  <div class="slang-literal">Origin: ${s.literal}</div>
                </div>
                <div style="display:flex; flex-direction:column; align-items:flex-end; gap:6px;">
                  <span class="reg-badge ${s.regClass}">${s.register}</span>
                  <button class="speak-btn" data-speak="${escapeHtml(s.example)}" data-audio-id="${s.audioId}">🔊</button>
                </div>
              </div>
              <div><strong>Meaning:</strong> ${s.meaning}</div>
              <div class="slang-example">${s.example}</div>
              <div class="slang-tip">💡 ${s.tip}</div>
            </div>
          `).join("")}
        </div>
        ${renderCompleteBar("slang", 3)}
      </section>

      <!-- 4. Vocabulary & Flashcards -->
      <section class="section-card ${secDone("vocab") ? "is-completed" : ""}" id="${uid}-vocab">
        <div class="section-header">
          <div>
            <span class="section-num">Section 4 · Слова́рь${renderDonePill("vocab")}</span>
            <h2 class="section-title">Core Vocabulary &amp; Collocations</h2>
          </div>
          <div class="tab-bar">
            <button class="tab-btn ${state.vocabTab === "table" ? "active" : ""}" data-vocab-tab="table">Reference Tables</button>
            <button class="tab-btn ${state.vocabTab === "cards" ? "active" : ""}" data-vocab-tab="cards">Flashcard Deck (${fcDeck.length})</button>
          </div>
        </div>
        <div id="vocab-body"></div>
        ${renderCompleteBar("vocab", 4)}
      </section>

      <!-- 5. Grammar Workshop -->
      <section class="section-card ${secDone("grammar") ? "is-completed" : ""}" id="${uid}-grammar">
        <div class="section-header">
          <div>
            <span class="section-num">Section 5 · Грамма́тика${renderDonePill("grammar")}</span>
            <h2 class="section-title">Grammar Workshop</h2>
          </div>
        </div>
        ${renderGrammarPillars(unit.grammar.pillars)}
        ${renderCompleteBar("grammar", 5)}
      </section>

      <!-- 6. Reading & Culture -->
      <section class="section-card ${secDone("reading") ? "is-completed" : ""}" id="${uid}-reading">
        <div class="section-header">
          <div>
            <span class="section-num">Section 6 · Чте́ние и культу́ра${renderDonePill("reading")}</span>
            <h2 class="section-title">${unit.reading.titleRu}</h2>
          </div>
        </div>
        <p style="margin-top:0; color:var(--ink-muted);">${unit.reading.intro}</p>
        ${unit.reading.passages.map((p, idx) => `
          <div class="profile-card">
            <div class="profile-head">
              <div>
                <span class="profile-name">${p.name}</span>
                ${p.tag ? `<span class="nav-badge" style="margin-left:8px;">${p.tag}</span>` : ""}
              </div>
              <button class="speak-btn" data-speak="${escapeHtml(p.text)}" data-audio-id="${apfx}_read_${String(idx).padStart(2, "0")}">🔊 Listen</button>
            </div>
            <p class="profile-text">${p.text}</p>
          </div>
        `).join("")}

        <div class="callout callout-info">
          <div class="callout-title">Mini-Glossary</div>
          <div style="display:flex; flex-wrap:wrap; gap:10px 18px; font-size:14px;">
            ${unit.reading.glossary.map((g) => `<span><strong>${g.ru}</strong> — ${g.en}</span>`).join("")}
          </div>
        </div>

        <h4>Comprehension &amp; Grammar Check</h4>
        ${unit.reading.questions.map((item, idx) => `
          <details class="reveal-box">
            <summary>${idx + 1}. ${item.q}</summary>
            <p style="margin:8px 0 0; font-size:14.5px;">${item.a}</p>
          </details>
        `).join("")}

        <h3 style="margin-top:26px;">${unit.culture.title}</h3>
        <div class="grid-3">
          ${unit.culture.cards.map((c) => `
            <div class="slang-card">
              <div style="font-weight:800; color:var(--accent);">${c.heading}</div>
              <div style="font-size:14px;">${c.body}</div>
            </div>
          `).join("")}
        </div>
        ${renderCompleteBar("reading", 6)}
      </section>

      <!-- 7. Practice -->
      <section class="section-card ${secDone("practice") ? "is-completed" : ""}" id="${uid}-practice">
        <div class="section-header">
          <div>
            <span class="section-num">Section 7 · Пра́ктика${renderDonePill("practice")}</span>
            <h2 class="section-title">Writing Workshop &amp; Solo Speaking Lab</h2>
          </div>
        </div>

        <h3>${unit.practice.writingTitle}</h3>
        <p>${unit.practice.writingPrompt}</p>
        <textarea id="writing-bio-input" class="writing-textarea" placeholder="Напиши́те ваш текст здесь... (Your draft auto-saves locally)">${escapeHtml(state.unitDrafts[`${apfx}_writing`] || (unit.num === 1 ? state.unitDrafts["u1_bio"] : "") || "")}</textarea>
        <div class="writing-meta">
          <span id="bio-word-count">0 words</span>
          <span>Auto-saved in browser</span>
        </div>
        <details class="reveal-box">
          <summary>Compare with B1 Model Answer</summary>
          <p style="margin:10px 0 0; font-size:15px;">${unit.practice.writingModel}</p>
          <div style="margin-top:8px;"><button class="speak-btn" data-speak="${escapeHtml(unit.practice.writingModel)}" data-audio-id="${apfx}_model">🔊 Listen to Model Answer</button></div>
        </details>

        <hr style="border:none; border-top:1px solid var(--border); margin:26px 0;">

        <h3>B. Shadowing Lab (Rhythm &amp; Intonation)</h3>
        <p style="color:var(--ink-muted);">Read each chunk out loud 3 times. Pause briefly at <strong>|</strong>, lift pitch sharply on <strong>↗</strong>, and drop cleanly on <strong>↘</strong>.</p>
        ${unit.practice.shadowing.map((sh, idx) => `
          <div class="shadow-card">
            <div class="shadow-top">
              <div class="shadow-ru">${sh.ru}</div>
              <button class="speak-btn" data-speak="${escapeHtml(sh.speak || sh.ru)}" data-audio-id="${apfx}_shad_${String(idx).padStart(2, "0")}">🔊 Listen</button>
            </div>
            <div class="shadow-tip">${sh.tip}</div>
          </div>
        `).join("")}

        <h3 style="margin-top:24px;">C. The ${monologueSec === 180 ? "3-Minute" : "2-Minute"} Solo Monologue Challenge</h3>
        <p>${unit.practice.monologuePrompt}</p>
        <div class="timer-box">
          <div>
            <div style="font-size:12px; font-weight:700; text-transform:uppercase; color:var(--cobalt);">Solo Speaking Timer</div>
            <div class="timer-display" id="timer-display">${formatTime(timerSeconds)}</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="timer-start-btn">▶ Start ${monologueLabel}</button>
            <button class="btn btn-secondary btn-sm" id="timer-pause-btn">Pause</button>
            <button class="btn btn-secondary btn-sm" id="timer-reset-btn">Reset</button>
          </div>
        </div>
        <div class="checklist">
          ${unit.practice.monologueChecklist.map((item, i) => `
            <label>
              <input type="checkbox" data-check-id="${apfx}_chk_${i}" ${state.checklist[`${apfx}_chk_${i}`] ? "checked" : ""}>
              <span>${item}</span>
            </label>
          `).join("")}
        </div>
        ${renderCompleteBar("practice", 7)}
      </section>

      <!-- 8. Self-Check Drills -->
      <section class="section-card ${secDone("drills") ? "is-completed" : ""}" id="${uid}-drills">
        <div class="section-header">
          <div>
            <span class="section-num">Section 8 · Прове́рка${renderDonePill("drills")}</span>
            <h2 class="section-title">Interactive Self-Check Drills</h2>
          </div>
        </div>

        <div class="drill-block">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <h3 style="margin:0;">${unit.drills.fillBlanks.title}</h3>
            <button class="btn btn-secondary btn-sm" id="toggle-cyr-pad-btn">⌨️ Toggle Cyrillic Mini-Keyboard</button>
          </div>
          <p style="color:var(--ink-muted); margin-top:4px;">${unit.drills.fillBlanks.instruction}</p>
          <div class="cyrillic-pad" id="cyrillic-pad">
            <div style="font-size:12px; color:var(--ink-muted);">Click inside any blank below, then tap letters to insert them:</div>
            <div class="cyr-keys">
              ${cyrillicChars.map((ch) => `<button type="button" class="cyr-key" data-cyr="${ch}">${ch}</button>`).join("")}
              <button type="button" class="cyr-key" data-cyr=" " style="padding:0 10px;">Space</button>
              <button type="button" class="cyr-key" data-cyr="BACK" style="padding:0 10px;">⌫</button>
            </div>
          </div>
          <div id="fill-blanks-container"></div>
        </div>

        <div class="drill-block">
          <h3>${unit.drills.grammarMc.title}</h3>
          <p style="color:var(--ink-muted);">${unit.drills.grammarMc.instruction}</p>
          <div id="grammar-mc-container"></div>
        </div>

        <div class="drill-block">
          <h3>${unit.drills.registerRadar.title}</h3>
          <p style="color:var(--ink-muted);">${unit.drills.registerRadar.instruction}</p>
          <div id="register-mc-container"></div>
        </div>

        <div class="drill-block">
          <h3>${unit.drills.translations.title}</h3>
          <p style="color:var(--ink-muted);">${unit.drills.translations.instruction}</p>
          <div id="translations-container"></div>
        </div>

        ${renderCompleteBar("drills", 8)}

        <div class="unit-footer-nav">
          ${prevUnit
            ? `<button class="btn btn-secondary" data-jump-view="${prevUnit.id}">← Unit ${prevUnit.num}: ${prevUnit.titleRu}</button>`
            : `<button class="btn btn-secondary" data-jump-view="diagnostic">← A2 → B1 Diagnostic</button>`}
          ${nextUnit
            ? `<button class="btn btn-primary" data-jump-view="${nextUnit.id}">Unit ${nextUnit.num}: ${nextUnit.titleRu} →</button>`
            : `<button class="btn btn-primary" data-jump-view="mock-exam">Take ТРКИ-1 Capstone Mock →</button>`}
        </div>
      </section>
    `;

    wireUnitEvents(unit, apfx, monologueSec);
    renderVocabSection(unit);
    renderFillBlanks(unit);
    renderMcBlock(unit.drills.grammarMc.items, "grammar-mc-container");
    renderMcBlock(unit.drills.registerRadar.items, "register-mc-container");
    renderTranslations(unit, apfx);
    bindSpeakButtons(main);

    main.querySelectorAll("[data-jump-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.jumpView));
    });

    main.querySelectorAll("[data-toggle-section]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const secId = btn.dataset.toggleSection;
        const secNum = btn.dataset.secNum;
        if (!state.completedSections) state.completedSections = {};
        const nowDone = !state.completedSections[secId];
        if (nowDone) state.completedSections[secId] = true;
        else delete state.completedSections[secId];

        saveState();

        // Update section card, header pill, button, and TOC link in-place (preserves scroll position!)
        const card = document.getElementById(secId);
        if (card) card.classList.toggle("is-completed", nowDone);

        const pill = main.querySelector(`[data-sec-pill="${secId}"]`);
        if (pill) pill.hidden = !nowDone;

        btn.classList.toggle("btn-completed", nowDone);
        btn.classList.toggle("btn-primary", !nowDone);
        btn.setAttribute("aria-pressed", nowDone ? "true" : "false");
        btn.textContent = nowDone ? "✓ Completed (Undo)" : "✓ Mark Section Completed";

        const tocLink = main.querySelector(`[data-toc-sec="${secId}"]`);
        if (tocLink) {
          tocLink.classList.toggle("is-completed", nowDone);
          const numEl = tocLink.querySelector(".toc-num");
          if (numEl) numEl.textContent = nowDone ? "✓" : tocLink.dataset.tocNum;
        }

        renderSidebar();
        applyStressMode(document.getElementById("sidebar-nav"));

        const uStats = getUnitSectionStats(unit.id, state);
        if (nowDone && uStats.done === uStats.total) {
          showToast(`🎉 Unit ${unit.num} complete! All ${uStats.total}/${uStats.total} sections finished!`);
        } else if (nowDone) {
          showToast(`Section ${secNum} marked completed (${uStats.done}/${uStats.total} in Unit ${unit.num})`);
        } else {
          showToast(`Section ${secNum} marked not completed`);
        }
      });
    });
  }

  function wireUnitEvents(unit, apfx, monologueSec = 120) {
    document.querySelectorAll("[data-toggle-line]").forEach((btn) => {
      btn.addEventListener("click", () => btn.closest(".dialogue-line").classList.toggle("revealed"));
    });

    const toggleAllBtn = document.getElementById("toggle-all-tr-btn");
    toggleAllBtn.addEventListener("click", () => {
      state.showAllTranslations = !state.showAllTranslations;
      saveState();
      document.querySelectorAll(".dialogue-line").forEach((el) => el.classList.toggle("revealed", state.showAllTranslations));
      toggleAllBtn.textContent = state.showAllTranslations ? "Hide All Translations" : "Show All Translations";
    });

    const playBtn = document.getElementById("play-dialogue-btn");
    playBtn.addEventListener("click", () => {
      if (dialoguePlaying) {
        stopAudio();
        return;
      }
      dialoguePlaying = true;
      playBtn.textContent = "⏹ Stop Dialogue";
      const lines = unit.dialogue.lines;
      let idx = 0;
      const playNext = () => {
        if (!dialoguePlaying || idx >= lines.length) {
          stopAudio();
          return;
        }
        document.querySelectorAll(".dialogue-line.speaking-now").forEach((el) => el.classList.remove("speaking-now"));
        const lineEl = document.querySelector(`[data-line-idx="${idx}"]`);
        if (lineEl) {
          lineEl.classList.add("speaking-now");
          lineEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
        const audioId = `${apfx}_dlg_${String(idx).padStart(2, "0")}`;
        playRussianAudio(lines[idx].ru, audioId, () => {
          idx++;
          if (dialoguePlaying) playNext();
        });
      };
      playNext();
    });

    document.querySelectorAll("[data-slang-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.slangFilter = btn.dataset.slangFilter;
        saveState();
        const y = window.scrollY;
        renderUnitView(unit);
        applyStressMode(document.getElementById("main-content"));
        window.scrollTo(0, y);
      });
    });

    document.querySelectorAll("[data-vocab-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.vocabTab = btn.dataset.vocabTab;
        saveState();
        document.querySelectorAll("[data-vocab-tab]").forEach((b) => b.classList.toggle("active", b.dataset.vocabTab === state.vocabTab));
        renderVocabSection(unit);
        applyStressMode(document.getElementById("vocab-body"));
      });
    });

    const bioInput = document.getElementById("writing-bio-input");
    const updateCount = () => {
      const words = bioInput.value.trim() ? bioInput.value.trim().split(/\s+/).length : 0;
      document.getElementById("bio-word-count").textContent = `${words} words`;
    };
    updateCount();
    bioInput.addEventListener("input", () => {
      state.unitDrafts[`${apfx}_writing`] = bioInput.value;
      saveState();
      updateCount();
    });

    const display = document.getElementById("timer-display");
    document.getElementById("timer-start-btn").addEventListener("click", () => {
      if (timerInterval) return;
      if (timerSeconds <= 0) timerSeconds = monologueSec;
      timerInterval = setInterval(() => {
        timerSeconds--;
        display.textContent = formatTime(timerSeconds);
        if (timerSeconds <= 0) {
          clearInterval(timerInterval);
          timerInterval = null;
          showToast(`🎉 ${monologueSec / 60} minutes complete! Great speaking session!`);
        }
      }, 1000);
    });
    document.getElementById("timer-pause-btn").addEventListener("click", () => {
      clearInterval(timerInterval);
      timerInterval = null;
    });
    document.getElementById("timer-reset-btn").addEventListener("click", () => {
      clearInterval(timerInterval);
      timerInterval = null;
      timerSeconds = monologueSec;
      display.textContent = formatTime(timerSeconds);
    });

    document.querySelectorAll("[data-check-id]").forEach((cb) => {
      cb.addEventListener("change", () => {
        state.checklist[cb.dataset.checkId] = cb.checked;
        saveState();
      });
    });

    const pad = document.getElementById("cyrillic-pad");
    document.getElementById("toggle-cyr-pad-btn").addEventListener("click", () => pad.classList.toggle("open"));
    pad.querySelectorAll("[data-cyr]").forEach((key) => {
      key.addEventListener("mousedown", (e) => e.preventDefault());
      key.addEventListener("click", () => {
        if (!activeBlankInput || !document.body.contains(activeBlankInput)) {
          activeBlankInput = document.querySelector(".question-card:not(.is-correct) .blank-input") || document.querySelector(".blank-input");
        }
        if (!activeBlankInput) return;
        const ch = key.dataset.cyr;
        const start = activeBlankInput.selectionStart ?? activeBlankInput.value.length;
        const end = activeBlankInput.selectionEnd ?? activeBlankInput.value.length;
        if (ch === "BACK") {
          if (start > 0) {
            activeBlankInput.value = activeBlankInput.value.slice(0, start - 1) + activeBlankInput.value.slice(end);
            activeBlankInput.setSelectionRange(start - 1, start - 1);
          }
        } else {
          activeBlankInput.value = activeBlankInput.value.slice(0, start) + ch + activeBlankInput.value.slice(end);
          activeBlankInput.setSelectionRange(start + ch.length, start + ch.length);
        }
        activeBlankInput.dispatchEvent(new Event("input"));
        activeBlankInput.focus();
      });
    });
  }

  function formatTime(sec) {
    return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  }

  function formatVocabGrammar(str) {
    if (!str) return "";
    const idx = str.indexOf(" · ");
    const pos = idx >= 0 ? str.slice(0, idx) : str;
    const notes = idx >= 0 ? str.slice(idx + 3) : "";
    let cls = "gram-other";
    if (/^nouns?\b/i.test(pos)) cls = "gram-noun";
    else if (/^(verbs?|motion verb|impers\. verb)/i.test(pos)) cls = "gram-verb";
    else if (/^(adj\.|past |pres\. )/i.test(pos)) cls = "gram-adj";
    return `<div class="vocab-gram"><span class="gram-pos ${cls}">${pos}</span>${notes ? `<span class="gram-forms">${notes}</span>` : ""}</div>`;
  }

  function renderVocabSection(unit) {
    const box = document.getElementById("vocab-body");
    const apfx = `u${String(unit.num).padStart(2, "0")}`;
    if (state.vocabTab === "table") {
      let idx = 0;
      box.innerHTML = unit.vocabGroups.map((grp) => `
        <h3 style="margin-top:18px; margin-bottom:8px;">${grp.title}</h3>
        <div class="table-wrap">
          <table class="mobile-stack-table">
            <thead><tr><th>Russian</th><th>Grammar &amp; Forms</th><th>English</th><th>Collocation / Usage</th><th style="width:68px;">Audio</th></tr></thead>
            <tbody>
              ${grp.items.map((it) => {
                const aid = `${apfx}_vocab_${String(idx++).padStart(2, "0")}`;
                return `
                  <tr>
                    <td data-label="Russian"><strong>${it.ru}</strong></td>
                    <td data-label="Grammar">${formatVocabGrammar(it.grammar)}</td>
                    <td data-label="English">${it.en}</td>
                    <td data-label="Usage" style="color:var(--ink-muted);">${it.extra}</td>
                    <td data-label="Audio"><button class="speak-btn" data-speak="${escapeHtml(it.ru)}" data-audio-id="${aid}">🔊</button></td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `).join("");
      bindSpeakButtons(box);
    } else {
      const card = fcDeck[fcIndex];
      const masteredCount = fcDeck.filter((c) => state.flashcardMastered[c.ru]).length;
      const isMastered = !!state.flashcardMastered[card.ru];
      box.innerHTML = `
        <div class="flashcard-stage">
          <div style="font-size:13px; color:var(--ink-muted);">
            Card <strong>${fcIndex + 1}</strong> of ${fcDeck.length} · Mastered: <strong>${masteredCount}/${fcDeck.length}</strong>
          </div>
          <div class="flashcard ${fcFlipped ? "flipped" : ""}" id="active-flashcard" role="button" tabindex="0">
            <div class="fc-category">${card.group}${isMastered ? " · ✓ Mastered" : ""}</div>
            ${fcFlipped
              ? `<div class="fc-main">${card.en}</div>
                 <div class="fc-extra"><strong>${card.ru}</strong>${card.grammar ? `<div class="fc-grammar">${formatVocabGrammar(card.grammar)}</div>` : "<br>"}${card.extra}</div>
                 <div class="fc-hint">Click card to flip back</div>`
              : `<div class="fc-main">${card.ru}</div>
                 <div class="fc-hint">Click card to reveal meaning, grammar &amp; usage</div>`}
          </div>
          <div class="fc-controls">
            <button class="btn btn-secondary btn-sm" id="fc-prev">← Prev</button>
            <button class="speak-btn" data-speak="${escapeHtml(card.ru)}" data-audio-id="${card.audioId}">🔊 Pronounce</button>
            <button class="btn btn-secondary btn-sm" id="fc-master">${isMastered ? "✓ Mastered (Undo)" : "Mark Mastered"}</button>
            <button class="btn btn-secondary btn-sm" id="fc-shuffle">🔀 Shuffle</button>
            <button class="btn btn-primary btn-sm" id="fc-next">Next →</button>
          </div>
        </div>
      `;
      document.getElementById("active-flashcard").addEventListener("click", () => {
        fcFlipped = !fcFlipped;
        renderVocabSection(unit);
        applyStressMode(box);
      });
      document.getElementById("fc-prev").addEventListener("click", () => {
        fcIndex = (fcIndex - 1 + fcDeck.length) % fcDeck.length;
        fcFlipped = false;
        renderVocabSection(unit);
        applyStressMode(box);
      });
      document.getElementById("fc-next").addEventListener("click", () => {
        fcIndex = (fcIndex + 1) % fcDeck.length;
        fcFlipped = false;
        renderVocabSection(unit);
        applyStressMode(box);
      });
      document.getElementById("fc-master").addEventListener("click", () => {
        state.flashcardMastered[card.ru] = !state.flashcardMastered[card.ru];
        saveState();
        renderVocabSection(unit);
        applyStressMode(box);
      });
      document.getElementById("fc-shuffle").addEventListener("click", () => {
        fcIndex = Math.floor(Math.random() * fcDeck.length);
        fcFlipped = false;
        renderVocabSection(unit);
        applyStressMode(box);
      });
      bindSpeakButtons(box);
    }
  }

  function renderFillBlanks(unit) {
    activeBlankInput = null;
    const container = document.getElementById("fill-blanks-container");
    container.innerHTML = unit.drills.fillBlanks.items.map((item, idx) => {
      const savedVal = state.unitDrafts[item.id] || "";
      const res = state.unitAnswers[item.id];
      const cardCls = res ? (res.correct ? "is-correct" : "is-wrong") : "";
      return `
        <div class="question-card ${cardCls}" data-fb-card="${item.id}">
          <div class="blank-row">
            <strong>${idx + 1}.</strong>
            <span>${item.before}</span>
            <input type="text" class="blank-input" data-fb-input="${item.id}" value="${escapeHtml(savedVal)}" placeholder="Type Russian answer..." autocomplete="off">
            <span>${item.after}</span>
            <span class="cue-pill">(${item.cue})</span>
          </div>
          <div class="blank-actions">
            <button class="btn btn-primary btn-sm" data-fb-check="${item.id}">Check</button>
            <button class="btn btn-secondary btn-sm" data-fb-hint="${item.id}">Hint</button>
            <button class="btn btn-secondary btn-sm" data-fb-reveal="${item.id}">Show Answer</button>
          </div>
          <div class="fb-feedback-slot" data-fb-slot="${item.id}">
            ${res ? `<div class="q-feedback"><strong>${res.correct ? "✅ Spot on!" : `❌ Answer: ${item.displayAnswer}`}</strong> — ${item.explanation}</div>` : ""}
          </div>
        </div>
      `;
    }).join("");

    container.querySelectorAll("[data-fb-input]").forEach((inp) => {
      inp.addEventListener("focus", () => { activeBlankInput = inp; });
      inp.addEventListener("input", () => {
        state.unitDrafts[inp.dataset.fbInput] = inp.value;
        saveState();
      });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") container.querySelector(`[data-fb-check="${inp.dataset.fbInput}"]`).click();
      });
    });

    container.querySelectorAll("[data-fb-check]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.fbCheck;
        const item = unit.drills.fillBlanks.items.find((x) => x.id === id);
        const inp = container.querySelector(`[data-fb-input="${id}"]`);
        const userNorm = normalizeRussian(inp.value);
        if (!userNorm) { showToast("Type an answer first (or click Hint / Show Answer)."); return; }
        const correct = item.answers.some((a) => normalizeRussian(a) === userNorm);
        state.unitAnswers[id] = { correct };
        saveState();
        renderFillBlanks(unit);
        applyStressMode(container);
      });
    });

    container.querySelectorAll("[data-fb-hint]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.fbHint;
        const item = unit.drills.fillBlanks.items.find((x) => x.id === id);
        const slot = container.querySelector(`[data-fb-slot="${id}"]`);
        slot.innerHTML = `<div class="q-feedback">💡 <strong>Hint:</strong> ${item.hint}</div>`;
        applyStressMode(slot);
      });
    });

    container.querySelectorAll("[data-fb-reveal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.fbReveal;
        const item = unit.drills.fillBlanks.items.find((x) => x.id === id);
        const inp = container.querySelector(`[data-fb-input="${id}"]`);
        inp.value = stripStress(item.displayAnswer);
        state.unitDrafts[id] = inp.value;
        state.unitAnswers[id] = { correct: true };
        saveState();
        renderFillBlanks(unit);
        applyStressMode(container);
      });
    });
  }

  function renderMcBlock(items, containerId) {
    const container = document.getElementById(containerId);
    container.innerHTML = items.map((q, idx) => {
      const chosen = state.unitAnswers[q.id];
      const isAnswered = chosen !== undefined;
      const isCorrect = isAnswered && chosen === q.answer;
      const cardCls = isAnswered ? (isCorrect ? "is-correct" : "is-wrong") : "";
      return `
        <div class="question-card ${cardCls}">
          <div class="q-prompt">${idx + 1}. ${q.prompt}</div>
          <div class="options-list">
            ${q.options.map((opt, oi) => {
              let cls = "";
              if (isAnswered) {
                if (oi === chosen && oi === q.answer) cls = "selected-correct";
                else if (oi === chosen && oi !== q.answer) cls = "selected-wrong";
                else if (oi === q.answer) cls = "reveal-right";
              }
              return `<button class="option-btn ${cls}" data-mc-id="${q.id}" data-mc-opt="${oi}">${String.fromCharCode(65 + oi)}) ${opt}</button>`;
            }).join("")}
          </div>
          ${isAnswered ? `<div class="q-feedback"><strong>${isCorrect ? "✅ Correct!" : "❌ Note why:"}</strong> ${q.explanation}</div>` : ""}
        </div>
      `;
    }).join("");

    container.querySelectorAll("[data-mc-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.unitAnswers[btn.dataset.mcId] = Number(btn.dataset.mcOpt);
        saveState();
        renderMcBlock(items, containerId);
        applyStressMode(container);
      });
    });
  }

  function renderTranslations(unit, apfx) {
    const container = document.getElementById("translations-container");
    container.innerHTML = unit.drills.translations.items.map((item, idx) => {
      const draft = state.unitDrafts[item.id] || "";
      const rating = state.translationRatings[item.id] || "";
      const aid = `${apfx}_tr_${String(idx).padStart(2, "0")}`;
      return `
        <div class="question-card">
          <div class="q-prompt">${idx + 1}. ${item.en}</div>
          <input type="text" class="blank-input" style="width:100%;" data-tr-input="${item.id}" value="${escapeHtml(draft)}" placeholder="Type your idiomatic Russian translation...">
          <details class="reveal-box">
            <summary>Reveal Model Answer &amp; Self-Rate</summary>
            <div style="margin-top:8px;">
              <div><strong>Model:</strong> ${item.model} <button class="speak-btn" style="margin-left:6px;" data-speak="${escapeHtml(item.model)}" data-audio-id="${aid}">🔊</button></div>
              <div style="font-size:13.5px; color:var(--ink-muted); margin-top:4px;">${item.note}</div>
              <div class="rate-group">
                <button class="rate-pill ${rating === "good" ? "active-good" : ""}" data-rate-id="${item.id}" data-rate="good">✓ Nailed it</button>
                <button class="rate-pill ${rating === "mid" ? "active-mid" : ""}" data-rate-id="${item.id}" data-rate="mid">~ Close</button>
                <button class="rate-pill ${rating === "rev" ? "active-rev" : ""}" data-rate-id="${item.id}" data-rate="rev">↻ Needs review</button>
              </div>
            </div>
          </details>
        </div>
      `;
    }).join("");

    container.querySelectorAll("[data-tr-input]").forEach((inp) => {
      inp.addEventListener("input", () => {
        state.unitDrafts[inp.dataset.trInput] = inp.value;
        saveState();
      });
    });
    container.querySelectorAll("[data-rate-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.translationRatings[btn.dataset.rateId] = btn.dataset.rate;
        saveState();
        const group = btn.parentElement;
        group.querySelectorAll(".rate-pill").forEach((p) => {
          p.className = "rate-pill";
          if (p === btn) p.classList.add(`active-${btn.dataset.rate}`);
        });
      });
    });
    bindSpeakButtons(container);
  }

  // View: Appendix A — Grammar Reference Hub
  function renderGrammarRefView() {
    const gr = DATA.appendices.grammarReference;
    const main = document.getElementById("main-content");
    main.innerHTML = `
      <section class="hero-card">
        <div class="kicker">Appendix A · Quick Reference</div>
        <h1 class="hero-title-ru">${gr.titleRu}</h1>
        <div class="hero-title-en">${gr.titleEn}</div>
        <p>${gr.intro}</p>
      </section>
      ${gr.sections.map((sec) => `
        <section class="section-card">
          <div class="section-header">
            <div><h2 class="section-title">${sec.title}</h2></div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr>${sec.headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
              <tbody>${sec.rows.map((r) => `<tr>${r.map((c, i) => `<td>${i === 0 ? `<strong>${c}</strong>` : c}</td>`).join("")}</tr>`).join("")}</tbody>
            </table>
          </div>
        </section>
      `).join("")}
    `;
  }

  // View: Appendix B — Searchable Complete Glossary & Slang Index
  function renderGlossaryView() {
    const main = document.getElementById("main-content");
    const allVocab = [];
    const allSlang = [];
    DATA.units.forEach((u) => {
      const apfx = `u${String(u.num).padStart(2, "0")}`;
      let vi = 0;
      u.vocabGroups.forEach((g) => {
        g.items.forEach((it) => {
          allVocab.push({ ...it, unitNum: u.num, unitId: u.id, audioId: `${apfx}_vocab_${String(vi++).padStart(2, "0")}` });
        });
      });
      u.slang.forEach((s, si) => {
        allSlang.push({ ...s, unitNum: u.num, unitId: u.id, audioId: `${apfx}_slang_${String(si).padStart(2, "0")}` });
      });
    });

    const sortRu = (a, b) => stripStress(a).localeCompare(stripStress(b), "ru");
    allVocab.sort((a, b) => sortRu(a.ru, b.ru));
    allSlang.sort((a, b) => sortRu(a.expr, b.expr));

    const q = normalizeRussian(state.glossaryQuery || "");
    const qRaw = (state.glossaryQuery || "").toLowerCase().trim();
    const uFilter = state.glossaryUnit;

    const filteredVocab = allVocab.filter((v) => {
      if (uFilter !== "ALL" && String(v.unitNum) !== uFilter) return false;
      if (!qRaw) return true;
      return (
        normalizeRussian(v.ru).includes(q) ||
        v.en.toLowerCase().includes(qRaw) ||
        v.extra.toLowerCase().includes(qRaw) ||
        normalizeRussian(v.grammar || "").includes(q) ||
        (v.grammar || "").toLowerCase().includes(qRaw)
      );
    });
    const filteredSlang = allSlang.filter((s) => {
      if (uFilter !== "ALL" && String(s.unitNum) !== uFilter) return false;
      if (!qRaw) return true;
      return normalizeRussian(s.expr).includes(q) || s.meaning.toLowerCase().includes(qRaw) || s.register.toLowerCase().includes(qRaw);
    });

    main.innerHTML = `
      <section class="hero-card">
        <div class="kicker">Appendix B · Searchable Index</div>
        <h1 class="hero-title-ru">По́лный слова́рь и жива́я речь</h1>
        <div class="hero-title-en">Complete Course Glossary (${allVocab.length} Core Words · ${allSlang.length} Slang &amp; Spoken Phrases)</div>
      </section>

      <section class="section-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:14px;">
          <div class="tab-bar">
            <button class="tab-btn ${state.glossaryTab === "vocab" ? "active" : ""}" data-gl-tab="vocab">Core Vocabulary (${filteredVocab.length})</button>
            <button class="tab-btn ${state.glossaryTab === "slang" ? "active" : ""}" data-gl-tab="slang">Slang &amp; Spoken (${filteredSlang.length})</button>
          </div>
          <select id="gl-unit-select" class="blank-input" style="min-width:150px; padding:6px 10px;">
            <option value="ALL">All 12 Units</option>
            ${DATA.units.map((u) => `<option value="${u.num}" ${uFilter === String(u.num) ? "selected" : ""}>Unit ${u.num}</option>`).join("")}
          </select>
        </div>
        <input id="gl-search" class="search-bar" type="text" value="${escapeHtml(state.glossaryQuery)}" placeholder="Search Russian, English, or grammar (e.g. душнила, indecl, 3rd decl, fleeting, verb)...">

        ${state.glossaryTab === "vocab"
          ? `<div class="table-wrap"><table class="mobile-stack-table">
              <thead><tr><th>Russian</th><th>Grammar &amp; Forms</th><th>English</th><th>Usage / Case</th><th>Unit</th><th style="width:64px;">Audio</th></tr></thead>
              <tbody>
                ${filteredVocab.map((v) => `
                  <tr>
                    <td data-label="Russian"><strong>${v.ru}</strong></td>
                    <td data-label="Grammar">${formatVocabGrammar(v.grammar)}</td>
                    <td data-label="English">${v.en}</td>
                    <td data-label="Usage" style="color:var(--ink-muted);">${v.extra}</td>
                    <td data-label="Unit"><span class="nav-badge">U${v.unitNum}</span></td>
                    <td data-label="Audio"><button class="speak-btn" data-speak="${escapeHtml(v.ru)}" data-audio-id="${v.audioId}">🔊</button></td>
                  </tr>
                `).join("")}
              </tbody>
            </table></div>`
          : `<div class="slang-grid">
              ${filteredSlang.map((s) => `
                <div class="slang-card">
                  <div class="slang-head">
                    <div>
                      <div class="slang-expr">${s.expr}</div>
                      <div class="slang-literal">Unit ${s.unitNum} · ${s.literal}</div>
                    </div>
                    <div style="display:flex; flex-direction:column; align-items:flex-end; gap:6px;">
                      <span class="reg-badge ${s.regClass}">${s.register}</span>
                      <button class="speak-btn" data-speak="${escapeHtml(s.example)}" data-audio-id="${s.audioId}">🔊</button>
                    </div>
                  </div>
                  <div><strong>Meaning:</strong> ${s.meaning}</div>
                  <div class="slang-example">${s.example}</div>
                </div>
              `).join("")}
            </div>`}
      </section>
    `;

    main.querySelectorAll("[data-gl-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.glossaryTab = btn.dataset.glTab;
        saveState();
        renderGlossaryView();
        applyStressMode(main);
      });
    });
    document.getElementById("gl-unit-select").addEventListener("change", (e) => {
      state.glossaryUnit = e.target.value;
      saveState();
      renderGlossaryView();
      applyStressMode(main);
    });
    const searchEl = document.getElementById("gl-search");
    searchEl.addEventListener("input", () => {
      state.glossaryQuery = searchEl.value;
      const pos = searchEl.selectionStart;
      renderGlossaryView();
      applyStressMode(main);
      const newInput = document.getElementById("gl-search");
      newInput.focus();
      newInput.setSelectionRange(pos, pos);
    });
    bindSpeakButtons(main);
  }

  // View: Appendix C — TRKI-1 Capstone Mock Exam
  function renderMockExamView() {
    const m = DATA.appendices.mockExam;
    const main = document.getElementById("main-content");
    clearInterval(timerInterval);
    timerInterval = null;
    timerSeconds = 180;

    const renderMockQs = (questions, startNum) =>
      questions.map((q, idx) => {
        const chosen = state.mockAnswers[q.id];
        const isAnswered = chosen !== undefined;
        const isCorrect = isAnswered && chosen === q.answer;
        const cardCls = isAnswered ? (isCorrect ? "is-correct" : "is-wrong") : "";
        return `
          <div class="question-card ${cardCls}">
            <div class="q-prompt">${startNum + idx}. ${q.prompt}</div>
            <div class="options-list">
              ${q.options.map((opt, oi) => {
                let cls = "";
                if (isAnswered) {
                  if (oi === chosen && oi === q.answer) cls = "selected-correct";
                  else if (oi === chosen && oi !== q.answer) cls = "selected-wrong";
                  else if (oi === q.answer) cls = "reveal-right";
                }
                return `<button class="option-btn ${cls}" data-mock-id="${q.id}" data-mock-opt="${oi}">${String.fromCharCode(65 + oi)}) ${opt}</button>`;
              }).join("")}
            </div>
            ${isAnswered ? `<div class="q-feedback"><strong>${isCorrect ? "✅ Correct!" : "❌ Review:"}</strong> ${q.explanation}</div>` : ""}
          </div>
        `;
      }).join("");

    const allQs = [...m.grammarSection.questions, ...m.readingSection.questions];
    const answered = allQs.filter((q) => state.mockAnswers[q.id] !== undefined).length;
    const correct = allQs.filter((q) => state.mockAnswers[q.id] === q.answer).length;
    const pct = Math.round((correct / allQs.length) * 100);
    const verdict = answered < allQs.length
      ? `Answer all ${allQs.length} objective questions to calculate your ТРКИ-1 readiness score (66%+ is the official ТРКИ-1 pass mark!).`
      : pct >= 85
        ? "🎉 Strong B1+ / Ready to Bridge to B2! Your control of Russian cases, aspect, motion, and complex syntax is genuinely solid."
        : pct >= 66
          ? "✅ Solid CEFR B1 Pass! Review any missed unit explanations above to polish your weak spots."
          : "Keep building! Revisit the specific unit numbers cited in the explanations above and retry.";

    main.innerHTML = `
      <section class="hero-card">
        <div class="kicker">Appendix C · Full-Course Capstone</div>
        <h1 class="hero-title-ru">${m.titleRu}</h1>
        <div class="hero-title-en">${m.titleEn}</div>
        <p>${m.intro}</p>
      </section>

      <section class="section-card">
        <div class="section-header"><div><h2 class="section-title">${m.grammarSection.title}</h2></div></div>
        <p style="margin-top:0; color:var(--ink-muted);">${m.grammarSection.subtitle}</p>
        ${renderMockQs(m.grammarSection.questions, 1)}
      </section>

      <section class="section-card">
        <div class="section-header"><div><h2 class="section-title">${m.readingSection.title}</h2></div></div>
        <div class="profile-card">
          <div class="profile-head">
            <span class="profile-name">${m.readingSection.passage.title}</span>
            <button class="speak-btn" data-speak="${escapeHtml(m.readingSection.passage.text)}" data-audio-id="mock_read">🔊 Listen</button>
          </div>
          <p class="profile-text">${m.readingSection.passage.text}</p>
        </div>
        ${renderMockQs(m.readingSection.questions, 16)}
      </section>

      <section class="scorecard">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div class="kicker">Objective Score (Grammar + Reading)</div>
            <div class="score-big">${correct} / ${allQs.length} (${pct}%)</div>
            <div style="font-size:13px; color:var(--ink-muted);">${answered} of ${allQs.length} answered · Official ТРКИ-1 pass threshold: 66%</div>
          </div>
          <button class="btn btn-secondary btn-sm" id="clear-mock-btn">Retake Mock</button>
        </div>
        <p style="margin-top:12px; font-weight:600;">${verdict}</p>
      </section>

      <section class="section-card" style="margin-top:24px;">
        <div class="section-header"><div><h2 class="section-title">${m.writingSection.title}</h2></div></div>
        <p>${m.writingSection.prompt}</p>
        <textarea id="mock-essay-input" class="writing-textarea" style="min-height:200px;" placeholder="Напиши́те ва́ше эссе́ здесь...">${escapeHtml(state.unitDrafts["mock_essay"] || "")}</textarea>
        <div class="writing-meta"><span id="mock-word-count">0 words (Target: 180–220)</span><span>Auto-saved</span></div>
        <details class="reveal-box">
          <summary>Compare with B1 Model Essay</summary>
          <p style="margin:10px 0 0; font-size:15px;">${m.writingSection.model}</p>
          <div style="margin-top:8px;"><button class="speak-btn" data-speak="${escapeHtml(m.writingSection.model)}" data-audio-id="mock_model">🔊 Listen to Model Essay</button></div>
        </details>
      </section>

      <section class="section-card">
        <div class="section-header"><div><h2 class="section-title">${m.speakingSection.title}</h2></div></div>
        <p>${m.speakingSection.prompt}</p>
        <div class="timer-box">
          <div>
            <div style="font-size:12px; font-weight:700; text-transform:uppercase; color:var(--cobalt);">Capstone Speaking Timer</div>
            <div class="timer-display" id="timer-display">${formatTime(timerSeconds)}</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="timer-start-btn">▶ Start 3:00</button>
            <button class="btn btn-secondary btn-sm" id="timer-pause-btn">Pause</button>
            <button class="btn btn-secondary btn-sm" id="timer-reset-btn">Reset</button>
          </div>
        </div>
        <div class="checklist">
          ${m.speakingSection.rubric.map((r, i) => `
            <label>
              <input type="checkbox" data-check-id="mock_chk_${i}" ${state.checklist[`mock_chk_${i}`] ? "checked" : ""}>
              <span>${r}</span>
            </label>
          `).join("")}
        </div>
      </section>
    `;

    main.querySelectorAll("[data-mock-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mockAnswers[btn.dataset.mockId] = Number(btn.dataset.mockOpt);
        saveState();
        const y = window.scrollY;
        renderMockExamView();
        applyStressMode(main);
        window.scrollTo(0, y);
      });
    });

    document.getElementById("clear-mock-btn").addEventListener("click", () => {
      state.mockAnswers = {};
      saveState();
      renderMockExamView();
      applyStressMode(main);
      showToast("Mock exam reset!");
    });

    const essayEl = document.getElementById("mock-essay-input");
    const updWords = () => {
      const w = essayEl.value.trim() ? essayEl.value.trim().split(/\s+/).length : 0;
      document.getElementById("mock-word-count").textContent = `${w} words (Target: 180–220)`;
    };
    updWords();
    essayEl.addEventListener("input", () => {
      state.unitDrafts["mock_essay"] = essayEl.value;
      saveState();
      updWords();
    });

    const display = document.getElementById("timer-display");
    document.getElementById("timer-start-btn").addEventListener("click", () => {
      if (timerInterval) return;
      if (timerSeconds <= 0) timerSeconds = 180;
      timerInterval = setInterval(() => {
        timerSeconds--;
        display.textContent = formatTime(timerSeconds);
        if (timerSeconds <= 0) {
          clearInterval(timerInterval);
          timerInterval = null;
          showToast("🎉 3 minutes complete! Bravo!");
        }
      }, 1000);
    });
    document.getElementById("timer-pause-btn").addEventListener("click", () => { clearInterval(timerInterval); timerInterval = null; });
    document.getElementById("timer-reset-btn").addEventListener("click", () => { clearInterval(timerInterval); timerInterval = null; timerSeconds = 180; display.textContent = formatTime(timerSeconds); });
    main.querySelectorAll("[data-check-id]").forEach((cb) => {
      cb.addEventListener("change", () => { state.checklist[cb.dataset.checkId] = cb.checked; saveState(); });
    });
    bindSpeakButtons(main);
  }

  function bindSpeakButtons(root) {
    root.querySelectorAll("[data-speak]").forEach((btn) => {
      if (btn.dataset.speakBound === "1") return;
      btn.dataset.speakBound = "1";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        stopAudio();
        playRussianAudio(btn.dataset.speak, btn.dataset.audioId || null);
      });
    });
  }

  function switchView(viewId, scrollTargetId = null) {
    stopAudio();
    clearInterval(timerInterval);
    timerInterval = null;
    fcIndex = 0;
    fcFlipped = false;
    state.view = viewId;
    if (viewId && viewId.startsWith("unit-")) {
      expandedUnits.add(viewId);
      const uObj = getUnitById(viewId);
      if (uObj) {
        const modIdx = COURSE_MODULES.indexOf(uObj.module);
        if (modIdx >= 0) expandedGroups.add(`mod-${modIdx}`);
      }
    } else if (viewId === "home" || viewId === "diagnostic") {
      expandedGroups.add("front");
    } else if (viewId === "grammar-ref" || viewId === "glossary" || viewId === "mock-exam") {
      expandedGroups.add("back");
    }
    saveState();
    renderAll();
    if (scrollTargetId) {
      const targetEl = document.getElementById(scrollTargetId);
      if (targetEl && typeof targetEl.scrollIntoView === "function") {
        targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setSidebarOpen(isOpen) {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    if (sidebar) sidebar.classList.toggle("open", isOpen);
    if (backdrop) backdrop.classList.toggle("open", isOpen);
    document.body.classList.toggle("drawer-open", isOpen);
  }

  function updateThemeMeta() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", state.darkMode ? "#1a1f27" : "#ffffff");
  }

  function renderAll() {
    document.body.classList.toggle("dark", state.darkMode);
    updateThemeMeta();
    document.getElementById("tts-speed-toggle").querySelector(".pill-label").textContent = `${state.ttsRate}×`;
    renderSidebar();

    if (state.view === "home") renderHomeView();
    else if (state.view === "diagnostic") renderDiagnosticView();
    else if (state.view === "grammar-ref" && DATA.appendices) renderGrammarRefView();
    else if (state.view === "glossary" && DATA.appendices) renderGlossaryView();
    else if (state.view === "mock-exam" && DATA.appendices) renderMockExamView();
    else {
      const unit = getUnitById(state.view) || DATA.units[0];
      renderUnitView(unit);
    }

    applyStressMode(document.body);
    updateProgressWidget();
  }

  // Global Topbar Listeners
  document.getElementById("brand-home").addEventListener("click", () => switchView("home"));
  document.getElementById("brand-home").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); switchView("home"); }
  });

  document.getElementById("stress-toggle").addEventListener("click", () => {
    state.showStress = !state.showStress;
    saveState();
    applyStressMode(document.body);
    showToast(state.showStress ? "Stress marks shown (Study Mode)" : "Stress marks hidden (Real-World Challenge!)");
  });

  document.getElementById("voice-select").addEventListener("change", (e) => {
    state.voiceURI = e.target.value;
    saveState();
    const label = e.target.options[e.target.selectedIndex]?.textContent || "Selected voice";
    showToast(`Voice: ${label}`);
    playRussianAudio("Приве́т! Дава́й на ты!", "preview_sample");
  });

  document.getElementById("tts-speed-toggle").addEventListener("click", () => {
    state.ttsRate = state.ttsRate === 0.9 ? 0.72 : state.ttsRate === 0.72 ? 1.05 : 0.9;
    saveState();
    document.getElementById("tts-speed-toggle").querySelector(".pill-label").textContent = `${state.ttsRate}×`;
    showToast(`Audio playback speed set to ${state.ttsRate}×`);
  });

  document.getElementById("theme-toggle").addEventListener("click", () => {
    state.darkMode = !state.darkMode;
    saveState();
    document.body.classList.toggle("dark", state.darkMode);
    updateThemeMeta();
  });

  document.getElementById("print-btn").addEventListener("click", () => window.print());
  document.getElementById("menu-toggle").addEventListener("click", () => {
    const isOpen = document.getElementById("sidebar").classList.contains("open");
    setSidebarOpen(!isOpen);
  });
  const backdropEl = document.getElementById("sidebar-backdrop");
  if (backdropEl) backdropEl.addEventListener("click", () => setSidebarOpen(false));

  // Backup / Transfer Progress Modal
  const syncModal = document.getElementById("sync-modal");
  const syncSummaryEl = document.getElementById("sync-local-summary");
  const syncExportWrap = document.getElementById("sync-export-wrap");
  const syncExportOut = document.getElementById("sync-export-output");
  const syncImportIn = document.getElementById("sync-import-input");
  const syncStatusEl = document.getElementById("sync-status");
  const syncFileInput = document.getElementById("sync-file-input");

  function setSyncStatus(msg, kind = "") {
    if (!syncStatusEl) return;
    syncStatusEl.textContent = msg;
    syncStatusEl.className = kind ? `sync-status ${kind}` : "sync-status";
  }

  function setSyncModalOpen(isOpen) {
    if (!syncModal) return;
    if (isOpen) {
      setSidebarOpen(false);
      const s = summarizeProgress(state);
      if (syncSummaryEl) {
        syncSummaryEl.textContent = `Saved on this device: ${s.sectionsDone}/${s.sectionsTotal} sections · ${s.drillsDone} drills · ${s.mastered} mastered cards · ${s.drafts} drafts${s.exams ? ` · ${s.exams} exam Qs` : ""}`;
      }
      if (syncExportWrap) syncExportWrap.hidden = true;
      setSyncStatus("");
      syncModal.hidden = false;
      document.body.classList.add("drawer-open");
    } else {
      syncModal.hidden = true;
      document.body.classList.remove("drawer-open");
    }
  }

  const syncOpenBtn = document.getElementById("sync-progress-btn");
  if (syncOpenBtn) syncOpenBtn.addEventListener("click", () => setSyncModalOpen(true));
  const syncCloseBtn = document.getElementById("sync-modal-close");
  if (syncCloseBtn) syncCloseBtn.addEventListener("click", () => setSyncModalOpen(false));
  if (syncExportOut) {
    syncExportOut.addEventListener("click", () => {
      syncExportOut.focus();
      if (typeof syncExportOut.select === "function") syncExportOut.select();
    });
  }
  if (syncModal) {
    syncModal.addEventListener("click", (e) => {
      if (e.target === syncModal) setSyncModalOpen(false);
    });
  }

  const syncCopyBtn = document.getElementById("sync-copy-btn");
  if (syncCopyBtn) {
    syncCopyBtn.addEventListener("click", async () => {
      try {
        const code = await encodeProgressCode(state);
        if (syncExportWrap) syncExportWrap.hidden = false;
        if (syncExportOut) syncExportOut.value = code;
        const copied = await copyTextRobust(code, syncExportOut);
        showToast(copied ? `Sync code copied (${code.length} chars)!` : "Sync code generated — copy it from the box below.");
      } catch (err) {
        setSyncStatus(err.message || "Could not generate sync code.", "is-err");
      }
    });
  }

  const syncDownloadBtn = document.getElementById("sync-download-btn");
  if (syncDownloadBtn) {
    syncDownloadBtn.addEventListener("click", () => {
      const backupObj = {
        format: "zhivoy-russkiy-b1-backup",
        version: 2,
        exportedAt: new Date().toISOString(),
        state: buildCompactPayload(state)
      };
      const blob = new Blob([JSON.stringify(backupObj, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `zhivoy-russkiy-b1-progress-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Backup .json file downloaded!");
    });
  }

  async function applyImportedText(rawText) {
    try {
      const imported = await decodeProgressInput(rawText);
      const modeInput = document.querySelector('input[name="sync-mode"]:checked');
      const mode = modeInput ? modeInput.value : "merge";

      if (mode === "replace") {
        const cur = summarizeProgress(state);
        const hasLocal = cur.sectionsDone > 0 || cur.drillsDone > 0 || cur.mastered > 0 || cur.drafts > 0 || cur.exams > 0;
        if (hasLocal && !confirm("Replace all progress on this device with the imported backup?")) {
          return;
        }
        state = { ...createFreshDefaultState(), ...imported };
      } else {
        state = mergeStates(state, imported);
      }

      saveState();
      populateVoiceSelector();
      renderAll();
      const s = summarizeProgress(state);
      if (syncSummaryEl) {
        syncSummaryEl.textContent = `Saved on this device: ${s.sectionsDone}/${s.sectionsTotal} sections · ${s.drillsDone} drills · ${s.mastered} mastered cards · ${s.drafts} drafts${s.exams ? ` · ${s.exams} exam Qs` : ""}`;
      }
      if (syncImportIn) syncImportIn.value = "";
      setSyncStatus(`Progress ${mode === "replace" ? "restored" : "merged"}! (${s.sectionsDone}/${s.sectionsTotal} sections · ${s.drillsDone} drills · ${s.mastered} cards)`, "is-ok");
      showToast(mode === "replace" ? "Progress restored!" : "Progress merged!");
    } catch (err) {
      setSyncStatus(err.message || "Invalid backup code.", "is-err");
    }
  }

  const syncApplyBtn = document.getElementById("sync-apply-btn");
  if (syncApplyBtn) {
    syncApplyBtn.addEventListener("click", () => applyImportedText(syncImportIn ? syncImportIn.value : ""));
  }

  const syncUploadBtn = document.getElementById("sync-upload-btn");
  if (syncUploadBtn && syncFileInput) {
    syncUploadBtn.addEventListener("click", () => syncFileInput.click());
    syncFileInput.addEventListener("change", () => {
      const file = syncFileInput.files && syncFileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        applyImportedText(String(reader.result || ""));
        syncFileInput.value = "";
      };
      reader.onerror = () => setSyncStatus("Could not read the selected file.", "is-err");
      reader.readAsText(file);
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setSidebarOpen(false);
      setSyncModalOpen(false);
    }
  });

  document.getElementById("reset-progress-btn").addEventListener("click", () => {
    if (!confirm("Reset all saved section progress, quiz answers, drafts, and checklists?")) return;
    localStorage.removeItem(STORAGE_KEY);
    state = createFreshDefaultState();
    populateVoiceSelector();
    renderAll();
    showToast("All saved progress reset.");
  });

  if ("speechSynthesis" in window) {
    populateVoiceSelector();
    window.speechSynthesis.onvoiceschanged = populateVoiceSelector;
  } else {
    populateVoiceSelector();
  }

  renderAll();
})();
