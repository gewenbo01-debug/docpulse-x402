# DocPulse x402

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-gewenbo01-debug-docpulse-x402-100c9c27/badge.svg)](https://www.tensorblock.co/mcp/servers/github-gewenbo01-debug-docpulse-x402-100c9c27)

Zero-dependency pure-Node Microsoft Word (`.docx`) & Excel (`.xlsx`) table extraction, PDF AcroForm field inspection, and malformed PDF XRef repair & text recovery API via Base USDC x402 & Streamable HTTP/stdio MCP.

## Links
- **Live:** [doc.psyverse.fun](https://doc.psyverse.fun)
- **GitHub:** [github.com/gewenbo01-debug/docpulse-x402](https://github.com/gewenbo01-debug/docpulse-x402)
- **MCP Endpoint:** `https://doc.psyverse.fun/mcp`
- **All-Kit Bundle:** [sovereign-ai.psyverse.fun](https://sovereign-ai.psyverse.fun)

## Paid x402 Endpoints (Base USDC `eip155:8453`)
- `POST/GET /api/doc/extract-tables` (`$0.002`) — DOCX `<w:tbl>` & XLSX sheets -> typed JSON rows, CSV & Markdown
- `POST/GET /api/doc/pdf-forms` (`$0.002`) — PDF `/AcroForm` field names, types, `/Opt` choices, flags & fill template
- `POST/GET /api/doc/pdf-repair` (`$0.003`) — Broken PDF XRef diagnostics, byte-accurate rebuild & FlateDecode text recovery

## CLI / Local MCP
```bash
npx -y github:gewenbo01-debug/docpulse-x402 --stdio
npx -y github:gewenbo01-debug/docpulse-x402 --tables --sample
npx -y github:gewenbo01-debug/docpulse-x402 --forms --sample
npx -y github:gewenbo01-debug/docpulse-x402 --repair --sample
```
