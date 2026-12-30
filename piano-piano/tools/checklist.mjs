// Lists the Italian marked for a native speaker to check (%%...%% in source/).
//   node piano-piano/tools/checklist.mjs
// Rewrites piano-piano/ITALIAN-TO-CHECK.md.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const dir = new URL("../source/", import.meta.url);
const rows = [];
for (const f of readdirSync(dir).filter((f) => /^ep\d+\.txt$/.test(f)).sort()) {
  const text = readFileSync(new URL(f, dir), "utf8");
  for (const m of text.matchAll(/\[([^\]]*?)%%(.*?)%%\](?:<([^>]*)>)?/g)) {
    const it = m[1].replace(/\{[^}]*\}/g, "").replace(/_/g, " ");
    rows.push(`| ${parseInt(f.slice(2))} | ${it} | ${m[3] || ""} | ${m[2]} |`);
  }
}
const out = `# Italian to check with a native speaker

These are the ${rows.length} lines I'm least sure of. They should all be understandable, but a native speaker might say them differently.
To change one, edit the episode in \`source/\`, then run \`node piano-piano/tools/build.mjs\`.

| Episode | Italian | Meaning here | What to check |
|---:|---|---|---|
${rows.join("\n")}
`;
writeFileSync(new URL("../ITALIAN-TO-CHECK.md", import.meta.url), out);
console.log(out);
