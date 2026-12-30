"use strict";
/* Piano Piano. No accounts, no server: everything she does stays in this browser. */

const KEY = "piano-piano:v1";
const EPISODES = 30;
const WAIT = [1, 3, 7, 14, 30]; // days until a word comes back, by how often she knew it
const STEPS = ["warmup", "read", "notice", "check", "finish"];
const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pad = (n) => String(n).padStart(2, "0");

/* ---------- saved progress ---------- */
const blank = () => ({
  version: 1, done: {}, words: {}, days: [], current: null, installNoteHidden: false,
  settings: { support: "normal", size: "m", theme: "light", rate: "normal", sayOnTap: true, voice: "" },
});
let S = load();
function load() {
  try { return tidy(JSON.parse(localStorage.getItem(KEY))) || blank(); } catch { return blank(); }
}
// Accept only the parts we understand, so that a damaged backup can’t break the app.
function tidy(d) {
  if (!d || typeof d !== "object" || d.version !== 1) return null;
  const b = blank(), pick = (v, list, def) => (list.includes(v) ? v : def), num = (v) => (Number.isFinite(v) ? v : 0);
  const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(v);
  for (const k in d.done || {}) if (+k >= 1 && +k <= EPISODES && isDay(d.done[k])) b.done[+k] = d.done[k];
  for (const k in d.words || {}) {
    const w = d.words[k]; if (!w || typeof w !== "object") continue;
    b.words[k] = { box: Math.max(0, Math.min(WAIT.length, num(w.box))), due: isDay(w.due) ? w.due : today(), taps: num(w.taps), seen: num(w.seen), missed: !!w.missed, known: !!w.known, last: isDay(w.last) ? w.last : "" };
  }
  b.days = [...new Set((Array.isArray(d.days) ? d.days : []).filter(isDay))].sort();
  if (d.current && +d.current.ep >= 1 && +d.current.ep <= EPISODES)
    b.current = { ep: +d.current.ep, step: pick(d.current.step, STEPS, "read"), at: /^p\d+$/.test(d.current.at) ? d.current.at : "" };
  const s = d.settings || {};
  b.settings = {
    support: pick(s.support, ["more", "normal", "less"], "normal"), size: pick(s.size, ["s", "m", "l", "xl"], "m"),
    theme: pick(s.theme, ["light", "dark", "auto"], "light"), rate: pick(s.rate, ["slow", "normal"], "normal"),
    sayOnTap: s.sayOnTap !== false, voice: typeof s.voice === "string" ? s.voice : "",
  };
  b.installNoteHidden = !!d.installNoteHidden;
  return b;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch { toast("Your phone wouldn’t save that. Check that it has free space and that you’re not in private browsing."); }
}

/* ---------- dates and streak ---------- */
function dayString(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function today() { return dayString(new Date()); }
function plus(day, n) { const [y, m, d] = day.split("-").map(Number); return dayString(new Date(y, m - 1, d + n, 12)); }
function between(a, b) { return Math.round((Date.parse(b + "T12:00Z") - Date.parse(a + "T12:00Z")) / 864e5); }
// Days read in a row. One missed day is forgiven.
function streak() {
  let n = 0, from = today();
  for (const d of [...S.days].reverse()) {
    const gap = between(d, from);
    if (gap < 0) continue;
    if (gap > 2) break;
    n++; from = d;
  }
  return n;
}

/* ---------- episode files ---------- */
let INDEX;
const cache = new Map();
async function getJSON(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(path + " " + r.status);
  return r.json();
}
function episode(n) {
  if (!cache.has(n)) {
    const p = getJSON(`episodes/${pad(n)}.json`);
    p.catch(() => cache.delete(n));
    cache.set(n, p);
  }
  return cache.get(n);
}
const total = () => INDEX.episodes.length;
const isDone = (n) => !!S.done[n];
const nextEpisode = () => INDEX.episodes.find((e) => !isDone(e.n))?.n;
const learned = () => Object.keys(INDEX.words).filter((l) => isDone(INDEX.words[l].ep));

/* ---------- speech ---------- */
let voices = [];
const synth = window.speechSynthesis;
function loadVoices() { voices = synth ? synth.getVoices() : []; }
if (synth) { loadVoices(); synth.addEventListener?.("voiceschanged", loadVoices); }
// Apple lists joke voices for Italian too. Put them last.
const NOVELTY = /eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley/i;
function italianVoices() {
  const score = (v) => (NOVELTY.test(v.name) ? -5 : 0) + (/premium|enhanced|natural|siri|google/i.test(v.name) ? 2 : 0) + (/^it[-_]IT/i.test(v.lang) ? 1 : 0);
  return voices.filter((v) => /^it([-_]|$)/i.test(v.lang)).sort((a, b) => score(b) - score(a));
}
// "yes", "no", or "maybe" (some Android phones never list their voices but still speak)
function canSpeak() {
  if (!synth) return "no";
  if (italianVoices().length) return "yes";
  return voices.length ? "no" : "maybe";
}
const VOICE_HELP = "Your phone has no Italian voice yet. Settings in this app shows how to add one. You can keep reading without it.";
let playing = [];
function stopSpeaking() { playing.forEach((e) => e.classList.remove("playing")); playing = []; synth?.cancel(); }
function speak(text, els = [], quiet = false) {
  if (canSpeak() === "no") { if (!quiet) toast(VOICE_HELP); return; }
  const was = els.length && els[0].classList.contains("playing");
  stopSpeaking();
  if (was) return; // a second tap stops it
  const u = new SpeechSynthesisUtterance(text.replace(/[\u2019\u2018]/g, "'"));
  const list = italianVoices();
  const v = list.find((x) => x.voiceURI === S.settings.voice) || list[0];
  if (v) u.voice = v;
  u.lang = v ? v.lang.replace("_", "-") : "it-IT";
  u.rate = S.settings.rate === "slow" ? 0.65 : 0.9;
  playing = els; els.forEach((e) => e.classList.add("playing"));
  const end = () => { if (playing === els) { els.forEach((e) => e.classList.remove("playing")); playing = []; } };
  u.onend = end; u.onerror = end;
  speak.u = u; // keep a reference: some browsers drop the utterance mid-sentence otherwise
  synth.speak(u);
}
// The Italian parts of a sentence. Names count when they sit inside the Italian.
function italianText(s) {
  const runs = []; let run = "", has = false;
  const close = () => { if (has) runs.push(run.trim()); run = ""; has = false; };
  for (const t of s.tokens) {
    if (t.lang === "en") { close(); continue; }
    if (t.lang === "it") has = true;
    run += (t.pre || "") + t.text + (t.post || "");
  }
  close();
  return runs.map((r) => r.replace(/[\u201c\u201d]/g, "").trim().replace(/,$/, "")).join(". ").replace(/([.!?\u2026])\. /g, "$1 ");
}

/* ---------- small pieces ---------- */
const ICON = {
  today: '<path d="M3 16c3 0 3 2 6 2s3-2 6-2 3 2 6 2M4 12h16l-2 3M12 12V3l5 6h-5"/>',
  words: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>',
  story: '<path d="M12 6c-2-1.700-5-2-8-2v14c3 0 6 .3 8 2 2-1.700 5-2 8-2V4c-3 0-6 .3-8 2zM12 6v14"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  say: '<path d="M4 10v4h3l5 4V6L7 10H4zM16 9a4 4 0 0 1 0 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  tick: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  go: '<path d="M9 6l6 6-6 6"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 5200);
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The harbour. The boat gets one more painted plank for every finished episode.
function scene(painted, fresh) {
  // The hull is five long planks that follow the curve of the boat, each in six pieces.
  const L = 34, R = 300, W = R - L;
  const top = (u) => 128 + 16 * Math.sin(Math.PI * Math.min(1, u * 1.05)) - 26 * Math.pow(u, 3.2) - 8 * Math.pow(1 - u, 4);
  const deep = (u) => 196 - 34 * Math.pow(Math.abs(u - 0.46) / 0.54, 3.4) - 6 * u;
  const at = (u, v) => { const lean = 14 * v * Math.pow(1 - u, 2) - 26 * v * v * Math.pow(u, 4); return [(L + u * W + lean).toFixed(1), (top(u) + (deep(u) - top(u)) * v).toFixed(1)]; };
  const strip = (u0, u1, v0, v1) => {
    const pts = [], n = 8;
    for (let i = 0; i <= n; i++) pts.push(at(u0 + (u1 - u0) * i / n, v0));
    for (let i = n; i >= 0; i--) pts.push(at(u0 + (u1 - u0) * i / n, v1));
    return "M" + pts.map((q) => q.join(" ")).join("L") + "Z";
  };
  let planks = "";
  for (let k = 0; k < EPISODES; k++) {
    const row = 4 - Math.floor(k / 6), col = k % 6, shift = [0, 0.07, -0.05, 0.05, -0.03][row];
    const edge = (c) => (c === 0 ? 0 : c === 6 ? 1 : c / 6 + shift), on = k < painted;
    planks += `<path class="plank${on && k + 1 === fresh ? " fresh" : ""}" d="${strip(edge(col), edge(col + 1), row / 5, (row + 1) / 5)}" fill="var(--${on ? "paint" : "wood"}-${(k * 7 + row) % 3 + 1})"/>`;
  }
  let seams = "";
  for (let r = 1; r < 5; r++) seams += "M" + Array.from({ length: 25 }, (_, i) => at(i / 24, r / 5).join(" ")).join("L");
  const rail = "M" + Array.from({ length: 25 }, (_, i) => at(i / 24, 0).join(" ")).join("L");
  const [bx, by] = at(1, 0), [kx, ky] = at(1, 1), sun = 70 - (painted / EPISODES) * 34;
  return `<svg class="scene" viewBox="0 0 330 230" preserveAspectRatio="xMidYMax slice" role="img" aria-label="A wooden boat by the sea with ${painted} of ${EPISODES} planks painted blue">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--sky-1)"/><stop offset="1" stop-color="var(--sky-2)"/></linearGradient></defs>
    <rect x="-400" y="-300" width="1130" height="400" fill="url(#sky)"/>
    <circle cx="232" cy="${sun}" r="18" fill="var(--sun)"/>
    <rect x="-400" y="90" width="1130" height="90" fill="var(--sea)"/>
    <path d="M-400 106h330M-20 114h62M282 108h180M96 100h64M206 104h44M170 120h34" stroke="var(--sea-2)" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M-400 164H730V240H-400Z" fill="var(--quay)"/>
    <path d="M112 186l-13 28M112 186l13 28M222 186l-13 28M222 186l13 28M103 205h18M213 205h18" stroke="var(--trestle)" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M138 138V58" stroke="var(--trestle)" stroke-width="4" stroke-linecap="round"/><path d="M138 62L74 118M138 62L286 114" stroke="var(--trestle)" stroke-width="1"/>
    ${planks}<path d="${seams}" fill="none" stroke="var(--trestle)" stroke-opacity=".55" stroke-width="1"/>
    <path d="M${bx} ${by - 9}L${bx} ${by}Q${+bx - 4} ${(+by + +ky) / 2} ${kx} ${ky}" fill="none" stroke="var(--trestle)" stroke-width="5" stroke-linecap="round"/>
    <path d="${rail}" fill="none" stroke="var(--trestle)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${painted >= 6 ? `<text x="258" y="146" text-anchor="middle" font-family="Literata, serif" font-style="italic" font-weight="600" font-size="12.5" fill="${painted >= 29 ? "#fff" : "var(--ink)"}" transform="rotate(-9 258 146)">Elena</text>` : ""}
  </svg>`;
}

/* ---------- drawing the story ---------- */
let shown = []; // sentences on screen, so that taps can find their word
function tokenHTML(t, si, ti, opt) {
  if (t.lang !== "it") return esc((t.pre || "") + t.text + (t.post || ""));
  const help = opt.plain ? "normal" : S.settings.support;
  const cls = ["it"];
  if (t.new && !opt.plain && help !== "less") cls.push("new");
  if (opt.target === t.lemma) cls.push("target");
  const gloss = t.new && !opt.plain && help === "more" ? ` <span class="gloss">(${esc(t.meaning)})</span>` : "";
  const word = opt.dead ? `<span class="${cls.join(" ")}" lang="it">${esc(t.text)}</span>`
    : `<span class="${cls.join(" ")}" lang="it" role="button" tabindex="0" data-w="${si}.${ti}">${esc(t.text)}</span>`;
  return esc(t.pre || "") + word + gloss + esc(t.post || "");
}
// *word* in the story text means emphasis
const stress = (html) => html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
function sentenceHTML(s, opt = {}) {
  const si = shown.push(s) - 1;
  const has = s.tokens.some((t) => t.lang === "it");
  return `<span class="sent" data-s="${si}">${stress(s.tokens.map((t, i) => tokenHTML(t, si, i, opt)).join(""))}</span>` +
    (has && !opt.dead && canSpeak() !== "no" ? `<button class="say" data-say="${si}" aria-label="Hear the Italian">${icon("say")}</button>` : "");
}
// A sentence shown on its own shouldn't open a quotation that never closes.
const stray = (s) => { const o = (s.match(/\u201c/g) || []).length, c = (s.match(/\u201d/g) || []).length; return o !== c; };
const bare = (x) => x?.replace(/[\u201c\u201d]/g, "");
function alone(s) {
  if (!stray(s.translation)) return s;
  return { ...s, translation: bare(s.translation), tokens: s.tokens.map((t) => ({ ...t, pre: bare(t.pre), post: bare(t.post), text: bare(t.text) })) };
}
function passageHTML(p) {
  const lines = [[]];
  for (const s of p.sentences) { if (s.newLine) lines.push([]); lines.at(-1).push(s); }
  const has = p.sentences.some((s) => s.tokens.some((t) => t.lang === "it"));
  return `<section class="passage" id="${p.id}">${lines.map((l) => `<p class="line">${l.map((s) => sentenceHTML(s)).join(" ")}</p>`).join("")}${
    has && S.settings.support !== "less" ? `<button class="en-toggle" aria-expanded="false" data-en>${icon("go")}In English</button><p class="trans" hidden>${stress(esc(p.translation))}</p>` : ""}</section>`;
}

/* ---------- word sheet ---------- */
let sheetFrom;
function openSheet(html, from) {
  sheetFrom = from; $("#sheet").innerHTML = html; $("#sheet").hidden = false; $("#shade").hidden = false;
  $("#sheet .x").focus({ preventScroll: true });
}
function closeSheet() {
  if ($("#sheet").hidden) return;
  $("#sheet").hidden = true; $("#shade").hidden = true;
  document.querySelectorAll(".it.on").forEach((e) => e.classList.remove("on"));
  if (sheetFrom?.isConnected) sheetFrom.focus({ preventScroll: true });
}
const sayBtn = (text) => (canSpeak() === "no" ? "" : `<button class="icon-btn" data-text="${esc(text)}" aria-label="Hear it">${icon("say")}</button>`);
const closeBtn = `<button class="icon-btn x" data-close aria-label="Close">${icon("x")}</button>`;
let tapped = new Set();
function openWord(el) {
  const [si, ti] = el.dataset.w.split(".").map(Number), t = shown[si].tokens[ti];
  const w = INDEX.words[t.lemma];
  document.querySelectorAll(".it.on").forEach((e) => e.classList.remove("on"));
  el.classList.add("on");
  const base = t.lemma !== t.text.toLowerCase().replace(/\u2019/g, "'") ? `From <i lang="it">${esc(t.lemma)}</i>${w ? `: ${esc(w.meaning)}` : ""}` : "";
  openSheet(`<div class="top"><strong lang="it">${esc(t.text)}</strong>${sayBtn(t.text)}${closeBtn}</div>
    <p class="mean">${esc(t.meaning)}</p>${t.phrase ? `<p class="more">${esc(t.phrase)}</p>` : ""}${base ? `<p class="more">${base}</p>` : ""}`, el);
  if (S.settings.sayOnTap) speak(t.text, [], true);
  // Words she has to look up come back sooner in the warm-up.
  tapped.add(t.lemma);
  const p = S.words[t.lemma];
  if (p) { p.taps++; if (p.taps >= 2 && p.due > plus(today(), 1)) p.due = plus(today(), 1); save(); }
}
function openListWord(l, from) {
  const w = INDEX.words[l], p = S.words[l];
  openSheet(`<div class="top"><strong lang="it">${esc(l)}</strong>${sayBtn(l)}${closeBtn}</div>
    <p class="mean">${esc(w.meaning)}</p><div id="where"></div>
    <button class="btn quiet" data-known="${esc(l)}">${p?.known ? "Practise this one more" : "I know this one"}</button>`, from);
  const refs = w.refs.filter((r) => isDone(+r.split(":")[0]));
  if (refs.length) findSentence(refs[refs.length - 1]).then((s) => {
    const box = $("#where"); if (box && s) box.innerHTML = `<p class="more">${sentenceHTML(s, { plain: true, dead: true, target: l })}</p><p class="more">${stress(esc(s.translation))}</p>`;
  }).catch(() => {});
}
async function findSentence(ref) {
  const [n, id] = ref.split(":"), ep = await episode(+n);
  for (const p of ep.paragraphs) for (const s of p.sentences) if (s.id === id) return alone(s);
}

/* ---------- tabs ---------- */
const TABS = [["today", "Today"], ["words", "My words"], ["story", "Story so far"], ["settings", "Settings"]];
function drawTabs(on) {
  document.body.classList.toggle("reading", !on);
  $("#tabs").hidden = !on;
  $("#tabs").innerHTML = `<div>${TABS.map(([k, l]) => `<a href="#/${k}"${k === on ? ' aria-current="page"' : ""}>${icon(k)}${l}</a>`).join("")}</div>`;
}

function drawToday() {
  const n = nextEpisode(), count = learned().length, days = streak(), painted = Object.keys(S.done).length;
  let body;
  if (n) {
    const e = INDEX.episodes[n - 1], going = S.current?.ep === n && S.current.step !== "warmup";
    body = `<h1 lang="it">${esc(e.it)}</h1><p class="soft">Episode ${n}: ${esc(e.en)}</p>
      <a class="btn" href="#/ep/${n}/${going ? S.current.step : "warmup"}">${going ? "Carry on reading" : n === 1 ? "Begin the story" : `Read episode ${n}`}</a>`;
  } else body = `<h1>You read the whole story</h1><p class="soft">Thirty episodes, from “ciao” to the last page. Every one of them is still here to read again.</p><a class="btn" href="#/story">Read it again</a>`;
  view.innerHTML = `<div class="today">${scene(painted)}${body}
    <ul class="facts">${n ? "<li>About <b>15</b> minutes</li>" : ""}${days ? `<li><b>${days}</b> ${days === 1 ? "day" : "days"} in a row</li>` : ""}<li><b>${count}</b> ${count === 1 ? "word" : "words"} learned</li></ul>${installNote()}</div>`;
}
let installEvent;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; if (location.hash.length < 3 || location.hash === "#/today") route(); });
const isApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function installNote() {
  if (isApp() || S.installNoteHidden || !matchMedia("(pointer: coarse)").matches) return "";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const how = ios ? "In Safari, tap the Share button, then Add to Home Screen. Open it from there and start reading, so that your progress is saved in the right place."
    : installEvent ? "It opens like any other app and works without internet." : "Open your browser’s menu and choose Install app or Add to Home screen.";
  return `<div class="note"><p><b>Put Piano Piano on your home screen first</b></p><p>${how}</p>${installEvent ? '<button class="link" data-install>Add it now</button> &nbsp; ' : ""}<button class="link" data-hide-note>Hide this</button></div>`;
}

function drawWords() {
  const groups = INDEX.episodes.filter((e) => isDone(e.n)).reverse(), all = learned();
  const known = all.filter((l) => S.words[l]?.known).length;
  view.innerHTML = `<header class="page-head"><h1>My words</h1><p class="soft">${all.length ? `${plural(all.length, "word", "words")} so far.${known ? ` You know ${known} of them well.` : ""}` : "The words from each episode appear here when you finish it."}</p></header>` +
    groups.map((e) => `<section class="group"><h2>${e.n}. <span lang="it">${esc(e.it)}</span></h2>${e.words.map((l) => {
      const k = S.words[l]?.known;
      return `<div class="row"><button data-list="${esc(l)}"><span class="w" lang="it">${esc(l)}</span><span class="st${k ? " known" : ""}">${k ? "Known" : "Learning"}</span><span class="m">${esc(INDEX.words[l].meaning)}</span></button>${canSpeak() === "no" ? "" : `<button class="icon-btn" data-text="${esc(l)}" aria-label="Hear ${esc(l)}">${icon("say")}</button>`}</div>`;
    }).join("")}</section>`).join("");
}

function drawStory() {
  const done = INDEX.episodes.filter((e) => isDone(e.n)), n = nextEpisode();
  view.innerHTML = `<header class="page-head"><h1>Story so far</h1><p class="soft">${done.length ? "Read any episode again. It gets easier every time." : "Finished episodes appear here, ready to read again."}</p></header>` +
    done.map((e) => `<div class="row"><a href="#/ep/${e.n}/read"><span class="w">${e.n}. <span lang="it">${esc(e.it)}</span></span><span class="m">${esc(e.hook)}</span></a></div>`).join("") +
    (n ? `<a class="btn" style="margin-top:1.75rem" href="#/ep/${n}/warmup">${n === 1 ? "Begin the story" : `Next: episode ${n}`}</a>` : "");
}

function drawSettings() {
  const s = S.settings, vs = italianVoices();
  const seg = (name, legend, opts, hint) => `<fieldset><legend>${legend}</legend><div class="seg">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"${String(s[name]) === v ? " checked" : ""}>${l}</label>`).join("")}</div>${hint ? `<p class="hint">${hint}</p>` : ""}</fieldset>`;
  const voice = { yes: "", maybe: "If you can’t hear anything, your phone may need an Italian voice (see below).", no: "Your phone has no Italian voice yet." }[canSpeak()];
  view.innerHTML = `<header class="page-head"><h1>Settings</h1></header>
    ${seg("support", "Help in English", [["more", "More"], ["normal", "Normal"], ["less", "Less"]], { more: "Shows the meaning beside each new word.", normal: "Highlights new words. English is one tap away.", less: "No highlights and no translations. You can still tap any word." }[s.support])}
    ${seg("size", "Text size", [["s", "A"], ["m", '<span style="font-size:1.2em">A</span>'], ["l", '<span style="font-size:1.4em">A</span>'], ["xl", '<span style="font-size:1.6em">A</span>']])}
    <p class="story" style="margin-top:.9rem"><span class="it">Il mare è bello</span>, says Tess.</p>
    ${seg("theme", "Light or dark", [["light", "Light"], ["dark", "Dark"], ["auto", "Match phone"]])}
    ${seg("rate", "Reading voice", [["normal", "Natural"], ["slow", "Slow"]], voice)}
    ${vs.length > 1 ? `<fieldset><legend>Voice</legend><select id="voice" aria-label="Italian voice">${vs.map((v, i) => `<option value="${esc(v.voiceURI)}"${v.voiceURI === s.voice || (!s.voice && !i) ? " selected" : ""}>${esc(v.name)}</option>`).join("")}</select></fieldset>` : ""}
    ${canSpeak() === "no" ? "" : '<button class="link" data-text="Ciao! Piano piano, impariamo l\'italiano.">Try the voice</button>'}
    ${seg("sayOnTap", "Say a word when I tap it", [["true", "Yes"], ["false", "No"]])}
    <details${canSpeak() === "yes" ? "" : " open"}><summary class="link">Add an Italian voice</summary>
      <p class="hint"><b>iPhone:</b> open the Settings app, search for “Voices”, choose Italian and download one. Also check that silent mode is off.</p>
      <p class="hint"><b>Android:</b> open the Settings app, search for “Text-to-speech”, open the settings for the speech engine and install Italian voice data. Then close this app and open it again.</p></details>
    <fieldset><legend>Your progress</legend><p class="hint" style="margin:0 0 .9rem">It’s saved on this phone only. Save a backup file now and then, in case the phone is lost or its browser data is cleared.</p>
      <div class="stack"><button class="btn quiet" data-backup>Save a backup</button><button class="btn quiet" data-restore>Restore from a backup</button></div>
      <input type="file" id="file" accept=".json,application/json" hidden></fieldset>`;
}
function applySettings() {
  const r = document.documentElement, s = S.settings;
  const dark = s.theme === "dark" || (s.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  r.dataset.theme = dark ? "dark" : "light"; r.dataset.size = s.size;
  $('meta[name="theme-color"]').content = dark ? "#13202b" : "#faf7f1";
}
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", applySettings);

/* ---------- backup ---------- */
async function backup() {
  const name = `piano-piano-${today()}.json`;
  const text = JSON.stringify({ app: "piano-piano", savedAt: new Date().toISOString(), data: S }, null, 1);
  const file = new File([text], name, { type: "application/json" });
  // The share sheet is the reliable way to save a file from a home-screen app on iPhone.
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast("Backup saved as " + name);
}
async function restore(file) {
  let d;
  try { const j = JSON.parse(await file.text()); d = j.app === "piano-piano" ? tidy(j.data) : null; } catch { d = null; }
  if (!d) return toast("That file isn’t a Piano Piano backup. Nothing was changed.");
  const a = Object.keys(d.done).length, b = Object.keys(S.done).length;
  if (b && !confirm(`Replace what’s on this phone (${plural(b, "episode", "episodes")} read) with the backup (${plural(a, "episode", "episodes")} read)?`)) return;
  S = d; save(); applySettings(); route(); toast(`Restored. You’ve read ${plural(a, "episode", "episodes")}.`);
}

/* ---------- a session ---------- */
function barHTML(step) {
  const at = STEPS.indexOf(step);
  return `<div class="bar"><ol aria-label="Step ${at + 1} of 4">${STEPS.slice(0, 4).map((k, i) => `<li class="${k}${i < at ? " done" : ""}"><i></i></li>`).join("")}</ol><a class="icon-btn" href="#/today" aria-label="Close">${icon("x")}</a></div>`;
}
const setBar = (step, f) => { const i = $(`.bar .${step} i`); if (i) i.style.width = Math.round(Math.min(1, f) * 100) + "%"; };
const go = (n, step) => { location.hash = `#/ep/${n}/${step}`; };
function remember(ep, step, at = "") { if (!isDone(ep)) { S.current = { ep, step, at }; save(); } }

// 5 to 8 words that most need a look: missed ones, ones she keeps tapping, then the most overdue.
function pickWarmup() {
  const t = today(), pool = learned().filter((l) => S.words[l] && S.words[l].last !== t);
  const need = (l) => { const w = S.words[l]; return (w.missed ? 5 : 0) + Math.min(w.taps, 5) * 1.5 + between(w.due, t) / WAIT[Math.min(w.box, 4)] + Math.random() * 0.4; };
  const due = pool.filter((l) => S.words[l].due <= t).sort((a, b) => need(b) - need(a)).slice(0, 8);
  const rest = pool.filter((l) => S.words[l].due > t).sort((a, b) => need(b) - need(a));
  while (due.length < 5 && rest.length) due.push(rest.shift());
  return due.length >= 3 ? due : [];
}
async function drawWarmup(n) {
  const list = pickWarmup();
  if (!list.length) { location.replace(`#/ep/${n}/read`); return; }
  remember(n, "warmup");
  let i = 0;
  const show = async () => {
    if (i >= list.length) return go(n, "read");
    const l = list[i], w = INDEX.words[l], refs = w.refs.filter((r) => isDone(+r.split(":")[0]));
    const s = await findSentence(refs[Math.floor(Math.random() * refs.length)]);
    if (!location.hash.startsWith(`#/ep/${n}/warmup`)) return;
    shown = [];
    view.innerHTML = `${barHTML("warmup")}<div class="step"><h1>Do you remember?</h1><p class="soft">Word ${i + 1} of ${list.length}</p>
      <button class="card" id="flip"><p class="story">${sentenceHTML(s, { plain: true, dead: true, target: l })}</p><p class="soft" id="cue" style="margin-top:1rem">Tap to see what it means</p>
      <div class="reveal" id="answer" hidden><strong><span lang="it">${esc(l)}</span>: ${esc(w.meaning)}</strong><p class="soft" style="margin-top:.4rem">${stress(esc(s.translation))}</p></div></button>
      <div class="pair" id="marks" hidden><button class="btn quiet" data-mark="0">Not yet</button><button class="btn" data-mark="1">Knew it</button></div></div>`;
    setBar("warmup", i / list.length);
    const say = italianText(s);
    $("#flip").onclick = () => {
      if ($("#answer").hidden) { $("#answer").hidden = false; $("#cue").hidden = true; $("#marks").hidden = false; }
      if (S.settings.sayOnTap) speak(say, [], true);
    };
    view.querySelectorAll("[data-mark]").forEach((b) => (b.onclick = () => {
      const p = S.words[l], knew = b.dataset.mark === "1", t = today();
      p.last = t; p.missed = !knew;
      if (knew) { p.due = plus(t, WAIT[Math.min(p.box, 4)]); p.box = Math.min(p.box + 1, WAIT.length); p.taps = 0; if (p.box >= 2) p.known = true; }
      else { p.box = 0; p.due = plus(t, 1); }
      save(); stopSpeaking(); i++; show().catch(failed);
    }));
    scrollTo(0, 0);
  };
  await show();
}

async function drawRead(n) {
  const ep = await episode(n), again = isDone(n);
  shown = []; tapped = new Set();
  const place = !again && S.current?.ep === n && S.current.step === "read" ? S.current.at : "";
  remember(n, "read", place);
  view.innerHTML = `${again ? `<div class="bar"><ol><li class="read"><i></i></li></ol><a class="icon-btn" href="#/story" aria-label="Close">${icon("x")}</a></div>` : barHTML("read")}
    <article class="story"><header><h1 lang="it">${esc(ep.title.it)}</h1><p class="soft">Episode ${n}: ${esc(ep.title.en)}</p></header>${ep.paragraphs.map(passageHTML).join("")}</article>
    ${again ? `<div class="stack">${grammarHTML(ep)}<button class="btn" data-reread="${n}">Finished</button></div>` : `<a class="btn" href="#/ep/${n}/notice">Continue</a>`}`;
  if (place && place !== "p1") $("#" + place)?.scrollIntoView(); else scrollTo(0, 0);
  if (place && place !== "p1") scrollBy(0, -70);
  const parts = [...view.querySelectorAll(".passage")];
  onscroll = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    setBar("read", h > 0 ? scrollY / h : 1);
    clearTimeout(drawRead.t);
    drawRead.t = setTimeout(() => {
      if (again || !parts[0].isConnected) return;
      const p = parts.find((x) => x.getBoundingClientRect().bottom > 90);
      if (p && S.current?.at !== p.id) remember(n, "read", p.id);
    }, 400);
  };
  onscroll();
}

function grammarHTML(ep) {
  const find = (id) => ep.paragraphs.flatMap((p) => p.sentences).find((s) => s.id === id);
  return `<div class="card"><h2>${esc(ep.grammar.title)}</h2><p style="margin-top:.6rem">${esc(ep.grammar.body).replace(/\*(.+?)\*/g, '<i lang="it">$1</i>')}</p><div class="reveal">${ep.grammar.examples.map((x) => `<div class="example"><p class="story">${sentenceHTML(alone(find(x.sentence)), { plain: true })}</p><p>${stress(esc(alone(find(x.sentence)).translation))}</p></div>`).join("")}</div></div>`;
}
async function drawNotice(n) {
  const ep = await episode(n);
  shown = []; remember(n, "notice");
  view.innerHTML = `${barHTML("notice")}<div class="step"><h1>One thing to notice</h1>${grammarHTML(ep)}<a class="btn" href="#/ep/${n}/check">Continue</a></div>`;
  scrollTo(0, 0);
}

async function drawCheck(n) {
  const ep = await episode(n);
  remember(n, "check");
  let answered = 0;
  view.innerHTML = `${barHTML("check")}<div class="step"><h1 style="margin-bottom:1.5rem">What happened?</h1>${ep.questions.map((q, i) => `<section class="q" data-q="${i}"><h2${q.lang === "it" ? ' lang="it"' : ""}>${esc(q.prompt)}${q.promptEn ? `<small class="en" lang="en" hidden>${esc(q.promptEn)}</small>` : ""}</h2>${q.options.map((o, k) => `<button class="opt" data-k="${k}"><span${q.lang === "it" ? ' lang="it"' : ""}>${esc(o)}${q.optionsEn ? `<small class="en" lang="en" hidden>${esc(q.optionsEn[k])}</small>` : ""}</span></button>`).join("")}<p class="after" aria-live="polite">${q.promptEn ? '<button class="link" data-showen style="padding:.3rem 0">Show in English</button>' : ""}</p></section>`).join("")}<button class="btn" id="end" hidden>Finish the episode</button></div>`;
  view.querySelectorAll(".q").forEach((box) => {
    const q = ep.questions[+box.dataset.q], opts = [...box.querySelectorAll(".opt")];
    const en = () => box.querySelectorAll(".en").forEach((e) => (e.hidden = false));
    box.querySelector("[data-showen]")?.addEventListener("click", (e) => { en(); e.target.remove(); });
    opts.forEach((o) => (o.onclick = () => {
      const ok = +o.dataset.k === q.answer;
      opts.forEach((x, k) => { x.disabled = true; x.classList.add(k === q.answer ? "right" : "other"); if (k === q.answer) x.insertAdjacentHTML("beforeend", icon("tick")); });
      en(); box.querySelector(".after").textContent = ok ? "That’s right." : "It was this one.";
      setBar("check", ++answered / ep.questions.length);
      if (answered === ep.questions.length) $("#end").hidden = false;
    }));
  });
  $("#end").onclick = () => { complete(ep); go(n, "finish"); };
  scrollTo(0, 0);
}

function complete(ep) {
  const n = ep.episode, t = today(), first = !isDone(n);
  // Meeting an older word again without needing to tap it counts as knowing it a bit better.
  const here = new Set(ep.paragraphs.flatMap((p) => p.sentences.flatMap((s) => s.tokens.map((x) => x.lemma))));
  for (const l of here) { const w = S.words[l]; if (w && !tapped.has(l) && ++w.seen >= 3) w.known = true; }
  if (first) {
    S.done[n] = t;
    for (const w of ep.newWords) S.words[w.lemma] ??= { box: 0, due: plus(t, 1), taps: 0, seen: 0, missed: false, known: false, last: "" };
    if (S.current?.ep === n) S.current = null;
  }
  tapped = new Set();
  if (!S.days.includes(t)) S.days = [...S.days, t].sort();
  save();
  navigator.storage?.persist?.().catch(() => {});
}
async function drawFinish(n) {
  if (!isDone(n)) { location.replace("#/today"); return; }
  const ep = await episode(n), next = nextEpisode(), days = streak();
  const last = n === EPISODES;
  view.innerHTML = `<div class="finish">${scene(Object.keys(S.done).length, Object.keys(S.done).length)}
    <h1>${last ? "Fine. The end." : `Episode ${n}, finished`}</h1><p class="soft">${last ? "You read a whole love story, and by the end you were reading it in Italian." : "One more plank painted."}</p>
    <ul class="totals"><li><b>${ep.newWords.length}</b><span>new words today</span></li><li><b>${learned().length}</b><span>words learned in all</span></li><li><b>${days}</b><span>${days === 1 ? "day" : "days"} in a row</span></li></ul>
    <ul class="chips">${ep.newWords.map((w) => `<li lang="it" class="it" role="button" tabindex="0" data-text="${esc(w.lemma)}">${esc(w.lemma)}</li>`).join("")}</ul>
    <p>${esc(ep.teaser)}</p>
    <div class="stack" style="margin-top:1.5rem"><a class="btn" href="#/today">${last ? "Close the book" : "Done for today"}</a>${next ? `<a class="btn quiet" href="#/ep/${next}/warmup">Read episode ${next} now</a>` : ""}</div></div>`;
  scrollTo(0, 0);
}

/* ---------- getting around ---------- */
function failed(e) {
  console.error(e); drawTabs("today");
  view.innerHTML = `<header class="page-head"><h1>That page didn’t open</h1><p class="soft">Check your internet connection and try again. After the first visit, everything works offline.</p></header><button class="btn" onclick="location.reload()">Try again</button>`;
}
async function route() {
  closeSheet(); stopSpeaking(); onscroll = null; clearTimeout(drawRead.t);
  const [, a, n, step] = location.hash.split("/");
  try {
    INDEX ??= await getJSON("episodes/index.json");
    if (a === "ep" && +n >= 1 && +n <= total() && STEPS.includes(step)) {
      drawTabs(step === "finish" ? "today" : "");
      const s = isDone(+n) && step !== "finish" ? "read" : step;
      await { warmup: drawWarmup, read: drawRead, notice: drawNotice, check: drawCheck, finish: drawFinish }[s](+n);
    } else {
      const t = TABS.some(([k]) => k === a) ? a : "today";
      drawTabs(t); shown = [];
      ({ today: drawToday, words: drawWords, story: drawStory, settings: drawSettings })[t]();
      scrollTo(0, 0);
    }
  } catch (e) { failed(e); }
}
window.addEventListener("hashchange", route);

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-w],[data-say],[data-text],[data-en],[data-close],[data-list],[data-known],[data-backup],[data-restore],[data-hide-note],[data-install],[data-reread],#shade");
  if (!t) return;
  const d = t.dataset;
  if (t.id === "shade" || "close" in d) closeSheet();
  else if (d.w) openWord(t);
  else if (d.say) { const s = shown[+d.say]; speak(italianText(s), [t, t.previousElementSibling]); }
  else if (d.text) speak(d.text, []);
  else if ("en" in d) { const p = t.nextElementSibling; p.hidden = !p.hidden; t.setAttribute("aria-expanded", String(!p.hidden)); }
  else if (d.list) openListWord(d.list, t);
  else if (d.known) { const p = S.words[d.known]; if (p) { p.known = !p.known; if (!p.known) { p.box = 0; p.missed = true; p.due = today(); p.last = ""; } save(); } const y = scrollY; closeSheet(); drawWords(); scrollTo(0, y); }
  else if ("backup" in d) backup();
  else if ("restore" in d) $("#file").click();
  else if ("hideNote" in d) { S.installNoteHidden = true; save(); route(); }
  else if ("install" in d) { installEvent.prompt(); installEvent.userChoice.finally(() => { installEvent = null; route(); }); }
  else if (d.reread) { episode(+d.reread).then((ep) => { complete(ep); location.hash = "#/story"; }); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
  if ((e.key === "Enter" || e.key === " ") && e.target.getAttribute?.("role") === "button") { e.preventDefault(); e.target.click(); }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "file") { if (t.files[0]) restore(t.files[0]); t.value = ""; return; }
  if (t.id === "voice") { S.settings.voice = t.value; save(); return; }
  if (t.type === "radio" && t.name in S.settings) {
    S.settings[t.name] = t.name === "sayOnTap" ? t.value === "true" : t.value;
    save(); applySettings(); const y = scrollY; drawSettings(); scrollTo(0, y);
    $(`input[name="${t.name}"][value="${t.value}"]`)?.focus({ preventScroll: true });
  }
});

applySettings();
route();
if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
