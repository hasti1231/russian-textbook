const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(ROOT, "web");
const DATA_DIR = path.join(WEB_DIR, "data");
const BOOK_DIR = path.join(ROOT, "book");

const VALID_REGISTERS = new Map([
  ["Neutral-Spoken", "reg-neutral"],
  ["Casual / Friends", "reg-casual"],
  ["Modern Slang", "reg-slang"],
  ["Fast Speech / Texting", "reg-texting"]
]);
const VALID_BLOCK_TYPES = new Set(["subheading", "paragraph", "table", "cards", "trap", "callout"]);
const BAD_LIST = [
  "зво́нит", "зво́нят", "зво́нишь", "до́говор", "до́говора", "ква́ртал", "красиве́е", "отпу́ск",
  "по́няла", "на́чала", "взя́ла", "сня́ла", "про́дала", "отда́ла", "при́няла",
  "вы́ходным", "вы́ходные", "вы́ходных", "золо́то", "замкну́тый", "лади́ть", "полади́ть",
  "фа́нат", "фа́наты", "по́ехал", "езди́л", "оказыва́ется", "сна́чала", "друзьями́",
  "воо́бще", "производи́шь", "вклю́чит", "средства́", "торто́в", "торты́", "обеспече́ние",
  "ката́лог", "свекла́", "восстанавли́ваться", "но́востях", "спойлери́ть", "затяну́тый",
  "напи́савший", "двига́ться", "экономи́ть", "дика́рём"
];

const issues = [];
const addIssue = (scope, msg) => issues.push(`[ERROR] ${scope}: ${msg}`);

function scanText(text, scope) {
  if (typeof text !== "string" || !text) return;
  if (/[ёЁ]\u0301/.test(text)) addIssue(scope, `Illegal accent on ё/Ё in: "${text.slice(0, 120)}"`);
  const badAttach = text.match(/[^аеиоуыэюяАЕИОУЫЭЮЯ]\u0301/g);
  if (badAttach) addIssue(scope, `Accent on non-vowel (${badAttach.join(", ")})`);
  for (const rawW of text.match(/[а-яА-ЯёЁ\u0301-]+/g) || []) {
    for (const w of rawW.split("-")) {
      if ((w.match(/\u0301/g) || []).length > 1) addIssue(scope, `Double stress in "${w}"`);
      const lower = w.toLowerCase();
      for (const bad of BAD_LIST) {
        if (lower === bad) {
          const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          if (!new RegExp(`(?:NEVER|NOT|❌|≠|not\\s+\\*?)\\s*(?:в\\s+)?[«*]?${escaped}`, "i").test(text)) {
            addIssue(scope, `Wrong stress "${w}"`);
          }
        }
      }
    }
  }
}

function walkStrings(obj, scope) {
  if (typeof obj === "string") scanText(obj, scope);
  else if (Array.isArray(obj)) obj.forEach((v, i) => walkStrings(v, `${scope}[${i}]`));
  else if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      if (!["answers", "speak", "id", "slug", "regClass"].includes(k)) walkStrings(v, `${scope}.${k}`);
    }
  }
}

function main() {
  const ctx = { window: {} };
  const files = ["audio-manifest.js", "course-meta.js", "diagnostic.js", ...fs.readdirSync(DATA_DIR).filter((f) => /^unit-\d+\.js$/.test(f)).sort(), "appendices.js"];
  for (const f of files) vm.runInNewContext(fs.readFileSync(path.join(DATA_DIR, f), "utf8"), ctx, { filename: f });
  const data = ctx.window.TEXTBOOK_DATA;
  const manifest = ctx.window.AUDIO_MANIFEST || {};
  if (data.units.length !== 12) addIssue("UNITS", `Expected 12 units, got ${data.units.length}`);
  for (const u of data.units) {
    walkStrings(u, `Unit ${u.num}`);
    u.slang.forEach((s, i) => { if (VALID_REGISTERS.get(s.register) !== s.regClass) addIssue(`Unit ${u.num}`, `Bad slang regClass at ${i}`); });
    u.grammar.pillars.forEach((p, pi) => p.blocks.forEach((b, bi) => { if (!VALID_BLOCK_TYPES.has(b.type)) addIssue(`Unit ${u.num}`, `Bad block type ${b.type}`); }));
    for (const key of ["grammarMc", "registerRadar"]) {
      u.drills[key].items.forEach((q) => { if (q.answer < 0 || q.answer >= q.options.length) addIssue(`Unit ${u.num}`, `Bad MC answer on ${q.id}`); });
    }
    if (!fs.existsSync(path.join(BOOK_DIR, `unit-${String(u.num).padStart(2, "0")}-${u.slug}.md`))) addIssue(`Unit ${u.num}`, "Missing exported Markdown");
  }
  walkStrings(data.diagnostic, "Diagnostic");
  walkStrings(data.appendices, "Appendices");
  for (const [id, rel] of Object.entries(manifest)) {
    const fp = path.join(WEB_DIR, rel);
    if (!fs.existsSync(fp) || fs.statSync(fp).size < 1000) addIssue("Audio", `Missing/corrupt MP3: ${id}`);
  }
  console.log(`Audit complete: ${data.units.length}/12 units, ${Object.keys(manifest).length} audio clips, ${issues.length} errors.`);
  if (issues.length) { issues.forEach((x) => console.log(x)); process.exit(1); }
}

main();
