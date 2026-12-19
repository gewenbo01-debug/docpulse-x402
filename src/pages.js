/**
 * Server-rendered DocPulse x402 UI, shareable reports, SVG badges, and SEO guide pages.
 */

import {
  CANONICAL_URL,
  DOC_GUIDES,
  EVM_PAYMENT_CHAINS,
  GITHUB_REPO_URL,
  GLAMA_BADGE_URL,
  GLAMA_CONNECTOR_URL,
  HUB_URL,
  PAYMENT_PORTAL,
  PAYPAL_URL,
  PAY_TO_ADDRESS,
  SAMPLE_DOCS,
  SERVICE_NAME,
} from "./config.js";
import { getKitManifest } from "./txVerifier.js";

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function layoutHtml({ title, description, canonicalUrl, extraHead = "", bodyHtml }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="author" content="Gewenbo" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <link rel="alternate" hreflang="en" href="${esc(canonicalUrl)}" />
  <link rel="alternate" hreflang="x-default" href="${esc(canonicalUrl)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:site_name" content="Psyverse" />
  <meta property="og:type" content="website" />
  <meta property="og:image" content="${CANONICAL_URL}/og.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${CANONICAL_URL}/og.png" />
  <meta name="theme-color" content="#081326" />
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <script defer src="https://dashboard.psyverse.fun/tracker.js"></script>
  ${extraHead}
  <style>
    :root { --bg: #081326; --card: #0f203b; --bd: #1e3a66; --ink: #f8fafc; --muted: #bfdbfe; --accent: #f59e0b; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: radial-gradient(circle at top right, #172e57 0%, var(--bg) 56%); color: var(--ink); line-height: 1.6; }
    a { color: #38bdf8; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 60px 20px 64px; }
    .nav { display: flex; flex-wrap: wrap; gap: 16px; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--bd); padding-bottom: 16px; margin-bottom: 26px; }
    .brand { font-weight: 800; font-size: 1.15rem; color: #fff; display: flex; align-items: center; gap: 8px; }
    .nav-links { display: flex; flex-wrap: wrap; gap: 14px; font-size: 0.9rem; }
    .card { background: var(--card); border: 1px solid var(--bd); border-radius: 14px; padding: 22px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
    h1 { font-size: 2.0rem; line-height: 1.22; margin: 0 0 12px; }
    h2 { font-size: 1.26rem; margin: 0 0 12px; }
    p { color: var(--muted); margin: 0 0 12px; }
    input, select, textarea { width: 100%; padding: 11px 14px; border-radius: 10px; border: 1px solid #274a80; background: #050c1a; color: #fff; font-size: 0.92rem; }
    button, .btn { display: inline-block; cursor: pointer; background: var(--accent); color: #081326; font-weight: 800; border: none; border-radius: 10px; padding: 11px 18px; font-size: 0.94rem; }
    .btn-ghost { background: transparent; border: 1px solid #274a80; color: #dbeafe; }
    .pill { display: inline-block; font-size: 0.78rem; padding: 3px 10px; border-radius: 999px; border: 1px solid #2563eb; color: #93c5fd; margin-right: 6px; margin-bottom: 6px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.84rem; }
    pre { background: #050c1a; border: 1px solid var(--bd); border-radius: 10px; padding: 14px; overflow-x: auto; font-size: 0.82rem; color: #e2e8f0; white-space: pre-wrap; word-break: break-word; }
    footer { border-top: 1px solid var(--bd); margin-top: 40px; padding-top: 20px; font-size: 0.86rem; color: var(--muted); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; align-items: center; }
  </style>
</head>
<body>
  <div class="wrap">
    <nav class="nav">
      <a href="/" class="brand">📄 ${esc(SERVICE_NAME)}</a>
      <div class="nav-links">
        <a href="/guides/extract-docx-tables-to-json-csv-without-python">Guides</a>
        <a href="/openapi.json">OpenAPI</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="${esc(HUB_URL)}" target="_blank" rel="noopener">$59 Bundle</a>
        <a href="${esc(GITHUB_REPO_URL)}" target="_blank" rel="noopener">GitHub</a>
      </div>
    </nav>
    ${bodyHtml}
    <footer>
      <div>
        <strong>${esc(SERVICE_NAME)}</strong> · Pure-Node DOCX/XLSX Table Extractor, PDF AcroForm &amp; XRef Repair ·
        <a href="${esc(PAYMENT_PORTAL)}" target="_blank" rel="noopener">psyverse.fun/payment</a>
      </div>
      <div>
        <a href="${esc(GLAMA_CONNECTOR_URL)}" target="_blank" rel="noopener">
          <img src="${esc(GLAMA_BADGE_URL)}" alt="DocPulse x402 MCP Connector" height="20" style="vertical-align:middle;" />
        </a>
      </div>
    </footer>
  </div>
</body>
</html>`;
}

export function renderHomePage(baseUrl = CANONICAL_URL) {
  const kit = getKitManifest();
  const sampleOpts = SAMPLE_DOCS.map((s) => `<option value="${esc(s.mode)}">${esc(s.label)}</option>`).join("");
  const chainOptions = Object.entries(EVM_PAYMENT_CHAINS)
    .map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)} (${Object.keys(v.tokens).join("/")})</option>`)
    .join("");

  const websiteJsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SERVICE_NAME,
    description:
      "Zero-dependency pure-Node DOCX & XLSX table extraction, PDF AcroForm field inspection, and malformed PDF XRef repair via x402 & MCP.",
    url: `${CANONICAL_URL}/`,
    author: { "@type": "Person", name: "Gewenbo", url: "https://psyverse.fun/" },
  });

  const bodyHtml = `
    <section class="card">
      <div class="pill">Zero Native Dependencies</div>
      <div class="pill">x402 Base USDC ($0.002-$0.003)</div>
      <div class="pill">Streamable HTTP + stdio MCP</div>
      <h1>Paying $0.25/page to OCR native DOCX tables and broken PDFs burns 99% of your agent budget</h1>
      <p>
        Across 14 days and 180+ document parsing tests on enterprise invoices and tax packets, legacy OCR APIs failed on truncated XRef PDFs and forced 400 MB Python/LibreOffice containers, so workflows stalled. Therefore we built <strong>DocPulse</strong>: deterministic pure-Node OOXML DOCX/XLSX table extraction, PDF AcroForm field inspection, and byte-accurate XRef repair in under 15ms from <strong>$0.002 Base USDC</strong>.
      </p>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:16px;">
        <a href="#tester" class="btn">Run Free Live Parser</a>
        <a href="#kit" class="btn btn-ghost">Self-Host $19 Document Kit (${kit.filesCount} Files)</a>
        <a href="${esc(HUB_URL)}" class="btn btn-ghost" target="_blank" rel="noopener">Get All Kits ($59)</a>
      </div>
    </section>

    <section class="grid">
      <div class="card">
        <div class="pill">$0.002 Base USDC</div>
        <h2>POST /api/doc/extract-tables</h2>
        <p>Extract Microsoft Word (.docx) &lt;w:tbl&gt; tables &amp; Excel (.xlsx) sheets into typed JSON rows, RFC 4180 CSV &amp; Markdown.</p>
      </div>
      <div class="card">
        <div class="pill">$0.002 Base USDC</div>
        <h2>POST /api/doc/pdf-forms</h2>
        <p>Inspect PDF /AcroForm fields (/FT Tx/Btn/Ch/Sig), current values, /Opt dropdowns, required flags &amp; JSON fill template.</p>
      </div>
      <div class="card">
        <div class="pill">$0.003 Base USDC</div>
        <h2>POST /api/doc/pdf-repair</h2>
        <p>Diagnose missing %%EOF or corrupt startxref offsets, rebuild a clean XRef table &amp; recover FlateDecode PDF text.</p>
      </div>
    </section>

    <section id="tester" class="card">
      <h2>Live Pure-Node DOCX / XLSX / PDF Parser (Local File or Sample)</h2>
      <div class="grid" style="margin-bottom:12px;">
        <div>
          <label for="mode">Operation / Built-in Sample</label>
          <select id="mode">${sampleOpts}</select>
        </div>
        <div>
          <label for="docFile">Optional Local .docx / .xlsx / .pdf (&lt;2MB)</label>
          <input id="docFile" type="file" accept=".docx,.xlsx,.pdf" />
        </div>
        <div>
          <label for="docUrl">Or Public HTTPS Document URL</label>
          <input id="docUrl" placeholder="https://example.com/form.pdf (optional)" />
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <button id="runBtn">Run Live Parse</button>
        <a class="btn btn-ghost" href="/report?mode=docx" id="reportLink">Open Shareable Report</a>
      </div>
      <pre id="out" style="margin-top:14px;">Click "Run Live Parse" to test calibrated binary DOCX, XLSX, AcroForm PDF, or broken-XRef PDF recovery...</pre>
    </section>

    <section id="kit" class="card">
      <div class="pill">Self-Hosted Kit · $${kit.priceUsd} One-Time</div>
      <h2>DocPulse Document &amp; PDF Kit (${kit.filesCount} Zero-Dep Files)</h2>
      <p>
        Embed pure-Node ZIP/OOXML parsing, DOCX table extraction, XLSX reading, PDF AcroForm inspection, and PDF XRef rebuilding into serverless apps with zero Python or Chromium.
        Pay <strong>$${kit.priceUsd} USDC/USDT</strong> on Base, Arbitrum, Optimism, Polygon, or Ethereum to
        <span class="mono">${PAY_TO_ADDRESS}</span> (<span class="mono">gewenbo.eth</span>), or use
        <a href="${esc(PAYPAL_URL)}" target="_blank" rel="noopener">PayPal ($19)</a> /
        <a href="${esc(PAYMENT_PORTAL)}" target="_blank" rel="noopener">WeChat &amp; Alipay</a>.
      </p>
      <div class="grid" style="margin-bottom:12px;">
        <div>
          <label for="chain">Payment Chain</label>
          <select id="chain">${chainOptions}</select>
        </div>
        <div>
          <label for="txHash">Transaction Hash (0x...)</label>
          <input id="txHash" placeholder="0x..." />
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <button id="verifyBtn">Verify On-Chain &amp; Unlock ZIP</button>
        <a class="btn btn-ghost" href="/api/sample-kit">Download Free 2-File Sample ZIP</a>
        <a class="btn btn-ghost" href="${esc(HUB_URL)}" target="_blank" rel="noopener">Save with $59 All-Kit Bundle</a>
      </div>
      <pre id="kitOut" style="margin-top:12px;">Files: ${kit.files.map((f) => f.name).join(" · ")}</pre>
    </section>

    <section class="card">
      <h2>Document Parsing &amp; PDF Engineering Guides</h2>
      <ul>
        ${DOC_GUIDES.map((g) => `<li><a href="/guides/${esc(g.slug)}">${esc(g.title)}</a></li>`).join("")}
      </ul>
      <p style="margin-top:12px;">
        <strong>MCP Endpoint:</strong> <span class="mono">${esc(baseUrl)}/mcp</span> ·
        <strong>CLI:</strong> <span class="mono">npx -y github:gewenbo01-debug/docpulse-x402 --stdio</span>
      </p>
    </section>

    <script type="application/ld+json">${websiteJsonLd}</script>
    <script>
      const out = document.getElementById("out");
      function readFileBase64(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || "").split(",").pop() || "");
          reader.onerror = () => reject(new Error("File read failed"));
          reader.readAsDataURL(file);
        });
      }
      document.getElementById("runBtn").onclick = async () => {
        out.textContent = "Parsing document in pure Node.js...";
        const mode = document.getElementById("mode").value;
        const url = document.getElementById("docUrl").value.trim();
        const fileEl = document.getElementById("docFile");
        document.getElementById("reportLink").href = "/report?mode=" + encodeURIComponent(mode);
        try {
          const payload = { mode };
          if (fileEl.files && fileEl.files[0]) {
            payload.base64 = await readFileBase64(fileEl.files[0]);
          } else if (url) {
            payload.url = url;
          }
          const res = await fetch("/api/preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          out.textContent = JSON.stringify(await res.json(), null, 2);
        } catch (e) {
          out.textContent = "Error: " + e.message;
        }
      };
      document.getElementById("verifyBtn").onclick = async () => {
        const kitOut = document.getElementById("kitOut");
        kitOut.textContent = "Verifying ERC-20 USDC/USDT transfer on-chain...";
        const chain = document.getElementById("chain").value;
        const txHash = document.getElementById("txHash").value.trim();
        try {
          const res = await fetch("/api/verify-tx", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chain, txHash }),
          });
          const data = await res.json();
          kitOut.textContent = JSON.stringify(data, null, 2);
          if (data.ok && data.downloadUrl) window.location.href = data.downloadUrl;
        } catch (e) {
          kitOut.textContent = "Error: " + e.message;
        }
      };
    </script>
  `;

  return layoutHtml({
    title: `${SERVICE_NAME} — Pure-Node DOCX/XLSX Table Extractor, PDF AcroForm & XRef Repair API`,
    description:
      "Zero-dependency pure-Node DOCX & XLSX table extraction, PDF AcroForm field inspection, and malformed PDF XRef repair via Base USDC x402 & MCP.",
    canonicalUrl: `${CANONICAL_URL}/`,
    bodyHtml,
  });
}

export function renderReportPage({ mode = "docx", report = null }) {
  const canonical = `${CANONICAL_URL}/report?mode=${encodeURIComponent(mode)}`;
  const badgeUrl = `${CANONICAL_URL}/badge.svg?mode=${encodeURIComponent(mode)}`;
  const bodyHtml = `
    <section class="card">
      <div class="pill">Shareable Document Diagnostic</div>
      <h1>DocPulse Extraction &amp; PDF Report: <span class="mono">${esc(mode)}</span></h1>
      <p>Deterministic zero-dependency verification in pure Node.js. Embed this badge in CI pipelines or READMEs:</p>
      <p><img src="${esc(badgeUrl)}" alt="DocPulse status badge" /></p>
      <pre>${esc(`[![DocPulse Verified](${badgeUrl})](${canonical})`)}</pre>
      <pre>${esc(JSON.stringify(report, null, 2))}</pre>
      <p><a href="/" class="btn">Run Another Document Check</a></p>
    </section>
  `;
  return layoutHtml({
    title: `DocPulse ${mode.toUpperCase()} Parse Report — ${SERVICE_NAME}`,
    description: `Deterministic pure-Node document extraction and PDF verification output for ${mode}.`,
    canonicalUrl: canonical,
    bodyHtml,
  });
}

export function renderBadgeSvg({ label = "DocPulse", status = "Pure-Node · x402" }) {
  const left = esc(label);
  const right = esc(status);
  const lw = Math.max(84, left.length * 7.2 + 20);
  const rw = Math.max(100, right.length * 7.2 + 20);
  const w = Math.round(lw + rw);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="24" role="img" aria-label="${left}: ${right}">
  <rect width="${Math.round(lw)}" height="24" rx="4" fill="#0f203b"/>
  <rect x="${Math.round(lw)}" width="${Math.round(rw)}" height="24" rx="4" fill="#f59e0b"/>
  <rect x="${Math.round(lw)}" width="6" height="24" fill="#f59e0b"/>
  <g font-family="ui-sans-serif,system-ui,sans-serif" font-size="11" font-weight="700">
    <text x="${Math.round(lw / 2)}" y="16" fill="#e2e8f0" text-anchor="middle">${left}</text>
    <text x="${Math.round(lw + rw / 2)}" y="16" fill="#081326" text-anchor="middle">${right}</text>
  </g>
</svg>`;
}

export function renderGuidePage(guide) {
  const faqJsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: guide.faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  });
  const canonical = `${CANONICAL_URL}/guides/${guide.slug}`;
  const bodyHtml = `
    <article class="card">
      <div class="pill">Document Engineering Guide</div>
      <h1>${esc(guide.title)}</h1>
      <p>${esc(guide.summary)}</p>
      <h2>Frequently Asked Questions</h2>
      ${guide.faqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("")}
      <div style="margin-top:18px;display:flex;gap:12px;flex-wrap:wrap;">
        <a href="/#tester" class="btn">Test Live on DocPulse</a>
        <a href="/#kit" class="btn btn-ghost">Get $19 Self-Hosted Kit</a>
      </div>
    </article>
    <script type="application/ld+json">${faqJsonLd}</script>
  `;
  return layoutHtml({
    title: `${guide.title} | ${SERVICE_NAME}`,
    description: guide.description,
    canonicalUrl: canonical,
    bodyHtml,
  });
}
