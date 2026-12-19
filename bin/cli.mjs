#!/usr/bin/env node
import fs from "node:fs";
import readline from "node:readline";
import { handleMcpRequest } from "../src/mcp.js";
import {
  getSampleForms,
  getSampleRepair,
  getSampleTables,
  runExtractTables,
  runInspectPdfForms,
  runRepairPdf,
} from "../src/docEngine.js";

const args = process.argv.slice(2);

function getArg(flag, fallback = null) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith("--")) return args[idx + 1];
  return fallback;
}

if (args.includes("--stdio")) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const rpc = JSON.parse(trimmed);
      const reply = await handleMcpRequest(rpc);
      if (reply !== null) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } })}\n`
      );
    }
  });
} else if (args.includes("--tables")) {
  const file = getArg("--tables");
  if (!file || args.includes("--sample")) {
    console.log(JSON.stringify(getSampleTables(), null, 2));
  } else {
    const b64 = fs.readFileSync(file).toString("base64");
    console.log(JSON.stringify(await runExtractTables({ base64: b64, format: getArg("--format", "auto") }), null, 2));
  }
} else if (args.includes("--forms")) {
  const file = getArg("--forms");
  if (!file || args.includes("--sample")) {
    console.log(JSON.stringify(getSampleForms(), null, 2));
  } else {
    const b64 = fs.readFileSync(file).toString("base64");
    console.log(JSON.stringify(await runInspectPdfForms({ base64: b64 }), null, 2));
  }
} else if (args.includes("--repair")) {
  const file = getArg("--repair");
  if (!file || args.includes("--sample")) {
    console.log(JSON.stringify(getSampleRepair(), null, 2));
  } else {
    const b64 = fs.readFileSync(file).toString("base64");
    console.log(JSON.stringify(await runRepairPdf({ base64: b64 }), null, 2));
  }
} else {
  console.log(`DocPulse x402 CLI (https://doc.psyverse.fun)
Usage:
  docpulse-x402 --stdio
  docpulse-x402 --tables [file.docx|file.xlsx|--sample]
  docpulse-x402 --forms [form.pdf|--sample]
  docpulse-x402 --repair [broken.pdf|--sample]`);
}
