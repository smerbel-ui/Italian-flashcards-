// Turns the story text in source/ into the JSON files the app reads.
// Run:  node piano-piano/tools/build.mjs
//
// How the source text is written:
//   [Italian words]<English translation>   an Italian stretch inside English
//   word{meaning}  word{lemma:meaning}     a different meaning just for this sentence
//   per_favore                             two words treated as one
//   §  in a sentence                       use it as a grammar example
//   %%reason%%  in a sentence              ask a native speaker to check it
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "source");
const OUT = path.join(ROOT, "episodes");
const problems = [];
const pad = (n) => String(n).padStart(2, "0");

// ---------- lexicon ----------
const lemmas = new Map(); // lemma -> {pos, meaning}
const forms = new Map(); // form -> {lemma, meaning}
const names = [];
const phrases = [];
for (const raw of fs.readFileSync(path.join(SRC, "lexicon.txt"), "utf8").split("\n")) {
  const line = raw.trim();
  if (!line || line.startsWith("#")) continue;
  if (line.startsWith("names:")) { names.push(...line.slice(6).split(",").map((s) => s.trim())); continue; }
  if (line.startsWith("~")) { const [it, en] = line.slice(1).split("="); phrases.push({ it: it.trim(), en: en.trim() }); continue; }
  const m = line.match(/^([^|]+)\|([^|]+)\|([^:]+):?(.*)$/);
  if (!m) { problems.push("lexicon: cannot read line: " + line); continue; }
  const [, lemma, pos, meaning, rest] = m;
  if (lemmas.has(lemma)) problems.push("lexicon: listed twice: " + lemma);
  lemmas.set(lemma, { pos, meaning: meaning.trim() });
  for (const f of rest.split(";").map((s) => s.trim()).filter(Boolean)) {
    const [form, mean] = f.split("=").map((s) => s.trim());
    if (!mean) { problems.push(`lexicon: no meaning for ${form} (${lemma})`); continue; }
    if (forms.has(form)) problems.push(`lexicon: form "${form}" is under ${forms.get(form).lemma} and ${lemma}`);
    forms.set(form, { lemma, meaning: mean });
  }
  if (!forms.has(lemma)) forms.set(lemma, { lemma, meaning: meaning.trim().split(",")[0] });
}
names.sort((a, b) => b.length - a.length);
phrases.sort((a, b) => b.it.length - a.it.length);
const nameRe = new RegExp("^(?:" + names.join("|") + ")(?:'s)?(?![A-Za-zÀ-ÿ])");

// ---------- helpers ----------
const curl = (s) => s
  .replace(/(^|[\s([\u2014])"/g, "$1\u201c").replace(/"/g, "\u201d")
  .replace(/(^|[\s(\u201c])'(?=[A-Za-zÀ-ÿ])/g, "$1\u2018").replace(/'/g, "\u2019")
  .replace(/\.\.\./g, "\u2026");
const isUpper = (c) => /[A-ZÀÈÉÌÒÙ]/.test(c);

// [A. B]<X. Y> is two sentences: treat it as [A]<X>. [B]<Y>
function splitBrackets(line) {
  return line.replace(/\[([^\]]+)\]<([^>]*)>/g, (all, it, en) => {
    const cut = (x) => x.split(/(?<=[.!?]) (?=[A-ZÀÈÉÌÒÙ])/);
    const a = cut(it), b = cut(en);
    if (a.length < 2 || a.length !== b.length) return all;
    return a.map((x, i) => {
      const end = i < a.length - 1 ? x.match(/[.!?]+$/)[0] : "";
      return `[${end ? x.slice(0, -end.length) : x}]<${end ? b[i].replace(/[.!?]+$/, "") : b[i]}>${end}`;
    }).join(" ");
  });
}

// Split a line into sentences, keeping [..]<..> stretches whole.
function splitSentences(line) {
  const out = [];
  let cur = "", i = 0, lastEnd = false;
  while (i < line.length) {
    const c = line[i];
    if (c === "[") {
      const j = line.indexOf("]", i);
      let end = j + 1;
      const inner = line.slice(i + 1, j);
      if (line[end] === "<") end = line.indexOf(">", end) + 1;
      cur += line.slice(i, end);
      lastEnd = /[.!?]["']?$/.test(inner);
      i = end;
      continue;
    }
    cur += c;
    if (/[.!?]/.test(c)) lastEnd = true;
    else if (c === '"' || c === ")") { /* keep */ }
    else if (c === " " && lastEnd) {
      const rest = line.slice(i + 1).replace(/^["([]+/, "");
      if (isUpper(rest[0] || "") || /^[§%]/.test(rest)) { out.push(cur); cur = ""; }
      lastEnd = false;
    } else lastEnd = false;
    i++;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

const WORD_IT = /^(?:[A-Za-zÀ-ÿ_]+'?|\d+)/;
const WORD_EN = /^[A-Za-zÀ-ÿ0-9]+(?:['\u2019-][A-Za-zÀ-ÿ0-9]+)*/;

function parseSentence(src, where) {
  let s = src, check, example = false;
  for (;;) {
    if (s.includes("§")) { example = true; s = s.replace("§", ""); continue; }
    const m = s.match(/%%(.*?)%%/);
    if (m) { check = m[1]; s = s.replace(m[0], ""); continue; }
    break;
  }
  const atoms = []; // {w,lang,...} or {sep}
  const sep = (t) => { const l = atoms.at(-1); if (l && "sep" in l) l.sep += t; else atoms.push({ sep: t }); };
  let translation = "";
  const scan = (text, italian) => {
    const got = [];
    while (text) {
      const nm = text.match(nameRe);
      if (nm) { const a = { w: nm[0], lang: "name" }; atoms.push(a); got.push(a); text = text.slice(nm[0].length); continue; }
      const m = text.match(italian ? WORD_IT : WORD_EN);
      if (!m) { sep(text[0]); if (italian && /[.!?]/.test(text[0]) && / /.test(text[1] || "") && !/\.\.$/.test(atoms.at(-1).sep.slice(0, -1) + ".") && isUpper(text.trim().slice(1).trim()[0] || "")) problems.push(`${where}: two sentences in one bracket: ${src}`); text = text.slice(1); continue; }
      text = text.slice(m[0].length);
      if (!italian) { atoms.push({ w: m[0], lang: "en" }); continue; }
      const a = { w: m[0].replace(/_/g, " "), lang: "it" };
      const key = a.w.toLowerCase();
      const o = text.match(/^\{(?:([^:}]+):)?([^}]+)\}/);
      if (o) {
        text = text.slice(o[0].length);
        a.lemma = o[1] || forms.get(key)?.lemma; a.meaning = o[2];
        if (!a.lemma) problems.push(`${where}: unknown word "${a.w}"`);
      } else {
        const f = forms.get(key);
        if (!f) problems.push(`${where}: unknown word "${a.w}"`);
        else { a.lemma = f.lemma; a.meaning = f.meaning; }
      }
      if (a.lemma && !lemmas.has(a.lemma)) problems.push(`${where}: "${a.lemma}" is not in the lexicon`);
      atoms.push(a); got.push(a);
    }
    return got;
  };
  while (s) {
    const b = s.indexOf("[");
    if (b === -1) { scan(s, false); translation += s; break; }
    scan(s.slice(0, b), false); translation += s.slice(0, b);
    const e = s.indexOf("]", b);
    const inner = s.slice(b + 1, e);
    s = s.slice(e + 1);
    const got = scan(inner, true);
    const t = s.match(/^<([^>]*)>/);
    if (t) { s = s.slice(t[0].length); translation += t[1]; }
    else if (got.length === 1 && got[0].meaning) {
      let g = got[0].meaning; if (isUpper(got[0].w[0])) g = g[0].toUpperCase() + g.slice(1);
      translation += g + (inner.match(/[.!?,]+$/)?.[0] || "");
    } else problems.push(`${where}: needs a translation: [${inner}]`);
  }
  // atoms -> tokens
  const tokens = [];
  let pre = "";
  for (let k = 0; k < atoms.length; k++) {
    const a = atoms[k];
    if ("sep" in a) {
      const prev = tokens.at(-1);
      if (!prev) { pre += a.sep; continue; }
      const m = a.sep.match(/^(.*\s)(\S*)$/s);
      if (m && k < atoms.length - 1) { prev.post += m[1]; pre = m[2]; } else if (k < atoms.length - 1 && /["(]$/.test(a.sep) && a.sep.length === 1 && prev.lang !== "en") prev.post += a.sep; else prev.post += a.sep;
      continue;
    }
    const prev = tokens.at(-1);
    if (a.lang === "en" && prev?.lang === "en") { prev.text += prev.post + pre + a.w; prev.post = ""; pre = ""; continue; }
    const t = { text: a.w, lang: a.lang, pre, post: "" };
    if (a.lang === "it") { t.lemma = a.lemma; t.meaning = a.meaning; }
    tokens.push(t); pre = "";
  }
  // phrases
  for (let k = 0; k < tokens.length; k++) for (const p of phrases) {
    const parts = p.it.split(" ");
    let ok = true;
    for (let j = 0; j < parts.length && ok; j++) {
      const t = tokens[k + j];
      ok = t && t.lang === "it" && t.text.toLowerCase() === parts[j];
    }
    if (ok) for (let j = 0; j < parts.length; j++) tokens[k + j].phrase ??= `${p.it.replace(/' /g, "'")}: ${p.en}`;
  }
  return { tokens, translation: curl(translation.trim()), check, example };
}

function finishTokens(sentence) {
  const full = sentence.tokens.map((t) => t.pre + "\u0001" + t.text + "\u0002" + t.post);
  // curl quotes with the whole sentence as context
  let joined = full.join("\u0003");
  joined = joined.replace(/"/g, (q, i) => {
    const before = joined.slice(0, i).replace(/[\u0001\u0002\u0003]/g, "").slice(-1);
    return before === "" || /[\s(\u2018]/.test(before) ? "\u201c" : "\u201d";
  }).replace(/'/g, (q, i) => {
    const before = joined.slice(0, i).replace(/[\u0001\u0002\u0003]/g, "").slice(-1);
    return before === "" || /[\s(\u201c]/.test(before) ? "\u2018" : "\u2019";
  }).replace(/\.\.\./g, "\u2026");
  joined.split("\u0003").forEach((x, i) => {
    const [a, rest] = x.split("\u0001"); const [b, c] = rest.split("\u0002");
    Object.assign(sentence.tokens[i], { pre: a, text: b, post: c });
  });
}

// ---------- episodes ----------
const files = fs.readdirSync(SRC).filter((f) => /^ep\d\d\.txt$/.test(f)).sort();
const introduced = new Map();
const episodes = [];
for (const f of files) {
  const n = Number(f.slice(2, 4));
  const text = fs.readFileSync(path.join(SRC, f), "utf8");
  const [head, body, tail] = text.split(/^---$/m).map((s) => s.trim());
  const h = {};
  for (const l of head.split("\n")) { const i = l.indexOf(":"); h[l.slice(0, i)] = l.slice(i + 1).trim(); }
  const newList = h.new.split(";").map((s) => s.trim()).filter(Boolean);
  for (const l of newList) {
    if (!lemmas.has(l)) problems.push(`${f}: new word "${l}" is not in the lexicon`);
    if (introduced.has(l)) problems.push(`${f}: "${l}" was already new in episode ${introduced.get(l)}`);
    introduced.set(l, n);
  }
  const seen = new Set();
  const examples = [];
  const paragraphs = body.split(/\n\s*\n/).map((block, pi) => {
    const sentences = [];
    block.split("\n").forEach((line, li) => {
      // Catch a forgotten bracket here, before it confuses everything after it.
      if (line.replace(/\[[^\[\]<>]+\](?:<[^\[\]<>]+>)?/g, "").match(/[\[\]<>]/)) {
        problems.push(`${f}: a bracket is missing in: ${line}`); return;
      }
      splitSentences(splitBrackets(line.trim())).forEach((src, si) => {
        const id = `p${pi + 1}s${sentences.length + 1}`;
        const s = parseSentence(src.trim(), `${f} ${id}`);
        finishTokens(s);
        for (const t of s.tokens) if (t.lang === "it") {
          t.new = newList.includes(t.lemma) && !seen.has(t.lemma);
          seen.add(t.lemma);
          if (!introduced.has(t.lemma)) t.extra = true;
        }
        const o = { id };
        if (li > 0 && si === 0) o.newLine = true;
        o.translation = s.translation;
        if (s.check) o.check = s.check;
        o.tokens = s.tokens.map(({ text, lang, lemma, meaning, new: nw, extra, phrase, pre, post }) => {
          const t = { text, lang };
          if (lang === "it") Object.assign(t, { lemma, meaning, new: nw });
          if (extra) t.extra = true;
          if (phrase) t.phrase = curl(phrase);
          if (pre) t.pre = pre;
          if (post) t.post = post;
          return t;
        });
        // the space between sentences is added by the app
        const lt = o.tokens.at(-1); if (lt.post) { lt.post = lt.post.trimEnd(); if (!lt.post) delete lt.post; }
        if (s.example) examples.push({ sentence: id, translation: s.translation });
        sentences.push(o);
      });
    });
    const translation = sentences.map((s, i) => (i ? (s.newLine ? "\n" : " ") : "") + s.translation).join("");
    return { id: `p${pi + 1}`, translation, sentences };
  });
  if (examples.length !== 2) problems.push(`${f}: needs exactly 2 grammar examples (§), has ${examples.length}`);
  const questions = tail.split("\n").filter((l) => l.startsWith("Q")).map((l) => {
    const it = l.startsWith("QI:");
    const [main, en] = l.slice(l.indexOf(":") + 1).split("||").map((s) => s.trim());
    const split = (x) => x.split("|").map((s) => curl(s.trim()));
    const [prompt, ...opts] = split(main);
    const answer = opts.findIndex((o) => o.startsWith("*"));
    const q = { lang: it ? "it" : "en", prompt, options: opts.map((o) => o.replace(/^\*/, "")), answer };
    if (it) { const [p, ...o] = split(en || ""); q.promptEn = p; q.optionsEn = o; }
    return q;
  });
  episodes.push({
    schemaVersion: 1, episode: n, title: { it: h.it, en: h.en },
    newWords: newList.map((l) => ({ lemma: l, pos: lemmas.get(l)?.pos, meaning: lemmas.get(l)?.meaning })),
    paragraphs,
    grammar: { title: curl(h.grammar), body: curl(h.body), examples },
    questions, hook: curl(h.hook), teaser: curl(h.teaser),
  });
}

if (problems.length) {
  console.error(`Not built. ${problems.length} problem(s):`);
  for (const p of [...new Set(problems)]) console.error("  " + p);
  process.exit(1);
}

// ---------- write ----------
fs.mkdirSync(OUT, { recursive: true });
for (const ep of episodes) {
  const held = [];
  const j = JSON.stringify(ep, (k, v) => {
    if (k === "tokens") { held.push("[\n" + v.map((t) => "        " + JSON.stringify(t)).join(",\n") + "\n       ]"); return `@@${held.length - 1}@@`; }
    return v;
  }, 1).replace(/"@@(\d+)@@"/g, (_, i) => held[i]);
  fs.writeFileSync(path.join(OUT, pad(ep.episode) + ".json"), j + "\n");
}
// index.json: what the home screen and the word list need without opening every episode
const words = {};
for (const [l, n] of introduced) words[l] = { ep: n, pos: lemmas.get(l).pos, meaning: lemmas.get(l).meaning, refs: [] };
for (const ep of episodes) {
  const best = {};
  for (const p of ep.paragraphs) for (const s of p.sentences) {
    const count = s.tokens.reduce((a, t) => a + (t.lang === "en" ? t.text.split(/\s+/).length : 1), 0);
    const it = s.tokens.filter((t) => t.lang === "it").length;
    const text = s.translation;
    const score = Math.abs(count - 7) - Math.min(it, 5) * 1.2 + (/\u2026/.test(text) ? 6 : 0) + (it === count ? 0 : 0.5) + (count < 3 ? 6 : 0);
    for (const l of new Set(s.tokens.filter((t) => t.lang === "it").map((t) => t.lemma)))
      if (words[l] && (!best[l] || score < best[l].score)) best[l] = { score, ref: `${ep.episode}:${s.id}` };
  }
  for (const l in best) words[l].refs.push(best[l].ref);
}
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify({
  episodes: episodes.map((e) => ({ n: e.episode, it: e.title.it, en: e.title.en, hook: e.hook, teaser: e.teaser, words: e.newWords.map((w) => w.lemma) })),
  words,
}, null, 1) + "\n");

// Stamp the offline cache so phones notice when anything changed.
const swPath = path.join(ROOT, "sw.js");
if (fs.existsSync(swPath)) {
  const hash = crypto.createHash("sha256");
  const list = ["index.html", "app.js", "styles.css", "manifest.webmanifest",
    ...fs.readdirSync(path.join(ROOT, "fonts")).filter((f) => f.endsWith(".woff2")).map((f) => "fonts/" + f),
    ...fs.readdirSync(path.join(ROOT, "icons")).filter((f) => f.endsWith(".png")).map((f) => "icons/" + f),
    "episodes/index.json", ...episodes.map((e) => `episodes/${pad(e.episode)}.json`)];
  for (const f of list) hash.update(f).update(fs.readFileSync(path.join(ROOT, f)));
  const sw = fs.readFileSync(swPath, "utf8")
    .replace(/const VERSION = ".*?";/, `const VERSION = "${hash.digest("hex").slice(0, 10)}";`)
    .replace(/const FILES = \[[\s\S]*?\];/, `const FILES = ${JSON.stringify(["./", ...list], null, 2)};`);
  fs.writeFileSync(swPath, sw);
}
console.log(`Built ${episodes.length} episode(s).`);
