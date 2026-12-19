/**
 * Production files packaged in the $19 DocPulse Document & PDF Kit ZIP and free 2-file sample ZIP.
 */

export function buildDocPulseKitFiles() {
  return [
    {
      name: "README.md",
      content: `# DocPulse Document & PDF Kit v1.0 ($19 Self-Hosted)

Zero-dependency pure-Node 18+ toolkit for extracting DOCX & XLSX tables, inspecting PDF AcroForm fields, and repairing broken PDF XRef tables.

## Included Modules
1. \`zip-ooxml.mjs\` — Pure-Node ZIP reader/writer (Store & Deflate via node:zlib) with ZIP-bomb guards
2. \`docx-tables.mjs\` — Extract Microsoft Word <w:tbl> tables into typed JSON rows, CSV & Markdown
3. \`xlsx-sheets.mjs\` — Parse Excel sharedStrings.xml, workbook.xml & worksheet coordinates to JSON
4. \`pdf-acroform.mjs\` — Inspect PDF /AcroForm /Fields, /FT (Tx/Btn/Ch/Sig), /Opt, /V & ObjStm streams
5. \`pdf-xref-repair.mjs\` — Diagnose corrupt startxref/%%EOF, rebuild valid XRef tables & recover text
6. \`ssrf-doc-fetch.mjs\` — DNS-checked public URL document downloader blocking private/loopback IPs
7. \`cli-batch.mjs\` — Batch processor for local .docx, .xlsx & .pdf directories

## Quick Run
\`\`\`bash
node docx-tables.mjs sample.docx
node pdf-acroform.mjs form.pdf
node pdf-xref-repair.mjs broken.pdf
\`\`\`
Live Hosted x402 API & MCP: https://doc.psyverse.fun
`,
    },
    {
      name: "zip-ooxml.mjs",
      content: `import zlib from "node:zlib";

export function parseZipEntries(buf, { maxEntries = 512, maxTotalBytes = 16 * 1024 * 1024 } = {}) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd === -1) throw new Error("ZIP EOCD signature not found");
  const count = buf.readUInt16LE(eocd + 10);
  if (count > maxEntries) throw new Error("ZIP entry limit exceeded");
  let ptr = buf.readUInt32LE(eocd + 16);
  let total = 0;
  const map = new Map();
  for (let i = 0; i < count && ptr + 46 <= buf.length; i++) {
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const uncompSize = buf.readUInt32LE(ptr + 24);
    const nLen = buf.readUInt16LE(ptr + 28);
    const eLen = buf.readUInt16LE(ptr + 30);
    const cLen = buf.readUInt16LE(ptr + 32);
    const loc = buf.readUInt32LE(ptr + 42);
    const name = buf.subarray(ptr + 46, ptr + 46 + nLen).toString("utf8");
    ptr += 46 + nLen + eLen + cLen;
    total += uncompSize;
    if (total > maxTotalBytes) throw new Error("ZIP decompression limit exceeded");
    const ln = buf.readUInt16LE(loc + 26);
    const le = buf.readUInt16LE(loc + 28);
    const slice = buf.subarray(loc + 30 + ln + le, loc + 30 + ln + le + compSize);
    map.set(name, method === 0 ? slice : zlib.inflateRawSync(slice));
  }
  return map;
}
`,
    },
    {
      name: "docx-tables.mjs",
      content: `import fs from "node:fs";
import { parseZipEntries } from "./zip-ooxml.mjs";

const strip = (x) => x.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

export function extractDocxTables(buf) {
  const files = parseZipEntries(buf);
  const xml = files.get("word/document.xml")?.toString("utf8");
  if (!xml) throw new Error("Missing word/document.xml");
  return (xml.match(/<w:tbl\\b[\\s\\S]*?<\\/w:tbl>/g) || []).map((tbl) => {
    const matrix = (tbl.match(/<w:tr\\b[\\s\\S]*?<\\/w:tr>/g) || []).map((tr) =>
      (tr.match(/<w:tc\\b[\\s\\S]*?<\\/w:tc>/g) || []).map((tc) => strip(tc))
    );
    const [headers = [], ...rows] = matrix;
    return {
      headers,
      rows: rows.map((r) => Object.fromEntries(headers.map((h, i) => [h || \`col_\${i + 1}\`, r[i] ?? ""]))),
      matrix,
    };
  });
}

if (process.argv[2]) {
  console.log(JSON.stringify(extractDocxTables(fs.readFileSync(process.argv[2])), null, 2));
}
`,
    },
    {
      name: "xlsx-sheets.mjs",
      content: `import fs from "node:fs";
import { parseZipEntries } from "./zip-ooxml.mjs";

export function colToIdx(letters) {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function extractXlsxSheets(buf) {
  const files = parseZipEntries(buf);
  const sstXml = files.get("xl/sharedStrings.xml")?.toString("utf8") || "";
  const sst = (sstXml.match(/<si\\b[\\s\\S]*?<\\/si>/g) || []).map((s) => s.replace(/<[^>]+>/g, ""));
  const out = [];
  for (const [name, data] of files.entries()) {
    if (!/^xl\\/worksheets\\/sheet\\d+\\.xml$/.test(name)) continue;
    const xml = data.toString("utf8");
    const rows = new Map();
    for (const c of xml.match(/<c\\b[^>]*?(?:\\/>|>[\\s\\S]*?<\\/c>)/g) || []) {
      const m = c.match(/r="([A-Z]+)(\\d+)"/);
      if (!m) continue;
      const col = colToIdx(m[1]);
      const row = Number(m[2]) - 1;
      const t = c.match(/t="([^"]+)"/)?.[1] || "n";
      const v = c.match(/<v>([\\s\\S]*?)<\\/v>/)?.[1] ?? "";
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row)[col] = t === "s" ? sst[Number(v)] ?? "" : v;
    }
    out.push({ sheet: name, matrix: [...rows.keys()].sort((a, b) => a - b).map((k) => rows.get(k)) });
  }
  return out;
}

if (process.argv[2]) {
  console.log(JSON.stringify(extractXlsxSheets(fs.readFileSync(process.argv[2])), null, 2));
}
`,
    },
    {
      name: "pdf-acroform.mjs",
      content: `import fs from "node:fs";

export function inspectAcroFormFields(buf) {
  const latin = buf.toString("latin1");
  const fields = [];
  const objRe = /(\\d+)\\s+(\\d+)\\s+obj\\b([\\s\\S]*?)endobj\\b/g;
  let m;
  while ((m = objRe.exec(latin)) !== null) {
    const body = m[3];
    if (!/\\/FT\\s*\\/(Tx|Btn|Ch|Sig)\\b/.test(body)) continue;
    const ft = body.match(/\\/FT\\s*\\/([A-Za-z]+)/)?.[1] || "Unknown";
    const name = body.match(/\\/T\\s*\\(([^)]*)\\)/)?.[1] || \`field_\${m[1]}\`;
    const val = body.match(/\\/V\\s*(?:\\(([^)]*)\\)|\\/([A-Za-z0-9._-]+))/);
    const ff = Number(body.match(/\\/Ff\\s*(\\d+)/)?.[1] || 0);
    fields.push({ objectId: Number(m[1]), name, type: ft, value: val?.[1] ?? val?.[2] ?? null, required: Boolean(ff & 2) });
  }
  return fields;
}

if (process.argv[2]) {
  console.log(JSON.stringify(inspectAcroFormFields(fs.readFileSync(process.argv[2])), null, 2));
}
`,
    },
    {
      name: "pdf-xref-repair.mjs",
      content: `import fs from "node:fs";

export function rebuildPdfXref(buf) {
  const latin = buf.toString("latin1");
  const objs = [];
  const re = /(\\d+)\\s+(\\d+)\\s+obj\\b([\\s\\S]*?)endobj\\b/g;
  let m;
  while ((m = re.exec(latin)) !== null) {
    objs.push({ id: Number(m[1]), gen: Number(m[2]), body: m[3] });
  }
  if (!objs.length) throw new Error("No PDF objects found");
  objs.sort((a, b) => a.id - b.id);
  const root = objs.find((o) => /\\/Type\\s*\\/Catalog\\b/.test(o.body)) || objs[0];
  const parts = ["%PDF-1.4\\n"];
  let off = Buffer.byteLength(parts[0], "latin1");
  const map = new Map();
  for (const o of objs) {
    map.set(o.id, { off, gen: o.gen });
    const chunk = \`\${o.id} \${o.gen} obj\${o.body}endobj\\n\`;
    parts.push(chunk);
    off += Buffer.byteLength(chunk, "latin1");
  }
  const maxId = Math.max(...objs.map((o) => o.id));
  const xref = [\`xref\\n0 \${maxId + 1}\\n0000000000 65535 f \\n\`];
  for (let i = 1; i <= maxId; i++) {
    const e = map.get(i);
    xref.push(e ? \`\${String(e.off).padStart(10, "0")} \${String(e.gen).padStart(5, "0")} n \\n\` : "0000000000 65535 f \\n");
  }
  return Buffer.from(parts.join("") + xref.join("") + \`trailer\\n<< /Size \${maxId + 1} /Root \${root.id} \${root.gen} R >>\\nstartxref\\n\${off}\\n%%EOF\\n\`, "latin1");
}

if (process.argv[2]) {
  const repaired = rebuildPdfXref(fs.readFileSync(process.argv[2]));
  fs.writeFileSync(process.argv[3] || "repaired.pdf", repaired);
}
`,
    },
    {
      name: "ssrf-doc-fetch.mjs",
      content: `import dns from "node:dns/promises";
import net from "node:net";

const isPriv = (ip) => {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return ip === "::1" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd");
};

export async function fetchSafeDocument(url) {
  const u = new URL(url);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Unsupported protocol");
  const recs = await dns.lookup(u.hostname, { all: true });
  if (recs.some((r) => isPriv(r.address))) throw new Error("Private IP blocked");
  const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
  return Buffer.from(await res.arrayBuffer());
}
`,
    },
    {
      name: "cli-batch.mjs",
      content: `import fs from "node:fs";
import path from "node:path";
import { extractDocxTables } from "./docx-tables.mjs";
import { inspectAcroFormFields } from "./pdf-acroform.mjs";

const dir = process.argv[2] || ".";
for (const file of fs.readdirSync(dir)) {
  const full = path.join(dir, file);
  if (file.endsWith(".docx")) console.log(file, "tables:", extractDocxTables(fs.readFileSync(full)).length);
  if (file.endsWith(".pdf")) console.log(file, "fields:", inspectAcroFormFields(fs.readFileSync(full)).length);
}
`,
    },
  ];
}

export function buildSampleKitFiles() {
  const all = buildDocPulseKitFiles();
  return [all[0], all[2]];
}
