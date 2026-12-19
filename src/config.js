/**
 * Core configuration for DocPulse x402
 * (Zero-Dependency Pure-Node DOCX/XLSX Table Extractor, PDF AcroForm Inspector & Malformed PDF XRef Repair Engine).
 */

export const SERVICE_ID = "docpulse-x402";
export const SERVICE_NAME = "DocPulse x402";
export const SERVICE_VERSION = "1.0.0";
export const CANONICAL_URL = "https://doc.psyverse.fun";
export const GITHUB_REPO_URL = "https://github.com/gewenbo01-debug/docpulse-x402";
export const GLAMA_CONNECTOR_URL =
  "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/docpulse-x402";
export const GLAMA_BADGE_URL =
  "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/docpulse-x402/badges/score.svg";
export const HUB_URL = "https://sovereign-ai.psyverse.fun";

export const PAY_TO_ADDRESS = "0x240C74A953Fc04Fe8cD713c68b53e94d9b449F8C";
export const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || "https://facilitator.payai.network";
export const PAYMENT_PORTAL = "https://psyverse.fun/payment";
export const PAYPAL_URL = "https://paypal.me/gewenbo888/19";

export const LICENSE_SIGNING_SECRET =
  process.env.DOCPULSE_LICENSE_SECRET || "docpulse-x402-document-secret-2026";

export const PRICING = {
  tablesAtomic: "2000", // $0.002 USDC on Base
  formsAtomic: "2000", // $0.002 USDC on Base
  repairAtomic: "3000", // $0.003 USDC on Base
  kitUsd: 19,
  kitAtomic: 19_000_000,
};

export const SAMPLE_DOCS = [
  { mode: "docx", label: "DOCX · Multi-Table Purchase Order & SLA Schedule" },
  { mode: "xlsx", label: "XLSX · Multi-Sheet Q4 Ledger & FX Allocation" },
  { mode: "forms", label: "PDF · Fillable AcroForm W-9 / Vendor Onboarding" },
  { mode: "repair", label: "PDF · Broken XRef & Truncated EOF Recovery" },
];

export const EVM_PAYMENT_CHAINS = {
  base: {
    name: "Base Mainnet",
    chainId: 8453,
    rpcUrl: "https://mainnet.base.org",
    rpcUrls: ["https://mainnet.base.org", "https://base-rpc.publicnode.com", "https://1rpc.io/base"],
    tokens: { USDC: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 } },
    explorer: "https://basescan.org/tx/",
  },
  arbitrum: {
    name: "Arbitrum One",
    chainId: 42161,
    rpcUrl: "https://arb1.arbitrum.io/rpc",
    rpcUrls: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com", "https://1rpc.io/arb"],
    tokens: {
      USDC: { address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
      USDT: { address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
    },
    explorer: "https://arbiscan.io/tx/",
  },
  optimism: {
    name: "Optimism",
    chainId: 10,
    rpcUrl: "https://mainnet.optimism.io",
    rpcUrls: ["https://mainnet.optimism.io", "https://optimism-rpc.publicnode.com", "https://1rpc.io/op"],
    tokens: {
      USDC: { address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", decimals: 6 },
      USDT: { address: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", decimals: 6 },
    },
    explorer: "https://optimistic.etherscan.io/tx/",
  },
  polygon: {
    name: "Polygon PoS",
    chainId: 137,
    rpcUrl: "https://polygon-bor-rpc.publicnode.com",
    rpcUrls: ["https://polygon-bor-rpc.publicnode.com", "https://1rpc.io/matic", "https://polygon-rpc.com"],
    tokens: {
      USDC: { address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6 },
      USDT: { address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", decimals: 6 },
    },
    explorer: "https://polygonscan.com/tx/",
  },
  ethereum: {
    name: "Ethereum Mainnet",
    chainId: 1,
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    rpcUrls: ["https://ethereum-rpc.publicnode.com", "https://1rpc.io/eth", "https://cloudflare-eth.com"],
    tokens: {
      USDC: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
      USDT: { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
    },
    explorer: "https://etherscan.io/tx/",
  },
};

export const DOC_GUIDES = [
  {
    slug: "extract-docx-tables-to-json-csv-without-python",
    title: "Extract Structured Tables from DOCX & XLSX into JSON Without Heavy SDKs ($0.002)",
    description:
      "Parse Microsoft Word (.docx) OOXML tables and Excel (.xlsx) sheets directly into typed JSON rows, CSV, and Markdown in pure Node.js via x402 & MCP.",
    summary:
      "Commercial document extraction APIs charge $0.05-$0.25 per page and force slow OCR round-trips even for native OOXML files. DocPulse parses ZIP central directories and XML cells deterministically in under 15ms from $0.002 Base USDC with zero Python or LibreOffice runtime.",
    faqs: [
      {
        q: "How does DocPulse extract Word (.docx) tables without LibreOffice or Pandoc?",
        a: "Every .docx file is an OpenXML ZIP container holding word/document.xml. DocPulse inflates the ZIP entries in pure Node.js zlib, walks <w:tbl>, <w:tr>, and <w:tc> nodes, respects horizontal gridSpan merges, and emits normalized header-keyed JSON rows plus RFC 4180 CSV.",
      },
      {
        q: "Does XLSX extraction resolve SharedStrings and column coordinates?",
        a: "Yes. DocPulse parses xl/sharedStrings.xml, xl/workbook.xml, and sheet XML coordinates (such as A1, C4, AA12) so every cell resolves to its real text, number, boolean, or formula value.",
      },
    ],
  },
  {
    slug: "inspect-pdf-acroform-fields-json-api",
    title: "Inspect Fillable PDF AcroForm Fields, Dropdown Options & Checkboxes via API ($0.002)",
    description:
      "Extract PDF AcroForm field names (/T), types (/FT Tx/Btn/Ch/Sig), current values (/V), dropdown choices (/Opt), and required flags (/Ff) in JSON.",
    summary:
      "Workflow agents automating W-9s, KYB onboarding, tax forms, and insurance packets fail silently when they guess PDF field keys. DocPulse inspects raw PDF dictionaries and FlateDecode object streams to return exact field names, option arrays, and a ready-to-fill JSON template.",
    faqs: [
      {
        q: "Which PDF form field types does DocPulse detect?",
        a: "DocPulse identifies Text fields (/FT /Tx), Checkboxes, Radio buttons, and Pushbuttons (/FT /Btn), Choice dropdowns and listboxes (/FT /Ch with /Opt arrays), and Digital Signature fields (/FT /Sig), along with Required and ReadOnly bit flags.",
      },
      {
        q: "Can it read PDFs whose AcroForm objects are inside compressed ObjStm streams?",
        a: "Yes. DocPulse automatically detects /Type /ObjStm streams, inflates FlateDecode buffers via Node zlib, and indexes embedded indirect objects alongside top-level objects.",
      },
    ],
  },
  {
    slug: "repair-malformed-pdf-xref-table-recovery",
    title: "Repair Damaged or Truncated PDF Files by Rebuilding XRef Tables ($0.003)",
    description:
      "Diagnose missing %%EOF markers, corrupted startxref offsets, and broken xref tables; rebuild valid cross-reference tables and recover readable PDF text.",
    summary:
      "Truncated email attachments, broken scanner exports, and corrupted ERP invoices throw fatal XRef errors in standard PDF viewers. DocPulse scans intact indirect objects, detects structural defects, reconstructs byte-accurate xref and trailer offsets, and recovers readable text.",
    faqs: [
      {
        q: "What PDF structural defects can DocPulse repair?",
        a: "DocPulse diagnoses missing %PDF headers, missing %%EOF terminators, incorrect startxref byte offsets, malformed xref tables, and missing trailer /Size or /Root entries, rebuilding a clean standard-compliant xref + trailer block.",
      },
      {
        q: "Can DocPulse recover readable text from FlateDecode streams inside a broken PDF?",
        a: "Yes. When streams use FlateDecode compression, DocPulse inflates each valid object stream and extracts BT/ET Tj and TJ text operators automatically.",
      },
    ],
  },
  {
    slug: "ssrf-safe-document-ingestion-for-ai-agents",
    title: "SSRF-Safe Remote Document Parsing for Autonomous AI Agents",
    description:
      "Accept base64 payloads or public HTTPS document URLs with DNS private-IP blocking, redirect re-validation, and ZIP-bomb decompression caps.",
    summary:
      "Passing unvalidated document URLs or untrusted ZIP/DOCX files to an agent parser risks SSRF metadata leaks and decompression bombs. DocPulse enforces public-IP DNS verification, manual redirect checks, 2.5 MB download limits, and 16 MB ZIP inflation caps.",
    faqs: [
      {
        q: "How does DocPulse prevent ZIP bombs in DOCX/XLSX uploads?",
        a: "Every ZIP central directory entry is checked against a strict 8 MB per-entry ceiling and 16 MB total uncompressed cap before inflation, while rejecting inputs exceeding 512 archive entries.",
      },
    ],
  },
  {
    slug: "self-host-zero-dep-document-kit-nodejs",
    title: "Self-Host Pure-Node DOCX, XLSX & PDF Toolkit Without Chromium or Python",
    description:
      "Bundle zero-dependency ZIP/OOXML parsing, PDF AcroForm inspection, and PDF XRef rebuilding into serverless functions under 100 KB.",
    summary:
      "Heavy document stacks pull in 400 MB headless browsers or native Poppler/LibreOffice binaries that choke AWS Lambda, Vercel, and Aliyun FC cold starts. DocPulse runs entirely on Node 18+ built-ins (node:zlib, node:crypto) with zero npm dependencies.",
    faqs: [
      {
        q: "What is included in the $19 DocPulse Document & PDF Kit ZIP?",
        a: "The $19 kit includes 8 production ES modules: ZIP/OOXML reader & writer, DOCX table extractor, XLSX sheet parser, PDF AcroForm inspector, PDF XRef repair engine, SSRF-safe fetcher, CLI runner, and MCP tool definitions.",
      },
    ],
  },
];
