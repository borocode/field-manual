# Changelog

## 2026-11-27 — Astro 5 Upgrade, Motion Graphics & Validation CI

### Added
- **Astro 5 Static Architecture (`astro.config.mjs`, `src/lib/notes.ts`, `src/pages/`):**
  - Migrated the web reader from Docsify hash routing (`/#/notes/...`) to pre-rendered static HTML routes (`/notes/<slug>/`) with per-note `<title>`, meta descriptions, and Open Graph tags.
  - Added Shiki (`github-dark-default`) build-time syntax highlighting with custom code frames and copy buttons.
  - Added `scripts/sync_public.mjs` to copy `CNAME`, `.nojekyll`, favicons, `og-card.png`, `SKILL.md`, `llms.txt`, and `llms-full.txt` into `public/` at build time without duplicating tracked files.
  - Added `.github/workflows/deploy.yml` to build and deploy `dist/` to GitHub Pages.
- **Motion Graphics & Modern Reader UX (`src/styles/global.css`, `src/layouts/BaseLayout.astro`, `src/components/`):**
  - Added native Astro `<ClientRouter />` View Transitions, `motion` scroll-linked reading progress bar (with `prefers-reduced-motion` support), and a clean editorial 3-column layout with sticky scroll-spy TOC, quiet slate-blue accent (`#60a5fa`), sans-serif prose + monospace code/labels, an annotated PowerShell empirical excerpt on the overview, hand-written one-line empirical summaries across all 17 notes, and a scannable note index list.
  - Added **Pagefind** (`postbuild: pagefind --site dist`) full-text search integrated into the `⌘K` / `/` Command Palette with highlighted excerpts and instant fallback index.
  - Added SRI-pinned Mermaid `10.9.1` dark-themed sequence diagram rendering across View Transitions.
  - Added animated SVG telemetry schematics (`HeroTelemetry.astro` on overview, `NoteDiagram.astro` for `openmptcprouter-cellular-bonding-pi5-hyperv` and `nvenc-hardware-encoding-architecture`), honoring `prefers-reduced-motion`.
- **New Field Note & Automated Validation:**
  - Added `notes/openmptcprouter-cellular-bonding-pi5-hyperv.md` covering Raspberry Pi 5 USB power ceilings, Hyper-V Gen-2 Secure Boot off, WSL2 missing `CONFIG_MPTCP`, and DNS-only DDNS.
  - Added `scripts/validate_manual.py` and `.github/workflows/validate.yml` to enforce 6-part note structure, index sync (`README.md`, `_sidebar.md`, `SKILL.md`), relative links, and `llms.txt` freshness.
- **Expanded Autonomous Agent Workflows Section:**
  - Expanded `notes/agent-monetization-whop-mcp-vs-l402-tollbooths.md` to cover **Tempo / Paybox (MPP)** two-book separation & spend gates, **x402** HTTP `402` + Permit2 + Cloudflare/Circle Arc nanopayments, **Stripe ACP**, **Google AP2**, **Visa TAP / Mastercard Agent Pay**, **MCP OAuth 2.1 + A2A**, and consumer/OAuth MCP adoption (Whop, Stripe Link, Gmail/Calendar, Grok/Muse ecosystems).
  - Expanded `notes/multi-agent-relay-architecture.md` with the **Human Clipboard Relay** pattern and role matrix across Grok, Codex, Antigravity, and Cursor.
  - Updated `notes/agent-handoff-and-artifact-gating.md` with cross-agent handoff discipline and multi-agent binary porting observations (replacing stale single-thread framing).

### Changed
- Updated `notes/defunct-protocols-and-homebrew-provenance.md` to mark legacy Tesla Menu (`ovlmenu`) as superseded by **Ultrahand Overlay** (`ppkantorski/Ultrahand-Overlay`).
- Trimmed filler wording in `notes/minecraft-crossplay-geyser-tunneling.md` and added reciprocal cross-links.
- Updated `scripts/check_sensitive_patterns.py` with `--working-tree-only` and build-directory exclusions (`node_modules`, `dist`, `.astro`, `public`).
