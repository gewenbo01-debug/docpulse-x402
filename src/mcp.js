/**
 * Streamable HTTP & stdio MCP Server for DocPulse x402.
 */

import {
  CANONICAL_URL,
  PRICING,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import {
  getSampleForms,
  getSampleRepair,
  getSampleTables,
  runExtractTables,
  runInspectPdfForms,
  runRepairPdf,
  validateDocInput,
} from "./docEngine.js";
import { buildPaymentRequiredBody, extractPaymentHeader, verifyAndSettleX402 } from "./x402.js";

const TOOL_LIST = [
  {
    name: "extract_docx_xlsx_tables",
    description:
      "Extract structured tables from Microsoft Word (.docx) and Excel (.xlsx) files into typed JSON rows, CSV, and Markdown (pass base64, public url, or sample=true).",
    annotations: {
      title: "DOCX & XLSX Table Extractor",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        format: { type: "string", enum: ["auto", "docx", "xlsx"], description: "Document format (default auto)" },
        base64: { type: "string", maxLength: 3600000, description: "Base64-encoded .docx or .xlsx file" },
        url: { type: "string", format: "uri", maxLength: 1024, description: "Public HTTPS URL of .docx or .xlsx file" },
        includeCsv: { type: "boolean", description: "Include CSV output alongside JSON rows (default true)" },
        sample: { type: "boolean", description: "Run on calibrated built-in sample document" },
      },
    },
  },
  {
    name: "inspect_pdf_acroform",
    description:
      "Inspect fillable PDF AcroForm fields (names, types Tx/Btn/Ch/Sig, current values, dropdown options, required/readonly flags & fill template).",
    annotations: {
      title: "PDF AcroForm Field Inspector",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        base64: { type: "string", maxLength: 3600000, description: "Base64-encoded PDF document" },
        url: { type: "string", format: "uri", maxLength: 1024, description: "Public HTTPS URL of PDF document" },
        sample: { type: "boolean", description: "Run on calibrated built-in AcroForm PDF sample" },
      },
    },
  },
  {
    name: "repair_pdf_xref",
    description:
      "Diagnose broken or truncated PDFs (missing %%EOF, corrupt startxref, broken xref), rebuild a valid byte-accurate XRef table & recover readable text.",
    annotations: {
      title: "Malformed PDF XRef Repair & Recovery",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        base64: { type: "string", maxLength: 3600000, description: "Base64-encoded PDF document" },
        url: { type: "string", format: "uri", maxLength: 1024, description: "Public HTTPS URL of PDF document" },
        repair: { type: "boolean", description: "Emit repairedPdfBase64 (default true)" },
        extractText: { type: "boolean", description: "Recover readable Tj/TJ text from FlateDecode streams (default true)" },
        sample: { type: "boolean", description: "Run on calibrated built-in broken PDF sample" },
      },
    },
  },
  {
    name: "get_docpulse_health",
    description: "Check DocPulse x402 pure-Node parser status, limits, and x402 endpoint pricing.",
    annotations: {
      title: "DocPulse Service Health",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "preview_docpulse_sample",
    description: "Return calibrated offline samples for DOCX/XLSX table extraction, PDF AcroForm inspection, or malformed PDF XRef repair.",
    annotations: {
      title: "DocPulse Sample Preview",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        mode: { type: "string", enum: ["tables", "forms", "repair"], description: "Sample dataset to return" },
      },
    },
  },
  {
    name: "get_docpulse_pricing",
    description: "Return Base USDC x402 per-call pricing and $19 5-chain self-hosted DocPulse Document & PDF Kit details.",
    annotations: {
      title: "DocPulse Pricing & Kit Info",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
];

export const MCP_TOOLS = TOOL_LIST;

function jsonContent(obj) {
  return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] };
}

export async function handleMcpRequest(rpc, { baseUrl = CANONICAL_URL, headers = {} } = {}) {
  if (!rpc || typeof rpc !== "object") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC request" } };
  }
  const { id, method, params } = rpc;
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: { name: SERVICE_ID, version: SERVICE_VERSION },
      },
    };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOL_LIST } };
  }
  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};
    try {
      if (toolName === "get_docpulse_health") {
        return {
          jsonrpc: "2.0",
          id,
          result: jsonContent({
            ok: true,
            service: SERVICE_ID,
            name: SERVICE_NAME,
            version: SERVICE_VERSION,
            canonicalUrl: CANONICAL_URL,
            runtime: "pure-node-zero-dep",
            maxPayloadBytes: 2500000,
          }),
        };
      }
      if (toolName === "preview_docpulse_sample") {
        const mode = String(args.mode || "tables");
        const data = mode === "forms" ? getSampleForms() : mode === "repair" ? getSampleRepair() : getSampleTables();
        return { jsonrpc: "2.0", id, result: jsonContent(data) };
      }
      if (toolName === "get_docpulse_pricing") {
        return {
          jsonrpc: "2.0",
          id,
          result: jsonContent({
            service: SERVICE_NAME,
            network: "eip155:8453",
            endpoints: [
              { path: "/api/doc/extract-tables", usd: 0.002 },
              { path: "/api/doc/pdf-forms", usd: 0.002 },
              { path: "/api/doc/pdf-repair", usd: 0.003 },
            ],
            selfHostedKitUsd: PRICING.kitUsd,
            url: `${baseUrl}/#kit`,
          }),
        };
      }

      const paymentPayload = extractPaymentHeader(headers);

      if (toolName === "extract_docx_xlsx_tables") {
        if (args.sample === true || (!args.base64 && !args.url)) {
          return { jsonrpc: "2.0", id, result: jsonContent(await runExtractTables({ ...args, sample: true })) };
        }
        const chk = validateDocInput(args);
        if (!chk.ok) return { jsonrpc: "2.0", id, result: { isError: true, ...jsonContent({ error: chk.error }) } };
        if (paymentPayload) {
          const settled = await verifyAndSettleX402({
            paymentPayload,
            amountAtomic: PRICING.tablesAtomic,
            resourceUrl: `${baseUrl}/api/doc/extract-tables`,
            description: "DOCX & XLSX structured table extraction ($0.002 Base USDC)",
          });
          if (!settled.ok) {
            return {
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                ...jsonContent(
                  buildPaymentRequiredBody({
                    amountAtomic: PRICING.tablesAtomic,
                    resourceUrl: `${baseUrl}/api/doc/extract-tables`,
                    description: "DOCX & XLSX structured table extraction ($0.002 Base USDC)",
                  })
                ),
              },
            };
          }
        }
        return { jsonrpc: "2.0", id, result: jsonContent(await runExtractTables(args)) };
      }

      if (toolName === "inspect_pdf_acroform") {
        if (args.sample === true || (!args.base64 && !args.url)) {
          return { jsonrpc: "2.0", id, result: jsonContent(getSampleForms()) };
        }
        const chk = validateDocInput(args);
        if (!chk.ok) return { jsonrpc: "2.0", id, result: { isError: true, ...jsonContent({ error: chk.error }) } };
        if (paymentPayload) {
          const settled = await verifyAndSettleX402({
            paymentPayload,
            amountAtomic: PRICING.formsAtomic,
            resourceUrl: `${baseUrl}/api/doc/pdf-forms`,
            description: "PDF AcroForm field inspection ($0.002 Base USDC)",
          });
          if (!settled.ok) {
            return {
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                ...jsonContent(
                  buildPaymentRequiredBody({
                    amountAtomic: PRICING.formsAtomic,
                    resourceUrl: `${baseUrl}/api/doc/pdf-forms`,
                    description: "PDF AcroForm field inspection ($0.002 Base USDC)",
                  })
                ),
              },
            };
          }
        }
        return { jsonrpc: "2.0", id, result: jsonContent(await runInspectPdfForms(args)) };
      }

      if (toolName === "repair_pdf_xref") {
        if (args.sample === true || (!args.base64 && !args.url)) {
          return { jsonrpc: "2.0", id, result: jsonContent(getSampleRepair()) };
        }
        const chk = validateDocInput(args);
        if (!chk.ok) return { jsonrpc: "2.0", id, result: { isError: true, ...jsonContent({ error: chk.error }) } };
        if (paymentPayload) {
          const settled = await verifyAndSettleX402({
            paymentPayload,
            amountAtomic: PRICING.repairAtomic,
            resourceUrl: `${baseUrl}/api/doc/pdf-repair`,
            description: "Malformed PDF XRef repair & text recovery ($0.003 Base USDC)",
          });
          if (!settled.ok) {
            return {
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                ...jsonContent(
                  buildPaymentRequiredBody({
                    amountAtomic: PRICING.repairAtomic,
                    resourceUrl: `${baseUrl}/api/doc/pdf-repair`,
                    description: "Malformed PDF XRef repair & text recovery ($0.003 Base USDC)",
                  })
                ),
              },
            };
          }
        }
        return { jsonrpc: "2.0", id, result: jsonContent(await runRepairPdf(args)) };
      }

      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
    } catch (err) {
      return { jsonrpc: "2.0", id, result: { isError: true, ...jsonContent({ error: err?.message || "Tool execution failed" }) } };
    }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}
