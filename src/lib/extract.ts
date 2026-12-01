export type Page = { title: string; lines: string[]; prev?: string; next?: string; url: string };

const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "IFRAME", "FORM", "BUTTON", "SELECT", "TEXTAREA", "NAV", "FOOTER", "HEADER", "ASIDE", "RT", "RP", "IMG", "VIDEO", "AUDIO", "CANVAS"]);
const BLOCK = new Set(["P", "DIV", "LI", "UL", "OL", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "TR", "SECTION", "ARTICLE", "HR", "TABLE", "DT", "DD", "FIGURE", "FIGCAPTION", "MAIN"]);

function cleanLine(t: string) {
  return t.replace(/[\u200b\ufeff]/g, "").replace(/[ \t\u00a0]+/g, " ").replace(/^[\s\u3000]+|[\s\u3000]+$/g, "");
}

export function nodesToLines(roots: Element[]): string[] {
  const out: string[] = [];
  let buf = "";
  const flush = (blankOk: boolean) => {
    const t = cleanLine(buf);
    buf = "";
    if (t) out.push(t);
    else if (blankOk) out.push("");
  };
  const walk = (n: Node, skipTags: boolean) => {
    if (n.nodeType === 3) {
      buf += n.textContent ?? "";
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const tag = el.tagName.toUpperCase();
    if (tag === "RT" || tag === "RP") return;
    if (skipTags && SKIP.has(tag)) return;
    if (!skipTags && ["SCRIPT", "STYLE", "NOSCRIPT", "RT", "RP"].includes(tag)) return;
    if (tag === "BR") return flush(true);
    const block = BLOCK.has(tag);
    if (block) flush(false);
    el.childNodes.forEach(c => walk(c, skipTags));
    if (block) flush(tag === "P" && !el.textContent?.trim());
  };
  roots.forEach((r, i) => {
    if (i > 0) out.push("");
    walk(r, false);
    flush(false);
  });
  return tidy(out);
}

export function tidy(lines: string[]) {
  const res: string[] = [];
  for (const l of lines) {
    if (l === "" && (res.length === 0 || res[res.length - 1] === "")) continue;
    res.push(l);
  }
  while (res.length && res[res.length - 1] === "") res.pop();
  return res;
}

type Rule = {
  host: RegExp;
  body: string[];
  title?: string;
  next?: string;
  prev?: string;
  pattern?: (u: URL) => { prev?: string; next?: string };
};

const rules: Rule[] = [
  {
    host: /(^|\.)syosetu\.com$/,
    body: [".p-novel__text--preface", ".p-novel__body .js-novel-text:not(.p-novel__text--preface):not(.p-novel__text--afterword)", ".p-novel__text--afterword", "#novel_p", "#novel_honbun", "#novel_a"],
    title: "h1.p-novel__title, .novel_subtitle",
    next: "a.c-pager__item--next",
    prev: "a.c-pager__item--before",
    pattern: u => {
      const m = u.pathname.match(/^\/(n\w+)\/(\d+)\/?$/i);
      if (!m) return {};
      const n = Number(m[2]);
      return { next: `${u.origin}/${m[1]}/${n + 1}/`, prev: n > 1 ? `${u.origin}/${m[1]}/${n - 1}/` : undefined };
    },
  },
  {
    host: /(^|\.)syosetu\.org$/,
    body: ["#maegaki", "#honbun", "#atogaki"],
    title: ".ss span[style*='font-size'], title",
    pattern: u => {
      const m = u.pathname.match(/^\/novel\/(\d+)\/(\d+)\.html$/);
      if (!m) return {};
      const n = Number(m[2]);
      return { next: `${u.origin}/novel/${m[1]}/${n + 1}.html`, prev: n > 1 ? `${u.origin}/novel/${m[1]}/${n - 1}.html` : undefined };
    },
  },
  {
    host: /(^|\.)kakuyomu\.jp$/,
    body: [".widget-episodeBody"],
    title: ".widget-episodeTitle",
    next: "#contentMain-readNextEpisode",
    prev: "#contentMain-readPreviousEpisode",
  },
  { host: /(^|\.)royalroad\.com$/, body: [".chapter-content"], title: "h1" },
  { host: /(^|\.)archiveofourown\.org$/, body: ["#chapters .userstuff", "#workskin .userstuff"], title: "h2.title" },
  { host: /(^|\.)note\.com$/, body: [".note-common-styles__textnote-body", "[class*='textnote-body']", "article"], title: "h1" },
  { host: /(^|\.)alphapolis\.co\.jp$/, body: ["#novelBody"], title: "h2.episode-title" },
  { host: /(^|\.)ncode\.syosetu\.com$/, body: ["#novel_honbun"] },
];

function text(el: Element | null | undefined) {
  return cleanLine(el?.textContent ?? "");
}

function absolute(href: string | null | undefined, base: string) {
  if (!href || href.startsWith("#") || href.startsWith("javascript:")) return undefined;
  try {
    return new URL(href, base).toString();
  } catch {
    return undefined;
  }
}

function linkOf(doc: Document, sel: string | undefined, base: string) {
  if (!sel) return undefined;
  const el = doc.querySelector(sel);
  return absolute(el?.getAttribute("href") ?? el?.querySelector("a")?.getAttribute("href"), base);
}

export function parsePage(html: string, url: string): Page {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const u = new URL(url);
  const rule = rules.find(r => r.host.test(u.hostname));

  let roots: Element[] = [];
  if (rule) roots = rule.body.flatMap(s => [...doc.querySelectorAll(s)]);
  roots = roots.filter((el, i) => !roots.some((o, j) => j !== i && o !== el && o.contains(el)));

  let lines: string[];
  if (roots.length) {
    lines = nodesToLines(roots);
  } else {
    doc.querySelectorAll("script,style,noscript,nav,footer,header,aside,form,svg,iframe,button").forEach(e => e.remove());
    const main = doc.querySelector("article") ?? doc.querySelector("main, [role=main]") ?? doc.body;
    lines = nodesToLines([main ?? doc.documentElement]);
  }

  const title =
    (rule?.title && text(doc.querySelector(rule.title))) ||
    doc.querySelector('meta[property="og:title"]')?.getAttribute("content")?.trim() ||
    text(doc.querySelector("h1")) ||
    text(doc.querySelector("title")) ||
    u.hostname;

  let next = linkOf(doc, rule?.next, url);
  let prev = linkOf(doc, rule?.prev, url);
  if (!next) next = absolute(doc.querySelector('link[rel="next"], a[rel="next"]')?.getAttribute("href"), url);
  if (!prev) prev = absolute(doc.querySelector('link[rel="prev"], a[rel="prev"]')?.getAttribute("href"), url);
  if (rule?.pattern) {
    const p = rule.pattern(u);
    next ??= p.next;
    prev ??= p.prev;
  }
  return { title, lines, next, prev, url };
}

const SRT_TIME = /^\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/;

export function parseText(raw: string) {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n").map(l => l.replace(/[\u200b\ufeff]/g, "").replace(/[\s\u3000]+$/g, ""));
  const isSrt = lines.some(l => SRT_TIME.test(l.trim()));
  if (isSrt) {
    const keep = lines.map((l, i) => {
      const t = l.trim();
      return t === "" || SRT_TIME.test(t) || (/^\d+$/.test(t) && SRT_TIME.test((lines[i + 1] ?? "").trim()));
    });
    return { lines, keep };
  }
  const tidied = tidy(lines.map(l => l.replace(/^[\s\u3000]+/, "")));
  return { lines: tidied, keep: tidied.map(l => l === "") };
}

const CJK = /[\u3000-\u9fff\uff00-\uffef]/;

export function joinSourceLines(lines: string[]) {
  const out: string[] = [];
  for (const l of lines) {
    const last = out[out.length - 1];
    if (l !== "" && last !== undefined && last !== "") out[out.length - 1] = last + (CJK.test(last.slice(-1)) || CJK.test(l[0]) ? "" : " ") + l;
    else out.push(l);
  }
  return out;
}
