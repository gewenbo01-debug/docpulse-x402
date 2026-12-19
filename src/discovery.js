/**
 * Discovery descriptors for DocPulse x402:
 * /.well-known/x402.json, /.well-known/mcp.json, /openapi.json, /llms.txt
 */

import {
  BASE_USDC_ADDRESS,
  CANONICAL_URL,
  GITHUB_REPO_URL,
  HUB_URL,
  PAYMENT_PORTAL,
  PAY_TO_ADDRESS,
  PRICING,
  SAMPLE_DOCS,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import { getSampleForms, getSampleRepair, getSampleTables } from "./docEngine.js";

function buildAccept(amountAtomic, description, resourceUrl) {
  return [
    {
      scheme: "exact",
      network: "eip155:8453",
      amount: String(amountAtomic),
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      maxTimeoutSeconds: 120,
      extra: {
        name: "USD Coin",
        version: "2",
        resource: resourceUrl,
        description,
      },
    },
  ];
}

export function buildX402Catalog(baseUrl = CANONICAL_URL) {
  const endpoints = [
    {
      method: "POST",
      url: `${baseUrl}/api/doc/extract-tables`,
      pricing: "$0.002 USDC (Base)",
      description:
        "Extract structured tables from Microsoft Word (.docx) and Excel (.xlsx) files into typed JSON rows, CSV & Markdown ($0.002 Base USDC)",
      accepts: buildAccept(
        PRICING.tablesAtomic,
        "DOCX & XLSX structured table extraction to JSON/CSV/Markdown ($0.002 Base USDC)",
        `${baseUrl}/api/doc/extract-tables`
      ),
    },
    {
      method: "POST",
      url: `${baseUrl}/api/doc/pdf-forms`,
      pricing: "$0.002 USDC (Base)",
      description:
        "Inspect fillable PDF AcroForm fields (names, types Tx/Btn/Ch/Sig, current values, dropdown options & required flags) ($0.002 Base USDC)",
      accepts: buildAccept(
        PRICING.formsAtomic,
        "PDF AcroForm field & dropdown options inspector ($0.002 Base USDC)",
        `${baseUrl}/api/doc/pdf-forms`
      ),
    },
    {
      method: "POST",
      url: `${baseUrl}/api/doc/pdf-repair`,
      pricing: "$0.003 USDC (Base)",
      description:
        "Diagnose malformed or truncated PDFs, rebuild byte-accurate XRef tables & trailer, and recover FlateDecode readable text ($0.003 Base USDC)",
      accepts: buildAccept(
        PRICING.repairAtomic,
        "Malformed PDF XRef table repair & text recovery ($0.003 Base USDC)",
        `${baseUrl}/api/doc/pdf-repair`
      ),
    },
  ];

  return {
    version: "x402/2",
    x402Version: 2,
    service: `${SERVICE_NAME} — Pure-Node DOCX/XLSX Table Extractor, PDF AcroForm Inspector & PDF XRef Repair`,
    payTo: PAY_TO_ADDRESS,
    network: "eip155:8453",
    sampleUrl: `${baseUrl}/api/sample/tables`,
    resources: [
      `${baseUrl}/api/doc/extract-tables`,
      `${baseUrl}/api/doc/pdf-forms`,
      `${baseUrl}/api/doc/pdf-repair`,
    ],
    accepts: endpoints[0].accepts,
    endpoints,
    discovery: {
      mcp: `${baseUrl}/mcp`,
      mcpManifest: `${baseUrl}/.well-known/mcp.json`,
      openapi: `${baseUrl}/openapi.json`,
      llms: `${baseUrl}/llms.txt`,
    },
    hub: HUB_URL,
  };
}

export function buildMcpManifest(baseUrl = CANONICAL_URL) {
  return {
    name: SERVICE_ID,
    displayName: SERVICE_NAME,
    version: SERVICE_VERSION,
    description:
      "Zero-dependency pure-Node DOCX & XLSX table extraction, PDF AcroForm field inspection, and malformed PDF XRef repair API.",
    url: baseUrl,
    remotes: [{ type: "streamable-http", url: `${baseUrl}/mcp` }],
    x402: {
      network: "eip155:8453",
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      endpoints: [
        { path: "/api/doc/extract-tables", method: "POST", priceUsd: "0.002", amountAtomic: PRICING.tablesAtomic },
        { path: "/api/doc/pdf-forms", method: "POST", priceUsd: "0.002", amountAtomic: PRICING.formsAtomic },
        { path: "/api/doc/pdf-repair", method: "POST", priceUsd: "0.003", amountAtomic: PRICING.repairAtomic },
      ],
    },
    repository: GITHUB_REPO_URL,
  };
}

export function buildOpenApiSpec(baseUrl = CANONICAL_URL) {
  const sampleTables = getSampleTables();
  const sampleForms = getSampleForms();
  const sampleRepair = getSampleRepair();
  return {
    openapi: "3.1.0",
    info: {
      title: SERVICE_NAME,
      version: SERVICE_VERSION,
      description:
        "Zero-dependency pure-Node DOCX & XLSX table extraction, PDF AcroForm field inspection, and malformed PDF XRef repair & text recovery.",
      contact: {
        name: "Psyverse",
        url: PAYMENT_PORTAL,
      },
      "x-guidance": `1. Test FREE /api/health, /api/sample/tables, /api/sample/forms, /api/sample/repair, or /mcp first. 2. Paid x402 routes require EIP-3009 USDC on Base (eip155:8453) to ${PAY_TO_ADDRESS} via PAYMENT-SIGNATURE ($0.002-$0.003). 3. Unlock the $19 DocPulse Document & PDF Kit ZIP via POST /api/verify-tx.`,
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/health": {
        get: {
          operationId: "getHealth",
          summary: "Service health and endpoint pricing",
          security: [],
          responses: { "200": { description: "Healthy service status JSON" } },
        },
      },
      "/api/sample/tables": {
        get: {
          operationId: "getSampleTables",
          summary: "Deterministic offline DOCX table extraction sample",
          security: [],
          responses: { "200": { description: "Sample DOCX tables JSON", content: { "application/json": { example: sampleTables } } } },
        },
      },
      "/api/sample/forms": {
        get: {
          operationId: "getSampleForms",
          summary: "Deterministic offline PDF AcroForm field inspection sample",
          security: [],
          responses: { "200": { description: "Sample AcroForm JSON", content: { "application/json": { example: sampleForms } } } },
        },
      },
      "/api/sample/repair": {
        get: {
          operationId: "getSampleRepair",
          summary: "Deterministic offline malformed PDF XRef repair & text recovery sample",
          security: [],
          responses: { "200": { description: "Sample PDF repair JSON", content: { "application/json": { example: sampleRepair } } } },
        },
      },
      "/api/doc/extract-tables": {
        post: {
          operationId: "extractDocumentTables",
          summary: "Extract structured tables from DOCX or XLSX into JSON rows, CSV & Markdown ($0.002 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.002", currency: "USD" },
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    format: { type: "string", enum: ["auto", "docx", "xlsx"], default: "auto" },
                    base64: { type: "string", description: "Base64-encoded .docx or .xlsx file" },
                    url: { type: "string", description: "Public HTTPS URL of .docx or .xlsx file" },
                    includeCsv: { type: "boolean", default: true },
                    sample: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Extracted structured tables JSON", content: { "application/json": { example: sampleTables } } },
            "402": { description: "x402 Payment Required ($0.002 USDC Base)" },
          },
        },
      },
      "/api/doc/pdf-forms": {
        post: {
          operationId: "inspectPdfForms",
          summary: "Inspect fillable PDF AcroForm fields, dropdown options, checkboxes & values ($0.002 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.002", currency: "USD" },
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    base64: { type: "string", description: "Base64-encoded PDF file" },
                    url: { type: "string", description: "Public HTTPS URL of PDF file" },
                    sample: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "AcroForm field inspection JSON", content: { "application/json": { example: sampleForms } } },
            "402": { description: "x402 Payment Required ($0.002 USDC Base)" },
          },
        },
      },
      "/api/doc/pdf-repair": {
        post: {
          operationId: "repairPdfDocument",
          summary: "Diagnose malformed PDF defects, rebuild valid XRef tables & recover readable text ($0.003 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.003", currency: "USD" },
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    base64: { type: "string", description: "Base64-encoded broken or truncated PDF" },
                    url: { type: "string", description: "Public HTTPS URL of PDF file" },
                    repair: { type: "boolean", default: true },
                    extractText: { type: "boolean", default: true },
                    sample: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "PDF XRef repair & text recovery JSON", content: { "application/json": { example: sampleRepair } } },
            "402": { description: "x402 Payment Required ($0.003 USDC Base)" },
          },
        },
      },
      "/mcp": {
        post: {
          operationId: "callMcp",
          summary: "Streamable HTTP MCP endpoint",
          security: [],
          responses: { "200": { description: "JSON-RPC 2.0 MCP response" } },
        },
      },
    },
  };
}

export function buildLlmsTxt(baseUrl = CANONICAL_URL) {
  return `# ${SERVICE_NAME}
> Zero-dependency pure-Node DOCX & XLSX table extraction, PDF AcroForm field inspection, and malformed PDF XRef repair & text recovery via Base USDC x402 & MCP.

## Base URL
${baseUrl}

## Free Endpoints
- GET ${baseUrl}/api/health
- GET ${baseUrl}/api/sample/tables
- GET ${baseUrl}/api/sample/forms
- GET ${baseUrl}/api/sample/repair
- GET ${baseUrl}/api/sample-kit
- POST ${baseUrl}/mcp (Streamable HTTP MCP, 6 read-only tools)

## Paid x402 Endpoints (Base USDC eip155:8453 -> ${PAY_TO_ADDRESS})
- POST/GET ${baseUrl}/api/doc/extract-tables ($0.002 USDC) — DOCX & XLSX table extractor -> JSON, CSV, Markdown
- POST/GET ${baseUrl}/api/doc/pdf-forms ($0.002 USDC) — Fillable PDF AcroForm field & option inspector
- POST/GET ${baseUrl}/api/doc/pdf-repair ($0.003 USDC) — Malformed PDF XRef table repair & text recovery

## Self-Hosted Document & PDF Kit ($19 USDC/USDT on Base/Arbitrum/Optimism/Polygon/Ethereum or PayPal)
- POST ${baseUrl}/api/verify-tx {"chain":"base","txHash":"0x..."}
- Bundle Hub ($59): ${HUB_URL}
- Samples: ${SAMPLE_DOCS.map((s) => s.mode).join(", ")}
`;
}
