// Checks every finished episode file against the curriculum rules.
// Run:  node piano-piano/tools/validate.mjs            (full report)
//       node piano-piano/tools/validate.mjs --due 7    (words episode 7 should bring back)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "episodes");
const TARGET = [12,16,19,22,24,26,29,31,33,35,38,40,42,44,46,48,50,52,54,56,59,61,64,66,68,70,72,75,78,80];
const LENGTH = (n) => (n <= 10 ? 500 : n <= 20 ? 400 : 300);
const LAST = 30, MIN_NEW = 8, MAX_NEW = 12, MIN_REPEAT = 4, WINDOW = 6, MIN_RETURN = 3, MAX_EXTRA = 0.05;

const eps = fs.readdirSync(DIR).filter((f) => /^\d\d\.json$/.test(f)).sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")));
const errors = [], notes = [];
const intro = new Map(), counts = new Map(); // episode -> Map(lemma -> uses)
const wc = (s) => s.split(/\s+/).filter((w) => /[A-Za-zÀ-ÿ0-9]/.test(w)).length;
const rows = [];

for (const ep of eps) {
  const n = ep.episode, E = (m) => errors.push(`Episode ${n}: ${m}`);
  if (ep.newWords.length < MIN_NEW || ep.newWords.length > MAX_NEW) E(`${ep.newWords.length} new words (should be ${MIN_NEW} to ${MAX_NEW})`);
  for (const w of ep.newWords) {
    if (!w.meaning) E(`new word "${w.lemma}" has no meaning`);
    if (intro.has(w.lemma)) E(`"${w.lemma}" was already introduced in episode ${intro.get(w.lemma)}`);
    else intro.set(w.lemma, n);
  }
  const uses = new Map(), flagged = new Map(), ids = new Set();
  let it = 0, en = 0, extra = 0;
  for (const p of ep.paragraphs) {
    if (!p.translation) E(`${p.id} has no translation`);
    for (const s of p.sentences) {
      ids.add(s.id);
      if (!s.translation) E(`${s.id} has no translation`);
      if ((s.translation.match(/\*/g) || []).length % 2) E(`${s.id} has a stray asterisk`);
      if (/[\[\]<>{}§%]/.test(JSON.stringify(s.tokens.map((t) => [t.text, t.pre, t.post])).slice(1, -1).replace(/[\[\]]/g, "")) || /[\[\]<>{}§%]/.test(s.translation)) E(`${s.id} has leftover markup`);
      for (const t of s.tokens) {
        if (t.lang === "en") { en += wc(t.text); continue; }
        if (t.lang === "name") continue;
        it++;
        if (!t.meaning) E(`${s.id}: "${t.text}" has no meaning`);
        if (!t.lemma) { E(`${s.id}: "${t.text}" has no base form`); continue; }
        uses.set(t.lemma, (uses.get(t.lemma) || 0) + 1);
        if (t.new) flagged.set(t.lemma, (flagged.get(t.lemma) || 0) + 1);
        if (!intro.has(t.lemma)) {
          extra++;
          if (!t.extra) E(`${s.id}: "${t.text}" (${t.lemma}) is used before it is introduced`);
        } else if (t.extra) E(`${s.id}: "${t.text}" is marked extra but has been introduced`);
      }
    }
  }
  counts.set(n, uses);
  for (const w of ep.newWords) {
    const c = uses.get(w.lemma) || 0;
    if (c < MIN_REPEAT) E(`new word "${w.lemma}" appears ${c} time(s), needs ${MIN_REPEAT}`);
    if (c && flagged.get(w.lemma) !== 1) E(`new word "${w.lemma}" should be highlighted exactly once`);
  }
  if (extra / it > MAX_EXTRA) E(`${(100 * extra / it).toFixed(1)}% of the Italian is not on any word list (limit 5%)`);
  if (ep.grammar.examples.length !== 2) E("grammar card needs two examples");
  for (const x of ep.grammar.examples) if (!ids.has(x.sentence)) E(`grammar example ${x.sentence} does not exist`);
  if (ep.questions.length !== 3) E(`${ep.questions.length} questions (should be 3)`);
  for (const q of ep.questions) {
    if (q.options.length !== 3 || !(q.answer >= 0 && q.answer < 3)) E(`question is malformed: ${q.prompt}`);
    if (q.lang === "it" && (!q.promptEn || q.optionsEn?.length !== 3)) E(`Italian question has no English version: ${q.prompt}`);
  }
  for (const k of ["hook", "teaser"]) if (!ep[k]) E(`no ${k}`);
  const share = 100 * it / (it + en), total = it + en;
  if (Math.abs(share - TARGET[n - 1]) > 6) notes.push(`Episode ${n}: Italian share ${share.toFixed(0)}% is more than 6 points from the planned ${TARGET[n - 1]}%`);
  if (Math.abs(total - LENGTH(n)) / LENGTH(n) > 0.3) notes.push(`Episode ${n}: ${total} words is more than 30% from the planned ${LENGTH(n)}`);
  rows.push({ n, total, share, target: TARGET[n - 1], nw: ep.newWords.length, min: Math.min(...ep.newWords.map((w) => uses.get(w.lemma) || 0)), known: 100 * (1 - extra / it) });
}

// words must come back in at least 3 of the next 6 episodes (or in every one left, near the end)
const have = eps.length;
for (const [l, n] of intro) {
  const end = Math.min(n + WINDOW, LAST), need = Math.min(MIN_RETURN, end - n);
  let back = 0;
  for (let k = n + 1; k <= Math.min(end, have); k++) if (counts.get(k)?.has(l)) back++;
  const left = Math.max(0, end - have);
  if (back + left < need) errors.push(`"${l}" (episode ${n}) comes back in only ${back} of the next ${end - n} episodes, needs ${need}`);
}

const di = process.argv.indexOf("--due");
if (di > 0) {
  const n = Number(process.argv[di + 1]);
  const list = [];
  for (const [l, s] of intro) if (s < n && n <= s + WINDOW) {
    let back = 0;
    for (let k = s + 1; k < n; k++) if (counts.get(k)?.has(l)) back++;
    const need = Math.min(MIN_RETURN, Math.min(s + WINDOW, LAST) - s) - back, left = Math.min(s + WINDOW, LAST) - n + 1;
    if (need > 0) list.push({ l, need, left });
  }
  const show = (a) => a.map((x) => `${x.l}(${x.need}/${x.left})`).join(" ") || "none";
  console.log(`Must appear in episode ${n}: ${show(list.filter((x) => x.need >= x.left))}`);
  console.log(`Good to use: ${show(list.filter((x) => x.need < x.left))}`);
  process.exit();
}

console.log("Ep  Words  Italian  Plan  New  Fewest repeats  Known words   Curve");
for (const r of rows) console.log(
  `${String(r.n).padStart(2)}  ${String(r.total).padStart(5)}  ${(r.share.toFixed(0) + "%").padStart(7)}  ${(r.target + "%").padStart(4)}  ${String(r.nw).padStart(3)}  ${String(r.min).padStart(14)}  ${(r.known.toFixed(1) + "%").padStart(11)}   ${"█".repeat(Math.round(r.share / 2.5))}`);
console.log(`\n${eps.length} episodes, ${intro.size} words.`);
if (notes.length) console.log("\nWorth a look:\n  " + notes.join("\n  "));
if (errors.length) { console.log(`\n${errors.length} problem(s) to fix:\n  ` + errors.join("\n  ")); process.exit(1); }
console.log("\nAll checks passed.");
