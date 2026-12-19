import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { EVM_PAYMENT_CHAINS, PAY_TO_ADDRESS } from "../src/config.js";
import {
  buildBrokenPdfBuffer,
  buildSampleAcroFormPdfBuffer,
  buildSampleDocxBuffer,
  buildSampleXlsxBuffer,
  extractDocumentTables,
  inspectPdfForms,
  repairPdfDocument,
  validateDocInput,
} from "../src/docEngine.js";
import { routeRequest } from "../src/router.js";
import {
  buildSampleZipBuffer,
  buildZipBuffer,
  evaluateTransferReceipt,
  signKitToken,
  verifyKitToken,
} from "../src/txVerifier.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

test("Pure-Node DOCX, XLSX, PDF AcroForm & broken PDF XRef repair engines work deterministically", () => {
  const docx = extractDocumentTables(buildSampleDocxBuffer(), { format: "docx" });
  assert.equal(docx.format, "docx");
  assert.equal(docx.tableCount, 2);
  assert.equal(docx.tables[0].rows[0].SKU, "GPU-H200");
  assert.equal(docx.tables[0].rows[0].Qty, 4);
  assert.equal(docx.tables[0].rows[1].UnitUSD, 340.5);
  assert.ok(docx.tables[0].csv.includes("GPU-H200"));
  assert.ok(docx.tables[0].markdown.includes("| SKU | Item |"));

  const xlsx = extractDocumentTables(buildSampleXlsxBuffer(), { format: "xlsx" });
  assert.equal(xlsx.format, "xlsx");
  assert.equal(xlsx.sheetCount, 1);
  assert.equal(xlsx.sheets[0].sheetName, "Q4_Ledger");
  assert.equal(xlsx.sheets[0].rows[0].Account, "Base Treasury");
  assert.equal(xlsx.sheets[0].rows[0].AmountUSD, 4820.5);
  assert.equal(xlsx.sheets[0].rows[1].Chain, "Arbitrum");

  const forms = inspectPdfForms(buildSampleAcroFormPdfBuffer());
  assert.equal(forms.hasAcroForm, true);
  assert.equal(forms.fieldCount, 3);
  assert.equal(forms.fields[0].name, "vendor_legal_name");
  assert.equal(forms.fields[0].flags.required, true);
  assert.deepEqual(forms.fields[1].options, ["Base USDC", "Arbitrum USDT", "PayPal"]);
  assert.equal(forms.fillTemplate.w9_certified, "Yes");

  const repaired = repairPdfDocument(buildBrokenPdfBuffer(), { repair: true, extractText: true });
  assert.equal(repaired.status, "REPAIRED");
  assert.ok(repaired.defectCount >= 2);
  assert.ok(repaired.recoveredTextLines.some((l) => l.includes("INV-2026-991")));
  assert.ok(repaired.repairedPdfBase64);

  // Verify repaired PDF passes our own structural check cleanly
  const repairedBuf = Buffer.from(repaired.repairedPdfBase64, "base64");
  const recheck = repairPdfDocument(repairedBuf, { repair: false, extractText: true });
  assert.equal(recheck.defectCount, 0);
  assert.equal(recheck.status, "HEALTHY");

  // Pre-settlement SSRF & validation checks
  assert.equal(validateDocInput({ url: "http://127.0.0.1:8080/secret.pdf" }).ok, false);
  assert.equal(validateDocInput({ url: "https://localhost/internal.docx" }).ok, false);
  assert.equal(validateDocInput({}).ok, false);
  assert.equal(validateDocInput({ sample: true }).ok, true);
});

test("txVerifier ZIP integrity, HMAC tokens, and Arbitrum USDT receipt evaluation work", () => {
  const zip = buildZipBuffer();
  const sampleZip = buildSampleZipBuffer();
  assert.ok(zip.length > 2000);
  assert.ok(sampleZip.length > 300);

  const testRes = execFileSync(
    "python3",
    [
      "-c",
      "import io, sys, zipfile; z = zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; print(len(z.namelist()))",
    ],
    { input: zip }
  )
    .toString()
    .trim();
  assert.equal(Number(testRes), 8);

  const tok = signKitToken({ txHash: "0x" + "b".repeat(64), chain: "arbitrum", symbol: "USDT", amountUsd: 19 });
  assert.equal(verifyKitToken(tok).valid, true);
  assert.equal(verifyKitToken(tok + "bad").valid, false);

  const arbUsdt = EVM_PAYMENT_CHAINS.arbitrum.tokens.USDT.address;
  const paddedPayTo = "0x000000000000000000000000" + PAY_TO_ADDRESS.slice(2).toLowerCase();
  const receipt = {
    status: "0x1",
    logs: [
      {
        address: arbUsdt,
        topics: [
          "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
          "0x0000000000000000000000001111111111111111111111111111111111111111",
          paddedPayTo,
        ],
        data: "0x000000000000000000000000000000000000000000000000000000000121eac0", // 19,000,000
      },
    ],
  };
  const verdict = evaluateTransferReceipt({ receipt, chainKey: "arbitrum", minUsd: 19 });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.symbol, "USDT");
  assert.equal(verdict.amountUsd, 19);
});

test("HTTP server routes return 200/402, discovery metadata, and MCP tools cleanly", async () => {
  const srv = http.createServer((req, res) => routeRequest(req, res));
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    for (const p of [
      "/",
      "/api/health",
      "/api/sample/tables",
      "/api/sample/forms",
      "/api/sample/repair",
      "/api/kit-manifest",
      "/api/sample-kit",
      "/.well-known/x402.json",
      "/.well-known/mcp.json",
      "/openapi.json",
      "/llms.txt",
      "/sitemap.xml",
      "/robots.txt",
      "/badge.svg?mode=docx",
      "/report?mode=repair",
      "/guides/extract-docx-tables-to-json-csv-without-python",
    ]) {
      const res = await fetch(`${base}${p}`);
      assert.equal(res.status, 200, `Expected 200 on ${p}, got ${res.status}`);
    }

    const headHome = await fetch(`${base}/`, { method: "HEAD" });
    assert.equal(headHome.status, 200);

    for (const paid of ["/api/doc/extract-tables", "/api/doc/pdf-forms", "/api/doc/pdf-repair"]) {
      const res = await fetch(`${base}${paid}`, { method: "POST", body: "{}" });
      assert.equal(res.status, 402, `Expected 402 on ${paid}`);
      assert.ok(res.headers.get("payment-required"), `Missing PAYMENT-REQUIRED on ${paid}`);
      assert.ok(res.headers.get("access-control-expose-headers")?.includes("PAYMENT-REQUIRED"));
    }

    const prevRes = await fetch(`${base}/api/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "repair" }),
    });
    assert.equal(prevRes.status, 200);
    const prevJson = await prevRes.json();
    assert.equal(prevJson.status, "REPAIRED");

    const mcpRes = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(mcpRes.status, 200);
    const mcpJson = await mcpRes.json();
    assert.equal(mcpJson.result.tools.length, 6);
    assert.ok(mcpJson.result.tools.every((t) => t.annotations?.readOnlyHint === true));
  } finally {
    srv.close();
  }
});

test("stdio MCP CLI responds to initialize and tools/list", async () => {
  const child = spawn("node", [path.join(PROJECT_ROOT, "bin/cli.mjs"), "--stdio"], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => {
    out += d.toString("utf8");
  });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) + "\n");
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) + "\n");
  child.stdin.end();
  await new Promise((resolve) => child.on("close", resolve));
  const lines = out.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].result.serverInfo.name, "docpulse-x402");
  assert.equal(lines[1].result.tools.length, 6);
});
