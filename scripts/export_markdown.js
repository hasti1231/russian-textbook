/**
 * Exports all structured JS unit & appendix modules into clean,
 * publication-grade Markdown files in ../book/
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "web", "data");
const BOOK_DIR = path.join(ROOT, "book");

function loadTextbookData() {
  const ctx = { window: {} };
  const orderedFiles = [
    "course-meta.js",
    "diagnostic.js",
    "appendices.js",
    ...fs.readdirSync(DATA_DIR).filter((f) => /^unit-\d+\.js$/.test(f)).sort()
  ];
  for (const file of orderedFiles) {
    const full = path.join(DATA_DIR, file);
    if (fs.existsSync(full)) vm.runInNewContext(fs.readFileSync(full, "utf8"), ctx, { filename: file });
  }
  return ctx.window.TEXTBOOK_DATA;
}

function mdEscapeCell(str) {
  return String(str || "").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
}

function renderTable(headers, rows) {
  return [
    `| ${headers.map(mdEscapeCell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.map(mdEscapeCell).join(" | ")} |`)
  ].join("\n");
}

function renderUnitMarkdown(u) {
  const out = [];
  out.push(`# Unit ${u.num}: ${u.titleRu}`, `### *${u.titleEn}*`, "", `> **${u.module}** · **Level:** ${u.level}`, "", "---", "");
  out.push(`## 1. Unit Goals (*Це́ли уро́ка*)`, "", `By the end of Unit ${u.num}, you will be able to:`, "");
  for (const g of u.goals) out.push(`- ${g}`);
  out.push("", "---", "", `## 2. Real-Life Dialogue (*Разгово́р*)`, "", `### «${u.dialogue.titleRu}» *(${u.dialogue.titleEn})*`, "", `**Context:** ${u.dialogue.context}`, "");
  for (const line of u.dialogue.lines) out.push(`**${line.speaker}:** ${line.ru}`, "");
  out.push(`<details>`, `<summary><strong>Click to reveal English Translation &amp; Notes</strong></summary>`, "");
  for (const line of u.dialogue.lines) {
    out.push(`- **${line.speaker}:** ${line.en}`);
    if (line.note) out.push(`  - *Note:* ${line.note}`);
  }
  out.push("", `</details>`, "", `### Spoken vs. Textbook Breakdown`, "", renderTable(["What they actually said", "Stiff textbook equivalent", "Why the spoken version works better"], u.dialogue.spokenVsTextbook.map((r) => [`**${r.spoken}**`, r.textbook, r.why])), "", "---", "");
  out.push(`## 3. Жива́я речь: Real-World Slang & Spoken Russian`, "", renderTable(["Expression", "Register", "Origin / Literal", "Real Meaning & Example", "Usage Tip"], u.slang.map((s) => [`**${s.expr}**`, `\`${s.register}\``, s.literal, `${s.meaning}<br>*${s.example}*`, s.tip])), "", "---", "");
  out.push(`## 4. Core Vocabulary & Collocations (*Слова́рь*)`, "");
  u.vocabGroups.forEach((grp, idx) => {
    out.push(`### ${String.fromCharCode(65 + idx)}. ${grp.title}`, "", renderTable(["Russian", "English", "Collocation / Usage Note"], grp.items.map((it) => [`**${it.ru}**`, it.en, it.extra])), "");
  });
  out.push("---", "", `## 5. Grammar Workshop (*Грамма́тика*)`, "");
  for (const pillar of u.grammar.pillars) {
    out.push(`### ${pillar.title}`, "", pillar.lead, "");
    for (const blk of pillar.blocks) {
      if (blk.type === "subheading") out.push(`#### ${blk.text}`, "");
      else if (blk.type === "paragraph") out.push(blk.text, "");
      else if (blk.type === "table") out.push(renderTable(blk.headers, blk.rows), "");
      else if (blk.type === "cards") {
        for (const it of blk.items) { out.push(`- **${it.title}**${it.subtitle ? ` — *${it.subtitle}*` : ""}`, `  - ${it.body}`); }
        out.push("");
      } else if (blk.type === "trap") {
        out.push(`> **⚠️ ${blk.title}**`, `> ${blk.body}`);
        for (const ex of blk.examples || []) out.push(`> - ${ex}`);
        out.push("");
      } else if (blk.type === "callout") {
        out.push(`> **💡 ${blk.title}**`);
        if (blk.body) out.push(`> ${blk.body}`);
        for (const ex of blk.items || []) out.push(`> - ${ex}`);
        out.push("");
      }
    }
  }
  out.push("---", "", `## 6. Reading & Culture (*Чте́ние и культу́ра*)`, "", `### ${u.reading.titleRu} *(${u.reading.titleEn})*`, "", u.reading.intro, "");
  for (const p of u.reading.passages) out.push(`#### ${p.name}${p.tag ? ` · *${p.tag}*` : ""}`, "", `> ${p.text}`, "");
  out.push(`**Mini-Glossary:** ${u.reading.glossary.map((g) => `**${g.ru}** — ${g.en}`).join("; ")}.`, "", `#### Comprehension & Grammar Check`, "");
  u.reading.questions.forEach((q, i) => out.push(`${i + 1}. ${q.q}`));
  out.push("", `### ${u.culture.title}`, "");
  for (const c of u.culture.cards) out.push(`**${c.heading}**`, "", c.body, "");
  out.push("---", "", `## 7. Practical Writing & Solo Speaking (*Пра́ктика*)`, "", `### ${u.practice.writingTitle}`, "", u.practice.writingPrompt, "", `<details>`, `<summary><strong>Click to view B1 Model Answer</strong></summary>`, "", `> ${u.practice.writingModel}`, "", `</details>`, "");
  out.push(`### B. Solo Speaking & Shadowing Lab`, "", `Read each chunk aloud 3 times at natural pace. Pause briefly at \`|\`, lift pitch on \`↗\`, and drop on \`↘\`:`, "");
  u.practice.shadowing.forEach((s, i) => out.push(`${i + 1}. \`${s.ru}\` — *${s.tip}*`));
  out.push("", `#### Solo Monologue Challenge`, "", `> **Prompt:** ${u.practice.monologuePrompt}`, "");
  for (const item of u.practice.monologueChecklist) out.push(`- [ ] ${item}`);
  out.push("", "---", "", `## 8. Self-Check Drills (*Прове́рка*)`, "");
  out.push(`### ${u.drills.fillBlanks.title}`, `*${u.drills.fillBlanks.instruction}*`, "");
  u.drills.fillBlanks.items.forEach((it, i) => out.push(`${i + 1}. ${it.before} ________________________ ${it.after} *(${it.cue})*`));
  out.push("", `### ${u.drills.grammarMc.title}`, `*${u.drills.grammarMc.instruction}*`, "");
  u.drills.grammarMc.items.forEach((q, i) => out.push(`${i + 1}. ${q.prompt}`, `   ${q.options.map((o, oi) => `${String.fromCharCode(65 + oi)}) ${o}`).join("  |  ")}`));
  out.push("", `### ${u.drills.registerRadar.title}`, `*${u.drills.registerRadar.instruction}*`, "");
  u.drills.registerRadar.items.forEach((q, i) => { out.push(`${i + 1}. **${q.prompt}**`); q.options.forEach((o, oi) => out.push(`   - ${String.fromCharCode(65 + oi)}) ${o}`)); });
  out.push("", `### ${u.drills.translations.title}`, `*${u.drills.translations.instruction}*`, "");
  u.drills.translations.items.forEach((t, i) => out.push(`${i + 1}. ${t.en}`));
  out.push("", "---", "", `## Annotated Answer Key`, "", `### Reading Comprehension`);
  u.reading.questions.forEach((q, i) => out.push(`${i + 1}. ${q.a}`));
  out.push("", `### ${u.drills.fillBlanks.title}`);
  u.drills.fillBlanks.items.forEach((it, i) => out.push(`${i + 1}. **${it.displayAnswer}** — ${it.explanation}`));
  out.push("", `### ${u.drills.grammarMc.title}`);
  u.drills.grammarMc.items.forEach((q, i) => out.push(`${i + 1}. **${String.fromCharCode(65 + q.answer)}) ${q.options[q.answer]}** — ${q.explanation}`));
  out.push("", `### ${u.drills.registerRadar.title}`);
  u.drills.registerRadar.items.forEach((q, i) => out.push(`${i + 1}. **${String.fromCharCode(65 + q.answer)}** — ${q.explanation}`));
  out.push("", `### ${u.drills.translations.title} (Model Answers)`);
  u.drills.translations.items.forEach((t, i) => out.push(`${i + 1}. **${t.model}** *(${t.note})*`));
  out.push("");
  return out.join("\n");
}

function renderAppendices(data) {
  const gr = data.appendices.grammarReference;
  const aLines = [`# ${gr.titleEn}`, `### *${gr.titleRu}*`, "", gr.intro, ""];
  for (const sec of gr.sections) aLines.push(`## ${sec.title}`, "", renderTable(sec.headers, sec.rows), "");
  fs.writeFileSync(path.join(BOOK_DIR, "appendix-a-grammar-reference.md"), aLines.join("\n"), "utf8");

  const allVocab = [], allSlang = [];
  for (const u of data.units) {
    for (const g of u.vocabGroups) for (const it of g.items) allVocab.push({ ru: it.ru, en: it.en, extra: it.extra, unit: `Unit ${u.num}` });
    for (const s of u.slang) allSlang.push({ expr: s.expr, register: s.register, meaning: s.meaning, unit: `Unit ${u.num}` });
  }
  const sortRu = (a, b) => a.replace(/\u0301/g, "").localeCompare(b.replace(/\u0301/g, ""), "ru");
  allVocab.sort((a, b) => sortRu(a.ru, b.ru));
  allSlang.sort((a, b) => sortRu(a.expr, b.expr));
  const bLines = [
    `# Appendix B: Complete Russian–English Glossary & Slang Index`,
    `### *По́лный слова́рь и жива́я речь (Units 1–${data.units.length})*`, "",
    `## Part 1: Core Vocabulary A–Я (${allVocab.length} entries)`, "",
    renderTable(["Russian", "English", "Usage / Case", "Unit"], allVocab.map((v) => [`**${v.ru}**`, v.en, v.extra, v.unit])), "",
    `## Part 2: Жива́я речь — Complete Slang & Spoken Index (${allSlang.length} entries)`, "",
    renderTable(["Expression", "Register", "Meaning", "Unit"], allSlang.map((s) => [`**${s.expr}**`, `\`${s.register}\``, s.meaning, s.unit])), ""
  ];
  fs.writeFileSync(path.join(BOOK_DIR, "appendix-b-glossary.md"), bLines.join("\n"), "utf8");

  const m = data.appendices.mockExam;
  const cLines = [`# ${m.titleEn}`, `### *${m.titleRu}*`, "", m.intro, "", `## ${m.grammarSection.title}`, `*${m.grammarSection.subtitle}*`, ""];
  m.grammarSection.questions.forEach((q, i) => { cLines.push(`${i + 1}. ${q.prompt}`); q.options.forEach((o, oi) => cLines.push(`   - ${String.fromCharCode(65 + oi)}) ${o}`)); });
  cLines.push("", `## ${m.readingSection.title}`, "", `### ${m.readingSection.passage.title}`, "", `> ${m.readingSection.passage.text}`, "");
  m.readingSection.questions.forEach((q, i) => { cLines.push(`${i + 1}. ${q.prompt}`); q.options.forEach((o, oi) => cLines.push(`   - ${String.fromCharCode(65 + oi)}) ${o}`)); });
  cLines.push("", `## ${m.writingSection.title}`, "", m.writingSection.prompt, "", `<details><summary><strong>B1 Model Essay</strong></summary>`, "", `> ${m.writingSection.model}`, "", `</details>`, "");
  cLines.push(`## ${m.speakingSection.title}`, "", `> ${m.speakingSection.prompt}`, "");
  m.speakingSection.rubric.forEach((r) => cLines.push(`- [ ] ${r}`));
  cLines.push("", "---", "", `## Annotated Answer Key`, "", `### Part 1: Grammar & Vocabulary`);
  m.grammarSection.questions.forEach((q, i) => cLines.push(`${i + 1}. **${String.fromCharCode(65 + q.answer)}) ${q.options[q.answer]}** — ${q.explanation}`));
  cLines.push("", `### Part 2: Reading Comprehension`);
  m.readingSection.questions.forEach((q, i) => cLines.push(`${i + 1}. **${String.fromCharCode(65 + q.answer)}) ${q.options[q.answer]}** — ${q.explanation}`));
  fs.writeFileSync(path.join(BOOK_DIR, "appendix-c-trki1-mock-exam.md"), cLines.join("\n"), "utf8");
}

function main() {
  const data = loadTextbookData();
  data.units.sort((a, b) => a.num - b.num);
  for (const u of data.units) {
    const fname = `unit-${String(u.num).padStart(2, "0")}-${u.slug}.md`;
    fs.writeFileSync(path.join(BOOK_DIR, fname), renderUnitMarkdown(u), "utf8");
    console.log(`Exported ${fname}`);
  }
  if (data.appendices) {
    renderAppendices(data);
    console.log("Exported Appendices A, B, C");
  }
}

main();
