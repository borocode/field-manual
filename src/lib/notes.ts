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
        const summary = extractSummary(bodyMd);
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
