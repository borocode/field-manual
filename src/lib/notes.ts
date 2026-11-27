import fs from 'node:fs';
import path from 'node:path';
import { Marked, Renderer } from 'marked';
import { createHighlighter, type Highlighter } from 'shiki';

export interface TocHeading {
  depth: number;
  text: string;
  id: string;
}

export interface FieldNote {
  slug: string;
  title: string;
  sidebarTitle: string;
  category: string;
  categorySlug: string;
  summary: string;
  readingMinutes: number;
  wordCount: number;
  headings: TocHeading[];
  html: string;
  plainText: string;
  prev: { slug: string; title: string; category: string } | null;
  next: { slug: string; title: string; category: string } | null;
}

export interface SidebarGroup {
  category: string;
  categorySlug: string;
  items: { slug: string; label: string; title: string }[];
}

const ROOT = process.cwd();
const NOTES_DIR = path.join(ROOT, 'notes');
const SIDEBAR_PATH = path.join(ROOT, '_sidebar.md');

const NOTE_SUMMARIES: Record<string, string> = {
  'android-termux-arm64-toolchain-and-wakelocks':
    'Fixed native ARM64 builds on non-rooted Android using termux-wake-lock and big.LITTLE core budgeting.',
  'a1236-ipod-nano-3g-reverse-engineering':
    'Confirmed S5L8702 silicon via BootROM readback, bypassed DFU limits with wInd3x, and mapped NAND registers.',
  'rabbit-r1-bootloader-unlock-and-gsi':
    'Unlocked the MT6765 bootloader via BROM exploit, disabled AVB 2.0, and flashed an ARM64 A/B GSI.',
  'defunct-protocols-and-homebrew-provenance':
    'Documented Horizon 21+ LNY2 ABI breaks, Ultrahand Overlay migration, Stremio tracker DNS exhaustion, and 2026 bridge halts.',
  'nvenc-hardware-encoding-architecture':
    'Traced NV_ENC_ERR_OUT_OF_MEMORY after 90+ hours to zombie reconnect handles exhausting the 8-session driver cap.',
  'obs-acoustic-audio-alignment':
    'Aligned open-mic and desktop audio to +8 ms via FFT chirp cross-correlation and FFmpeg PTS reconstruction.',
  'obs-inactive-browser-and-media-sources':
    'Cut OBS idle memory by over 2 GB by toggling shutdown and close_when_inactive over obs-websocket v5.',
  'webgl-hyperate-adrenaline-overlay':
    'Recovered silent WebSocket telemetry freezes using a 90-second watchdog and fixed OBS scene group alpha drift.',
  'single-gpu-vfio-passthrough-architecture':
    'Automated single-GPU VFIO teardown/rebind on Ryzen 5950X with CCX cache isolation and raw NVMe boot.',
  'headless-unattended-disk-unlock-tpm2':
    'Configured LUKS2 + TPM 2.0 unlock with Limine UKIs bound to PCR 7, avoiding PCR 4/9 kernel-update lockouts.',
  'openmptcprouter-cellular-bonding-pi5-hyperv':
    'Fixed Pi 5 1.6 A USB brownouts with a powered hub and moved OMR Server off WSL2 onto a Secure-Boot-off Hyper-V VM.',
  'minecraft-crossplay-geyser-tunneling':
    'Bridged Java TCP and Bedrock UDP with PaperMC, Geyser, Floodgate, bore tunnels, and DNS SRV records.',
  'lightning-network-peer-gossip-management':
    'Stopped BoltDB memory churn and Raspberry Pi OOM crashes using 2.5s staggered peer connection pacing.',
  'powershell-processor-affinity-sign-extension':
    'Resolved ERROR_INVALID_PARAMETER on bit 31 affinity masks by appending L so PowerShell parses 0xC0000000 as Int64.',
  'agent-monetization-whop-mcp-vs-l402-tollbooths':
    'Compared L402 ($0 across 600+ challenges) against Tempo/Paybox, x402, Whop MCP, Stripe ACP, and Google AP2.',
  'multi-agent-relay-architecture':
    'Paired cloud/second-opinion architects with local compiler verification and human clipboard relays to stop hallucinated PRs.',
  'agent-handoff-and-artifact-gating':
    'Prevented multi-agent build thrashing across Grok, Codex, Antigravity, and Cursor via SHA-256 manifests and 2 MiB log caps.',
};

const SUPPORTED_LANGS = [
  'bash',
  'sh',
  'shell',
  'powershell',
  'ps1',
  'python',
  'py',
  'json',
  'c',
  'cpp',
  'yaml',
  'yml',
  'markdown',
  'md',
  'rust',
  'toml',
  'ini',
  'diff',
  'sql',
  'javascript',
  'js',
  'typescript',
  'ts',
  'html',
  'css',
] as const;

let highlighterPromise: Promise<Highlighter> | null = null;
let cachedDataPromise: Promise<{ groups: SidebarGroup[]; notes: FieldNote[] }> | null = null;

async function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: ['github-dark-default'],
      langs: [...SUPPORTED_LANGS],
    });
  }
  return highlighterPromise;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~#>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSummary(bodyMd: string): string {
  const lines = bodyMd.split(/\r?\n/);
  const buf: string[] = [];
  let inFence = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (!line) {
      if (buf.length > 0) break;
      continue;
    }
    if (line.startsWith('#') || line.startsWith('>') || line.startsWith('|')) {
      if (buf.length > 0) break;
      continue;
    }
    buf.push(line);
  }
  const clean = stripMarkdown(buf.join(' '));
  return clean.length > 180 ? clean.slice(0, 177).trimEnd() + '...' : clean;
}

function parseSidebar(): { category: string; categorySlug: string; items: { slug: string; label: string }[] }[] {
  const raw = fs.readFileSync(SIDEBAR_PATH, 'utf-8');
  const groups: { category: string; categorySlug: string; items: { slug: string; label: string }[] }[] = [];
  let current: { category: string; categorySlug: string; items: { slug: string; label: string }[] } | null = null;

  for (const line of raw.split(/\r?\n/)) {
    const catMatch = line.match(/^\*\s+\*\*([^*]+)\*\*\s*$/);
    if (catMatch) {
      const category = catMatch[1].trim();
      if (category === 'Machine Ingestion') {
        current = null;
        continue;
      }
      current = { category, categorySlug: slugify(category), items: [] };
      groups.push(current);
      continue;
    }
    const itemMatch = line.match(/^\s+\*\s+\[([^\]]+)\]\(\/notes\/([^)]+)\.md\)\s*$/);
    if (itemMatch && current) {
      current.items.push({
        label: itemMatch[1].trim(),
        slug: itemMatch[2].trim(),
      });
    }
  }
  return groups;
}

async function renderMarkdown(bodyMd: string, highlighter: Highlighter): Promise<{ html: string; headings: TocHeading[] }> {
  const headings: TocHeading[] = [];
  const usedIds = new Map<string, number>();

  const uniqueId = (text: string) => {
    const base = slugify(text) || 'section';
    const count = usedIds.get(base) ?? 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };

  // Pre-highlight fenced code blocks via custom renderer
  const renderer = new Renderer();

  renderer.link = function ({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    let target = href || '#';
    let external = false;

    if (target.startsWith('http://') || target.startsWith('https://')) {
      external = true;
    } else if (!target.startsWith('#') && !target.startsWith('mailto:')) {
      const [filePart, hashPart] = target.split('#');
      if (filePart.endsWith('.md')) {
        const cleanSlug = path.basename(filePart, '.md');
        target = `/notes/${cleanSlug}/` + (hashPart ? `#${hashPart}` : '');
      }
    }

    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    const extAttr = external ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeHtml(target)}"${titleAttr}${extAttr}>${text}</a>`;
  };

  renderer.code = function ({ text, lang }) {
    const rawLang = (lang || 'text').trim().toLowerCase();
    if (rawLang === 'mermaid') {
      return `<div class="mermaid-frame"><pre class="mermaid">${escapeHtml(text)}</pre></div>\n`;
    }
    const label = escapeHtml(rawLang || 'text');
    const isSupported = (SUPPORTED_LANGS as readonly string[]).includes(rawLang);

    let codeHtml: string;
    if (isSupported) {
      try {
        codeHtml = highlighter.codeToHtml(text, {
          lang: rawLang,
          theme: 'github-dark-default',
        });
      } catch {
        codeHtml = `<pre class="shiki github-dark-default"><code>${escapeHtml(text)}</code></pre>`;
      }
    } else {
      codeHtml = `<pre class="shiki github-dark-default"><code>${escapeHtml(text)}</code></pre>`;
    }

    return `<div class="code-frame" data-lang="${label}"><div class="code-header"><span class="code-lang">${label}</span><button type="button" class="copy-btn" aria-label="Copy code">COPY</button></div>${codeHtml}</div>\n`;
  };

  renderer.heading = function ({ tokens, depth }) {
    const innerHtml = this.parser.parseInline(tokens);
    const plain = innerHtml
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
    const id = uniqueId(plain);
    if (depth === 2 || depth === 3) {
      headings.push({ depth, text: plain, id });
    }
    return `<h${depth} id="${id}"><a class="anchor-link" href="#${id}" aria-label="Permalink">#</a>${innerHtml}</h${depth}>\n`;
  };

  const markedInstance = new Marked({
    gfm: true,
    breaks: false,
    renderer,
  });

  const html = await markedInstance.parse(bodyMd);
  return { html, headings };
}

export async function getManualData(): Promise<{ groups: SidebarGroup[]; notes: FieldNote[] }> {
  if (cachedDataPromise) return cachedDataPromise;

  cachedDataPromise = (async () => {
    const highlighter = await getHighlighter();
    const rawGroups = parseSidebar();
    const notes: FieldNote[] = [];
    const groups: SidebarGroup[] = [];

    for (const grp of rawGroups) {
      const groupItems: { slug: string; label: string; title: string }[] = [];
      for (const item of grp.items) {
        const mdPath = path.join(NOTES_DIR, `${item.slug}.md`);
        if (!fs.existsSync(mdPath)) continue;
        const raw = fs.readFileSync(mdPath, 'utf-8');
        const lines = raw.split(/\r?\n/);
        let title = item.label;
        let bodyStart = 0;

        for (let i = 0; i < lines.length; i++) {
          if (lines[i].startsWith('# ')) {
            title = lines[i].slice(2).trim();
            bodyStart = i + 1;
            break;
          }
        }

        const bodyMd = lines.slice(bodyStart).join('\n').trim();
        const plainText = stripMarkdown(bodyMd);
        const wordCount = plainText ? plainText.split(/\s+/).length : 0;
        const readingMinutes = Math.max(1, Math.ceil(wordCount / 210));
        const summary = NOTE_SUMMARIES[item.slug] ?? extractSummary(bodyMd);
        const { html, headings } = await renderMarkdown(bodyMd, highlighter);

        notes.push({
          slug: item.slug,
          title,
          sidebarTitle: item.label,
          category: grp.category,
          categorySlug: grp.categorySlug,
          summary,
          readingMinutes,
          wordCount,
          headings,
          html,
          plainText: plainText.slice(0, 1200),
          prev: null,
          next: null,
        });

        groupItems.push({ slug: item.slug, label: item.label, title });
      }
      groups.push({
        category: grp.category,
        categorySlug: grp.categorySlug,
        items: groupItems,
      });
    }

    for (let i = 0; i < notes.length; i++) {
      notes[i].prev =
        i > 0
          ? { slug: notes[i - 1].slug, title: notes[i - 1].sidebarTitle, category: notes[i - 1].category }
          : null;
      notes[i].next =
        i < notes.length - 1
          ? { slug: notes[i + 1].slug, title: notes[i + 1].sidebarTitle, category: notes[i + 1].category }
          : null;
    }

    return { groups, notes };
  })();

  return cachedDataPromise;
}
