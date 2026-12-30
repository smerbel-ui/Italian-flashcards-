// A tiny web server for trying the app at home.
// Run:  node piano-piano/tools/serve.mjs     Stop it with Ctrl + C.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 8000;
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2" };
http.createServer((req, res) => {
  let file;
  try { file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname)); } catch { res.writeHead(400).end(); return; }
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  if (file.endsWith(path.sep) || file === ROOT) file = path.join(file, "index.html");
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end("Not found"); return; }
    res.writeHead(200, { "Content-Type": TYPE[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" }).end(data);
  });
}).listen(PORT, () => {
  console.log(`\nPiano Piano is running.\n\n  On this computer:             http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) for (const a of list) if (a.family === "IPv4" && !a.internal) console.log(`  On a phone on the same Wi-Fi: http://${a.address}:${PORT}`);
  console.log("\nPress Ctrl + C to stop.\n");
}).on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is busy. Close the other window that is running the app, or restart the computer.` : e.message);
  process.exit(1);
});
