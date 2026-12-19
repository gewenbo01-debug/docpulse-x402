/**
 * Zero-dependency Pure-Node Document Intelligence Engine:
 * 1. ZIP reader & writer (Store + Deflate via node:zlib) with ZIP-bomb guards
 * 2. DOCX (<w:tbl>) & XLSX (xl/sharedStrings + worksheets) table extractor -> JSON, CSV, Markdown
 * 3. PDF AcroForm & Widget field inspector (/FT, /T, /TU, /V, /DV, /Opt, /Ff + ObjStm inflation)
 * 4. Malformed PDF structural diagnostics, byte-accurate XRef rebuilder & FlateDecode text recovery
 * 5. SSRF-guarded remote document fetcher
 */

import dns from "node:dns/promises";
import net from "node:net";
import zlib from "node:zlib";

const MAX_BYTES = 2_500_000;
const MAX_ZIP_ENTRIES = 512;
const MAX_ENTRY_UNCOMPRESSED = 8 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 16 * 1024 * 1024;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipArchive(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawBuf = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(String(entry.content), "utf8");
    const compressed = entry.compress ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = entry.compress ? 8 : 0;
    const crc = crc32(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5421, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5421, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, compressed);
    centralParts.push(central);
    offset += local.length + compressed.length;
  }
  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function parseZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error("Input is too small to be a valid ZIP/OOXML container");
  }
  let eocdOffset = -1;
  const minOff = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("ZIP End-of-Central-Directory (EOCD) signature not found");
  }

  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP entry limit exceeded (${entryCount} > ${MAX_ZIP_ENTRIES})`);
  }
  if (cdOffset + cdSize > buf.length) {
    throw new Error("Truncated ZIP central directory");
  }

  const files = new Map();
  let ptr = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < entryCount && ptr + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error("Corrupted ZIP central directory entry");
    }
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const uncompSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOff = buf.readUInt32LE(ptr + 42);
    const name = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8");
    ptr += 46 + nameLen + extraLen + commentLen;

    if (uncompSize > MAX_ENTRY_UNCOMPRESSED) {
      throw new Error(`ZIP entry ${name} exceeds ${MAX_ENTRY_UNCOMPRESSED} byte limit`);
    }
    totalUncompressed += uncompSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED) {
      throw new Error("ZIP total uncompressed payload exceeds 16 MB safety cap");
    }
    if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) {
      throw new Error(`Invalid local header for ZIP entry ${name}`);
    }
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) {
      throw new Error(`Truncated compressed payload for ${name}`);
    }
    const slice = buf.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      data = slice;
    } else if (method === 8) {
      data = zlib.inflateRawSync(slice, { maxOutputLength: MAX_ENTRY_UNCOMPRESSED });
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} on ${name}`);
    }
    files.set(name, data);
  }
  return files;
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripTags(xml) {
  return decodeXmlEntities(
    String(xml || "")
      .replace(/<w:tab\b[^>]*\/?>/gi, "\t")
      .replace(/<w:br\b[^>]*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function toCsv(matrix) {
  const escCsv = (val) => {
    const s = String(val ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return matrix.map((row) => row.map(escCsv).join(",")).join("\n");
}

function toMarkdownTable(headers, matrixRows) {
  if (!headers.length) return "";
  const escMd = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const sep = headers.map(() => "---");
  const lines = [
    `| ${headers.map(escMd).join(" | ")} |`,
    `| ${sep.join(" | ")} |`,
    ...matrixRows.map((r) => `| ${headers.map((_, idx) => escMd(r[idx] ?? "")).join(" | ")} |`),
  ];
  return lines.join("\n");
}

function normalizeHeaderKeys(rawHeaders) {
  const seen = new Map();
  return rawHeaders.map((h, idx) => {
    const base = String(h || "").trim() || `col_${idx + 1}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function coerceCellValue(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (/^-?\d+(\.\d+)?$/.test(s) && s.length < 16) return Number(s);
  return s;
}

function matrixToTableObject(matrix, meta = {}) {
  const cleanMatrix = matrix.filter((r) => r.some((cell) => String(cell ?? "").trim() !== ""));
  if (cleanMatrix.length === 0) {
    return { ...meta, rowCount: 0, colCount: 0, headers: [], rows: [], matrix: [], csv: "", markdown: "" };
  }
  const colCount = Math.max(...cleanMatrix.map((r) => r.length));
  const padded = cleanMatrix.map((r) => {
    const copy = r.slice();
    while (copy.length < colCount) copy.push("");
    return copy;
  });
  const headers = normalizeHeaderKeys(padded[0]);
  const dataRows = padded.slice(1);
  const rows = dataRows.map((r) => {
    const obj = {};
    headers.forEach((key, idx) => {
      obj[key] = coerceCellValue(r[idx]);
    });
    return obj;
  });
  return {
    ...meta,
    rowCount: dataRows.length,
    totalRowsIncludingHeader: padded.length,
    colCount,
    headers,
    rows,
    matrix: padded,
    csv: toCsv(padded),
    markdown: toMarkdownTable(headers, dataRows),
  };
}

export function extractDocxTables(buf, { includeCsv = true } = {}) {
  const files = parseZipEntries(buf);
  const docEntry = files.get("word/document.xml");
  if (!docEntry) {
    throw new Error("Missing word/document.xml — input is not a valid DOCX archive");
  }
  const xml = docEntry.toString("utf8");
  const tables = [];
  const tblMatches = xml.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/g) || [];

  tblMatches.forEach((tblXml, tIdx) => {
    const matrix = [];
    const trMatches = tblXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
    for (const trXml of trMatches) {
      const row = [];
      const tcMatches = trXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
      for (const tcXml of tcMatches) {
        const pMatches = tcXml.match(/<w:p\b[\s\S]*?<\/w:p>/g);
        const cellText = pMatches
          ? pMatches.map((p) => stripTags(p)).filter(Boolean).join(" / ")
          : stripTags(tcXml);
        const spanMatch = tcXml.match(/<w:gridSpan\b[^>]*w:val="(\d+)"/i);
        const span = spanMatch ? Math.min(20, Math.max(1, Number(spanMatch[1]))) : 1;
        row.push(cellText);
        for (let s = 1; s < span; s++) row.push("");
      }
      matrix.push(row);
    }
    const tbl = matrixToTableObject(matrix, { tableIndex: tIdx + 1 });
    if (!includeCsv) delete tbl.csv;
    tables.push(tbl);
  });

  // Also capture top-level non-table headings/paragraphs as context
  const withoutTables = xml.replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, "");
  const paragraphs = (withoutTables.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [])
    .map((p) => stripTags(p))
    .filter(Boolean)
    .slice(0, 30);

  return {
    format: "docx",
    archiveEntries: files.size,
    tableCount: tables.length,
    totalDataRows: tables.reduce((acc, t) => acc + t.rowCount, 0),
    paragraphs,
    tables,
  };
}

function colRefToIndex(colLetters) {
  let n = 0;
  const up = colLetters.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    n = n * 26 + (up.charCodeAt(i) - 64);
  }
  return n - 1;
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const siMatches = xml.match(/<si\b[\s\S]*?<\/si>/g) || [];
  return siMatches.map((si) => {
    const tParts = si.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || [];
    return decodeXmlEntities(tParts.map((t) => t.replace(/<[^>]+>/g, "")).join(""));
  });
}

export function extractXlsxSheets(buf, { includeCsv = true } = {}) {
  const files = parseZipEntries(buf);
  const workbookEntry = files.get("xl/workbook.xml");
  if (!workbookEntry) {
    throw new Error("Missing xl/workbook.xml — input is not a valid XLSX archive");
  }
  const sharedStrings = parseSharedStrings(files.get("xl/sharedStrings.xml")?.toString("utf8") || "");
  const wbXml = workbookEntry.toString("utf8");
  const relsXml = files.get("xl/_rels/workbook.xml.rels")?.toString("utf8") || "";

  const relMap = new Map();
  const relTags = relsXml.match(/<Relationship\b[^>]*>/g) || [];
  for (const tag of relTags) {
    const id = tag.match(/\bId="([^"]+)"/)?.[1];
    const target = tag.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) {
      const normalized = target.startsWith("/") ? target.slice(1) : target.startsWith("xl/") ? target : `xl/${target}`;
      relMap.set(id, normalized);
    }
  }

  const sheetSpecs = [];
  const sheetTags = wbXml.match(/<sheet\b[^>]*>/g) || [];
  for (const tag of sheetTags) {
    const name = decodeXmlEntities(tag.match(/\bname="([^"]+)"/)?.[1] || `Sheet${sheetSpecs.length + 1}`);
    const rid = tag.match(/\br:id="([^"]+)"/)?.[1];
    const target = (rid && relMap.get(rid)) || `xl/worksheets/sheet${sheetSpecs.length + 1}.xml`;
    sheetSpecs.push({ name, path: target });
  }

  if (sheetSpecs.length === 0) {
    for (const k of files.keys()) {
      if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(k)) {
        sheetSpecs.push({ name: k.split("/").pop().replace(".xml", ""), path: k });
      }
    }
  }

  const sheets = [];
  for (const spec of sheetSpecs) {
    const sheetBuf = files.get(spec.path);
    if (!sheetBuf) continue;
    const sXml = sheetBuf.toString("utf8");
    const rowMap = new Map();
    let maxCol = 0;

    const cTags = sXml.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || [];
    for (const cXml of cTags) {
      const ref = cXml.match(/\br="([A-Z]+)(\d+)"/i);
      if (!ref) continue;
      const colIdx = colRefToIndex(ref[1]);
      const rowIdx = Number(ref[2]) - 1;
      if (colIdx > maxCol) maxCol = colIdx;

      const tAttr = cXml.match(/\bt="([^"]+)"/)?.[1] || "n";
      const vRaw = cXml.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1];
      const inlineRaw = cXml.match(/<is\b[^>]*>([\s\S]*?)<\/is>/)?.[1];
      let val = "";
      if (tAttr === "s" && vRaw !== undefined) {
        val = sharedStrings[Number(vRaw)] ?? "";
      } else if (tAttr === "inlineStr" && inlineRaw !== undefined) {
        val = stripTags(inlineRaw);
      } else if (tAttr === "b" && vRaw !== undefined) {
        val = vRaw === "1";
      } else if (vRaw !== undefined) {
        const decoded = decodeXmlEntities(vRaw);
        val = tAttr === "str" ? decoded : coerceCellValue(decoded);
      }
      if (!rowMap.has(rowIdx)) rowMap.set(rowIdx, []);
      rowMap.get(rowIdx)[colIdx] = val;
    }

    const sortedRowIndices = [...rowMap.keys()].sort((a, b) => a - b);
    const matrix = sortedRowIndices.map((rIdx) => {
      const row = rowMap.get(rIdx);
      const out = [];
      for (let c = 0; c <= maxCol; c++) out.push(row[c] ?? "");
      return out;
    });
    const tbl = matrixToTableObject(matrix, { sheetName: spec.name });
    if (!includeCsv) delete tbl.csv;
    sheets.push(tbl);
  }

  return {
    format: "xlsx",
    archiveEntries: files.size,
    sheetCount: sheets.length,
    totalDataRows: sheets.reduce((acc, s) => acc + s.rowCount, 0),
    sheets,
  };
}

export function extractDocumentTables(buf, { format = "auto", includeCsv = true } = {}) {
  const fmt = String(format || "auto").toLowerCase();
  if (fmt === "docx") return extractDocxTables(buf, { includeCsv });
  if (fmt === "xlsx") return extractXlsxSheets(buf, { includeCsv });
  const files = parseZipEntries(buf);
  if (files.has("word/document.xml")) return extractDocxTables(buf, { includeCsv });
  if (files.has("xl/workbook.xml")) return extractXlsxSheets(buf, { includeCsv });
  throw new Error("Unsupported ZIP archive: expected word/document.xml (.docx) or xl/workbook.xml (.xlsx)");
}

function decodePdfLiteralString(raw) {
  let out = "";
  const bytes = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\") {
      const next = raw[++i];
      if (next === "n") bytes.push(10);
      else if (next === "r") bytes.push(13);
      else if (next === "t") bytes.push(9);
      else if (next === "b") bytes.push(8);
      else if (next === "f") bytes.push(12);
      else if (next === "(" || next === ")" || next === "\\") bytes.push(next.charCodeAt(0));
      else if (next >= "0" && next <= "7") {
        let oct = next;
        if (raw[i + 1] >= "0" && raw[i + 1] <= "7") oct += raw[++i];
        if (raw[i + 1] >= "0" && raw[i + 1] <= "7") oct += raw[++i];
        bytes.push(parseInt(oct, 8) & 0xff);
      } else if (next !== undefined) {
        bytes.push(next.charCodeAt(0));
      }
    } else {
      bytes.push(ch.charCodeAt(0) & 0xff);
    }
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  return Buffer.from(bytes).toString("utf8");
}

function decodePdfHexString(hexRaw) {
  const clean = hexRaw.replace(/\s+/g, "");
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = Buffer.from(padded, "hex");
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  return bytes.toString("utf8");
}

function extractPdfValueByKey(dictText, key) {
  const re = new RegExp(`/${key}\\s*(\\((?:\\\\.|[^\\\\()])*\\)|<[^<>]*>|/[A-Za-z0-9._+-]+|\\[[^\\]]*\\]|\\d+\\s+\\d+\\s+R|true|false|-?\\d+(?:\\.\\d+)?)`);
  const m = dictText.match(re);
  if (!m) return null;
  const token = m[1].trim();
  if (token.startsWith("(") && token.endsWith(")")) return decodePdfLiteralString(token.slice(1, -1));
  if (token.startsWith("<") && token.endsWith(">")) return decodePdfHexString(token.slice(1, -1));
  if (token.startsWith("[") && token.endsWith("]")) {
    const items = [];
    const inner = token.slice(1, -1);
    const itemRe = /\((?:\\.|[^\\()])*\)|<[^<>]*>|\/[A-Za-z0-9._+-]+/g;
    let im;
    while ((im = itemRe.exec(inner)) !== null) {
      const it = im[0];
      if (it.startsWith("(")) items.push(decodePdfLiteralString(it.slice(1, -1)));
      else if (it.startsWith("<")) items.push(decodePdfHexString(it.slice(1, -1)));
      else items.push(it.slice(1));
    }
    return items;
  }
  if (token.startsWith("/")) return token.slice(1);
  if (token === "true") return true;
  if (token === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(token)) return Number(token);
  return token;
}

function parsePdfIndirectObjects(buf) {
  const latin = buf.toString("latin1");
  const versionMatch = latin.match(/%PDF-(\d\.\d)/);
  const objects = [];
  const objRe = /(\d+)\s+(\d+)\s+obj\b([\s\S]*?)endobj\b/g;
  let m;
  while ((m = objRe.exec(latin)) !== null) {
    const id = Number(m[1]);
    const gen = Number(m[2]);
    const body = m[3];
    const offset = m.index;
    let inflatedText = null;
    const streamMatch = body.match(/stream\r?\n([\s\S]*?)\r?\nendstream/);
    if (streamMatch && /\/FlateDecode\b/.test(body)) {
      const streamStartInBody = body.indexOf(streamMatch[1]);
      const absStart = m.index + m[0].indexOf(body) + streamStartInBody;
      const rawStream = buf.subarray(absStart, absStart + streamMatch[1].length);
      try {
        inflatedText = zlib.inflateSync(rawStream, { maxOutputLength: MAX_ENTRY_UNCOMPRESSED }).toString("latin1");
      } catch {
        // Ignore non-standard/corrupt stream bytes
      }
    } else if (streamMatch) {
      inflatedText = streamMatch[1];
    }
    objects.push({ id, gen, offset, body, streamText: inflatedText });
  }

  // Expand /ObjStm compressed objects if any
  const expanded = [...objects];
  for (const obj of objects) {
    if (/\/Type\s*\/ObjStm\b/.test(obj.body) && obj.streamText) {
      const n = Number(extractPdfValueByKey(obj.body, "N") || 0);
      const first = Number(extractPdfValueByKey(obj.body, "First") || 0);
      if (n > 0 && first > 0 && first < obj.streamText.length) {
        const headerTokens = obj.streamText.slice(0, first).trim().split(/\s+/).map(Number);
        const contentPart = obj.streamText.slice(first);
        for (let i = 0; i < n && i * 2 + 1 < headerTokens.length; i++) {
          const embId = headerTokens[i * 2];
          const relOff = headerTokens[i * 2 + 1];
          const nextOff = i * 2 + 3 < headerTokens.length ? headerTokens[i * 2 + 3] : contentPart.length;
          expanded.push({
            id: embId,
            gen: 0,
            offset: obj.offset,
            fromObjStm: obj.id,
            body: contentPart.slice(relOff, nextOff),
            streamText: null,
          });
        }
      }
    }
  }

  return {
    pdfVersion: versionMatch ? versionMatch[1] : null,
    latin,
    objects: expanded,
  };
}

function decodeFieldFlags(ft, ffNum) {
  const ff = Number(ffNum || 0);
  const flags = {
    readOnly: Boolean(ff & 1),
    required: Boolean(ff & 2),
    noExport: Boolean(ff & 4),
  };
  if (ft === "Tx") {
    flags.multiline = Boolean(ff & (1 << 12));
    flags.password = Boolean(ff & (1 << 13));
  } else if (ft === "Btn") {
    flags.radio = Boolean(ff & (1 << 15));
    flags.pushbutton = Boolean(ff & (1 << 16));
    if (!flags.radio && !flags.pushbutton) flags.checkbox = true;
  } else if (ft === "Ch") {
    flags.combo = Boolean(ff & (1 << 17));
    flags.multiSelect = Boolean(ff & (1 << 21));
  }
  return flags;
}

export function inspectPdfForms(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) {
    throw new Error("Input is too small to be a PDF document");
  }
  const { pdfVersion, latin, objects } = parsePdfIndirectObjects(buf);
  if (!pdfVersion && objects.length === 0) {
    throw new Error("Invalid PDF payload: missing %PDF header and indirect objects");
  }

  const objById = new Map(objects.map((o) => [o.id, o]));
  const pagesCount = objects.filter((o) => /\/Type\s*\/Page\b(?!s)/.test(o.body)).length;

  let metadata = {};
  for (const o of objects) {
    if (/\/(Title|Author|Creator|Producer)\b/.test(o.body)) {
      const title = extractPdfValueByKey(o.body, "Title");
      const author = extractPdfValueByKey(o.body, "Author");
      const producer = extractPdfValueByKey(o.body, "Producer");
      if (title) metadata.title = title;
      if (author) metadata.author = author;
      if (producer) metadata.producer = producer;
    }
  }

  // Locate AcroForm root if referenced
  let hasAcroForm = /\/AcroForm\b/.test(latin);
  let needAppearances = false;
  for (const o of objects) {
    if (/\/Fields\s*\[/.test(o.body)) {
      hasAcroForm = true;
      needAppearances = Boolean(extractPdfValueByKey(o.body, "NeedAppearances"));
    }
  }

  const fields = [];
  const seenNames = new Set();

  for (const o of objects) {
    const hasFt = /\/FT\s*\/(Tx|Btn|Ch|Sig)\b/.test(o.body);
    const isWidget = /\/Subtype\s*\/Widget\b/.test(o.body);
    if (!hasFt && !(isWidget && /\/T\s*[\(<]/.test(o.body))) continue;

    let ft = extractPdfValueByKey(o.body, "FT");
    const parentRef = o.body.match(/\/Parent\s+(\d+)\s+\d+\s+R/);
    const parentObj = parentRef ? objById.get(Number(parentRef[1])) : null;
    if (!ft && parentObj) ft = extractPdfValueByKey(parentObj.body, "FT");

    const name = extractPdfValueByKey(o.body, "T") || (parentObj && extractPdfValueByKey(parentObj.body, "T")) || `field_${o.id}`;
    const tooltip = extractPdfValueByKey(o.body, "TU");
    const value = extractPdfValueByKey(o.body, "V") ?? (parentObj ? extractPdfValueByKey(parentObj.body, "V") : null);
    const defaultValue = extractPdfValueByKey(o.body, "DV");
    const options = extractPdfValueByKey(o.body, "Opt") ?? (parentObj ? extractPdfValueByKey(parentObj.body, "Opt") : null);
    const ff = extractPdfValueByKey(o.body, "Ff") ?? (parentObj ? extractPdfValueByKey(parentObj.body, "Ff") : 0);

    const typeLabel =
      ft === "Tx"
        ? "text"
        : ft === "Btn"
          ? Number(ff || 0) & (1 << 15)
            ? "radio"
            : Number(ff || 0) & (1 << 16)
              ? "pushbutton"
              : "checkbox"
          : ft === "Ch"
            ? Number(ff || 0) & (1 << 17)
              ? "dropdown"
              : "listbox"
            : ft === "Sig"
              ? "signature"
              : "unknown";

    const key = `${name}::${o.id}`;
    if (seenNames.has(key)) continue;
    seenNames.add(key);

    fields.push({
      objectId: o.id,
      name: String(name),
      fieldType: typeLabel,
      pdfFT: ft || "Widget",
      currentValue: value ?? null,
      defaultValue: defaultValue ?? null,
      options: Array.isArray(options) ? options : undefined,
      tooltip: tooltip || undefined,
      flags: decodeFieldFlags(ft, ff),
    });
  }

  const fillTemplate = {};
  for (const f of fields) {
    if (f.fieldType === "pushbutton") continue;
    fillTemplate[f.name] = f.currentValue ?? (f.options?.[0] ?? (f.fieldType === "checkbox" ? "Yes" : ""));
  }

  const byType = fields.reduce((acc, f) => {
    acc[f.fieldType] = (acc[f.fieldType] || 0) + 1;
    return acc;
  }, {});

  return {
    format: "pdf-acroform",
    pdfVersion: pdfVersion || "unknown",
    pagesCount,
    hasAcroForm,
    needAppearances,
    fieldCount: fields.length,
    summaryByType: byType,
    requiredCount: fields.filter((f) => f.flags.required).length,
    metadata,
    fields,
    fillTemplate,
  };
}

function extractTextOperators(content) {
  const chunks = [];
  const tjMatches = content.match(/\((?:\\.|[^\\()])*\)\s*Tj\b/g) || [];
  for (const t of tjMatches) {
    const inner = t.slice(1, t.lastIndexOf(")"));
    const decoded = decodePdfLiteralString(inner).trim();
    if (decoded) chunks.push(decoded);
  }
  const tjArrMatches = content.match(/\[[\s\S]*?\]\s*TJ\b/g) || [];
  for (const arr of tjArrMatches) {
    const parts = arr.match(/\((?:\\.|[^\\()])*\)/g) || [];
    const joined = parts.map((p) => decodePdfLiteralString(p.slice(1, -1))).join("").trim();
    if (joined) chunks.push(joined);
  }
  return chunks;
}

export function repairPdfDocument(buf, { repair = true, extractText = true } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) {
    throw new Error("Input is too small to be a PDF document");
  }
  const { pdfVersion, latin, objects } = parsePdfIndirectObjects(buf);
  const defects = [];

  if (!latin.startsWith("%PDF-")) {
    defects.push({ code: "MISSING_HEADER", severity: "HIGH", detail: "File does not start with %PDF-x.y header" });
  }
  const hasEof = /%%EOF\s*$/.test(latin.slice(-64));
  if (!hasEof) {
    defects.push({ code: "MISSING_EOF", severity: "HIGH", detail: "Truncated PDF missing trailing %%EOF marker" });
  }
  const startxrefMatch = latin.match(/startxref\s+(\d+)\s+%%EOF/);
  const xrefPos = latin.lastIndexOf("\nxref");
  const xrefPosZero = latin.indexOf("xref\n") === 0 ? 0 : -1;
  const actualXrefOffset = xrefPos !== -1 ? xrefPos + 1 : xrefPosZero;

  if (!startxrefMatch) {
    defects.push({ code: "MISSING_STARTXREF", severity: "HIGH", detail: "Missing startxref byte-offset pointer" });
  } else {
    const declaredOffset = Number(startxrefMatch[1]);
    if (actualXrefOffset === -1) {
      defects.push({ code: "MISSING_XREF_TABLE", severity: "HIGH", detail: `startxref=${declaredOffset} points nowhere (no classic xref table)` });
    } else if (declaredOffset !== actualXrefOffset) {
      defects.push({
        code: "CORRUPT_STARTXREF_OFFSET",
        severity: "HIGH",
        detail: `Declared startxref=${declaredOffset} mismatches actual xref offset ${actualXrefOffset}`,
      });
    }
  }

  if (objects.length === 0) {
    throw new Error("No recoverable PDF indirect objects (n m obj ... endobj) found");
  }

  const rootObj = objects.find((o) => /\/Type\s*\/Catalog\b/.test(o.body)) || objects[0];
  const recoveredText = [];
  if (extractText) {
    for (const o of objects) {
      if (o.streamText) {
        recoveredText.push(...extractTextOperators(o.streamText));
      }
    }
  }

  let repairedPdfBase64 = null;
  let repairedBytes = null;

  if (repair) {
    const topObjects = objects.filter((o) => !o.fromObjStm).sort((a, b) => a.id - b.id);
    const maxId = Math.max(...topObjects.map((o) => o.id));
    const parts = [`%PDF-${pdfVersion || "1.4"}\n`];
    let cursor = Buffer.byteLength(parts[0], "latin1");
    const offsets = new Map();

    for (const obj of topObjects) {
      offsets.set(obj.id, { offset: cursor, gen: obj.gen });
      const chunk = `${obj.id} ${obj.gen} obj${obj.body}endobj\n`;
      parts.push(chunk);
      cursor += Buffer.byteLength(chunk, "latin1");
    }

    const newXrefOffset = cursor;
    const xrefLines = [`xref\n0 ${maxId + 1}\n0000000000 65535 f \n`];
    for (let id = 1; id <= maxId; id++) {
      const entry = offsets.get(id);
      if (entry) {
        xrefLines.push(`${String(entry.offset).padStart(10, "0")} ${String(entry.gen).padStart(5, "0")} n \n`);
      } else {
        xrefLines.push("0000000000 65535 f \n");
      }
    }
    const trailer = `trailer\n<< /Size ${maxId + 1} /Root ${rootObj.id} ${rootObj.gen} R >>\nstartxref\n${newXrefOffset}\n%%EOF\n`;
    const fullLatin = parts.join("") + xrefLines.join("") + trailer;
    const repairedBuf = Buffer.from(fullLatin, "latin1");
    repairedBytes = repairedBuf.length;
    repairedPdfBase64 = repairedBuf.toString("base64");
  }

  return {
    format: "pdf-repair",
    pdfVersion: pdfVersion || "1.4",
    originalBytes: buf.length,
    repairedBytes,
    status: defects.length === 0 ? "HEALTHY" : "REPAIRED",
    defectCount: defects.length,
    defects,
    recoveredObjectCount: objects.length,
    rootCatalogRef: `${rootObj.id} ${rootObj.gen} R`,
    recoveredTextLines: recoveredText,
    repairedPdfBase64,
  };
}

// --- Built-in Binary Sample Generators (for live preview, testing & agent onboarding) ---

export function buildSampleDocxBuffer() {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Vendor Purchase Order PO-2026-8841</w:t></w:r></w:p>
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:t>SKU</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Qty</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>UnitUSD</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>GPU-H200</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Inference Node Lease</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>4</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>1250.00</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>NVME-8T</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Enterprise NVMe Storage</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>10</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>340.50</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
    <w:p><w:r><w:t>SLA Milestones</w:t></w:r></w:p>
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:t>Phase</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>DueDate</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>SharePct</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>Deposit</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2026-12-22</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>40</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>Acceptance</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2027-01-15</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>60</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
  </w:body>
</w:document>`;
  return buildZipArchive([
    { name: "[Content_Types].xml", content: contentTypes, compress: true },
    { name: "_rels/.rels", content: rels, compress: true },
    { name: "word/document.xml", content: docXml, compress: true },
  ]);
}

export function buildSampleXlsxBuffer() {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Q4_Ledger" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;
  const sst = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="6" uniqueCount="6">
  <si><t>Account</t></si><si><t>Chain</t></si><si><t>AmountUSD</t></si>
  <si><t>Base Treasury</t></si><si><t>Base</t></si><si><t>Arbitrum Ops</t></si>
</sst>`;
  const sheet1 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
    <row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2"><v>4820.50</v></c></row>
    <row r="3"><c r="A3" t="s"><v>5</v></c><c r="B3" t="inlineStr"><is><t>Arbitrum</t></is></c><c r="C3"><v>1950.00</v></c></row>
  </sheetData>
</worksheet>`;
  return buildZipArchive([
    { name: "[Content_Types].xml", content: contentTypes, compress: true },
    { name: "_rels/.rels", content: rels, compress: true },
    { name: "xl/workbook.xml", content: wb, compress: true },
    { name: "xl/_rels/workbook.xml.rels", content: wbRels, compress: true },
    { name: "xl/sharedStrings.xml", content: sst, compress: true },
    { name: "xl/worksheets/sheet1.xml", content: sheet1, compress: true },
  ]);
}

export function buildSampleAcroFormPdfBuffer() {
  const objs = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm 4 0 R >>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`,
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [5 0 R 6 0 R 7 0 R] >>\nendobj\n`,
    `4 0 obj\n<< /Fields [5 0 R 6 0 R 7 0 R] /NeedAppearances true >>\nendobj\n`,
    `5 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /T (vendor_legal_name) /TU (Legal entity name) /V (Acme Robotics Inc.) /Ff 2 >>\nendobj\n`,
    `6 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Ch /T (settlement_rail) /Opt [(Base USDC) (Arbitrum USDT) (PayPal)] /V (Base USDC) /Ff 131072 >>\nendobj\n`,
    `7 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Btn /T (w9_certified) /V /Yes /Ff 0 >>\nendobj\n`,
    `8 0 obj\n<< /Title (Vendor KYB Onboarding Form) /Producer (DocPulse Sample Generator) >>\nendobj\n`,
  ];
  const header = "%PDF-1.4\n";
  let cursor = header.length;
  const xref = ["xref\n0 9\n0000000000 65535 f \n"];
  for (const o of objs) {
    xref.push(`${String(cursor).padStart(10, "0")} 00000 n \n`);
    cursor += o.length;
  }
  const trailer = `trailer\n<< /Size 9 /Root 1 0 R /Info 8 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;
  return Buffer.from(header + objs.join("") + xref.join("") + trailer, "latin1");
}

export function buildBrokenPdfBuffer() {
  const streamText = "BT /F1 12 Tf 72 720 Td (Invoice #INV-2026-991 Total Due: $1,840.00) Tj 0 -18 Td (Payable to gewenbo.eth on Base USDC) Tj ET";
  const deflated = zlib.deflateSync(Buffer.from(streamText, "latin1"));
  const prefix =
    "%PDF-1.4\n" +
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n" +
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n" +
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n" +
    `4 0 obj\n<< /Length ${deflated.length} /Filter /FlateDecode >>\nstream\n`;
  const suffix = "\nendstream\nendobj\nxref\n0 5\nstartxref\n999999\n"; // Intentionally corrupt startxref & missing %%EOF
  return Buffer.concat([Buffer.from(prefix, "latin1"), deflated, Buffer.from(suffix, "latin1")]);
}

// --- SSRF-Safe Public URL Fetcher & Validation ---

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  const low = ip.toLowerCase();
  if (low === "::" || low === "::1" || low.startsWith("fe80:") || low.startsWith("fc") || low.startsWith("fd")) return true;
  if (low.startsWith("::ffff:")) return isPrivateIp(low.slice(7));
  return false;
}

export function validateDocInput(params = {}) {
  if (params.sample === true || params.sample === "true") return { ok: true };
  if (params.base64) {
    if (typeof params.base64 !== "string" || params.base64.length > 3_600_000) {
      return { ok: false, error: "base64 payload must be a string <= 3.6M chars (~2.5MB decoded)" };
    }
    return { ok: true };
  }
  if (params.url) {
    try {
      const u = new URL(String(params.url));
      if (u.protocol !== "https:" && u.protocol !== "http:") {
        return { ok: false, error: "url must use https:// or http://" };
      }
      const host = u.hostname.toLowerCase();
      if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || (net.isIP(host) && isPrivateIp(host))) {
        return { ok: false, error: "Private, loopback, or internal hostnames are blocked" };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "Invalid url format" };
    }
  }
  return { ok: false, error: "Provide base64, public url, or sample=true" };
}

export async function fetchSafePublicBytes(rawUrl, depth = 0) {
  if (depth > 2) throw new Error("Too many redirects");
  const u = new URL(rawUrl);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Unsupported URL protocol");
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Blocked internal hostname");
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Blocked private IP address");
  } else {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new Error("DNS resolved to blocked private/loopback IP");
    }
  }
  const resp = await fetch(u.toString(), {
    method: "GET",
    redirect: "manual",
    headers: { "User-Agent": "DocPulse-x402/1.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (resp.status >= 300 && resp.status < 400) {
    const loc = resp.headers.get("location");
    if (!loc) throw new Error(`Redirect (${resp.status}) missing location`);
    return fetchSafePublicBytes(new URL(loc, u).toString(), depth + 1);
  }
  if (!resp.ok) throw new Error(`Upstream returned HTTP ${resp.status}`);
  const arr = await resp.arrayBuffer();
  if (arr.byteLength > MAX_BYTES) throw new Error(`Remote file exceeds ${MAX_BYTES} bytes limit`);
  return Buffer.from(arr);
}

export async function resolveInputBuffer(params, fallbackFn) {
  if (params?.sample === true || params?.sample === "true" || (!params?.base64 && !params?.url)) {
    return { buffer: fallbackFn(), source: "calibrated-sample" };
  }
  if (params.base64) {
    const clean = String(params.base64).replace(/^data:[^;]+;base64,/, "").trim();
    const buffer = Buffer.from(clean, "base64");
    if (buffer.length > MAX_BYTES) throw new Error(`Decoded payload exceeds ${MAX_BYTES} bytes limit`);
    return { buffer, source: "base64" };
  }
  const buffer = await fetchSafePublicBytes(String(params.url));
  return { buffer, source: String(params.url) };
}

export async function runExtractTables(params = {}) {
  const fmt = String(params.format || "auto").toLowerCase();
  const fallback = fmt === "xlsx" ? buildSampleXlsxBuffer : buildSampleDocxBuffer;
  const { buffer, source } = await resolveInputBuffer(params, fallback);
  const extracted = extractDocumentTables(buffer, {
    format: fmt,
    includeCsv: params.includeCsv !== false,
  });
  return {
    ok: true,
    source,
    bytes: buffer.length,
    ...extracted,
  };
}

export async function runInspectPdfForms(params = {}) {
  const { buffer, source } = await resolveInputBuffer(params, buildSampleAcroFormPdfBuffer);
  const inspected = inspectPdfForms(buffer);
  return {
    ok: true,
    source,
    bytes: buffer.length,
    ...inspected,
  };
}

export async function runRepairPdf(params = {}) {
  const { buffer, source } = await resolveInputBuffer(params, buildBrokenPdfBuffer);
  const repaired = repairPdfDocument(buffer, {
    repair: params.repair !== false,
    extractText: params.extractText !== false,
  });
  return {
    ok: true,
    source,
    ...repaired,
  };
}

export function getSampleTables() {
  return {
    ok: true,
    source: "calibrated-sample",
    ...extractDocumentTables(buildSampleDocxBuffer(), { format: "docx", includeCsv: true }),
  };
}

export function getSampleForms() {
  return {
    ok: true,
    source: "calibrated-sample",
    ...inspectPdfForms(buildSampleAcroFormPdfBuffer()),
  };
}

export function getSampleRepair() {
  return {
    ok: true,
    source: "calibrated-sample",
    ...repairPdfDocument(buildBrokenPdfBuffer(), { repair: true, extractText: true }),
  };
}
