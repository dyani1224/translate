import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Doc } from "../lib/db";
import type { Settings } from "../lib/settings";
import { buildBlocks } from "../lib/translate";

function Paged({ children, vert, noFx, resetKey, tick }: { children: ReactNode; vert: boolean; noFx: boolean; resetKey: string; tick: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [dim, setDim] = useState({ w: 320, h: 520 });
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);

  useLayoutEffect(() => {
    const measure = () => {
      if (wrap.current) setDim({ w: wrap.current.clientWidth || 320, h: Math.max(320, Math.round(window.innerHeight * 0.72)) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (wrap.current) ro.observe(wrap.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useLayoutEffect(() => {
    if (inner.current) setPages(Math.max(1, Math.ceil((inner.current.scrollWidth - 2) / dim.w)));
  }, [dim, tick, children]);

  useEffect(() => setPage(0), [resetKey]);

  const cur = Math.min(page, pages - 1);
  const go = (d: number) => setPage(p => Math.max(0, Math.min(pages - 1, Math.min(p, pages - 1) + d)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") go(1);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <div
        ref={wrap}
        className="tr-paged"
        style={{ height: dim.h }}
        onClick={e => {
          const r = e.currentTarget.getBoundingClientRect();
          const next = vert ? e.clientY - r.top > r.height / 2 : e.clientX - r.left > r.width / 2;
          go(next ? 1 : -1);
        }}
      >
        <div
          ref={inner}
          className="tr-paged-inner"
          style={{ width: dim.w, height: dim.h, columnWidth: dim.w, transform: `translateX(${-cur * dim.w}px)`, transition: noFx ? "none" : "transform 0.25s ease" }}
        >
          {children}
        </div>
      </div>
      <div className="tr-pager">
        <button type="button" className="tr-mini" onClick={() => go(-1)} disabled={cur === 0} aria-label="이전 페이지">
          이전
        </button>
        <span>
          {cur + 1} / {pages}
        </span>
        <button type="button" className="tr-mini" onClick={() => go(1)} disabled={cur >= pages - 1} aria-label="다음 페이지">
          다음
        </button>
      </div>
    </>
  );
}

function Viewer({ doc, s, tick }: { doc: Doc; s: Settings; tick: number }) {
  const t = s.theme;
  const f = s.flags;
  const blocks = buildBlocks(doc, s);
  const line = t.lineHeight * t.fontSize;
  const gtAlpha = Math.max(t.origOpacity, 0.55);

  const body = (
    <>
      {!f.removeTitle && <h1>{doc.title}</h1>}
      {blocks.map((b, k) => {
        if (b.kind === "blank") return <div key={b.i} style={{ height: line * 0.6 }} />;
        if (b.kind === "pending") {
          return (
            <div key={b.i} style={{ marginBottom: t.paraGap }}>
              <p className={f.originalFirst ? undefined : "tr-pending"}>{f.originalFirst ? b.src : "···"}</p>
            </div>
          );
        }
        const next = blocks[k + 1];
        const nextDialogue = next?.kind === "text" && next.paras[0]?.dialogue;
        const hasDialogue = b.paras.some(p => p.dialogue);
        let gap = t.paraGap;
        if (f.forceParaBreak) gap = Math.max(gap, line);
        if (f.forceDialogue && (hasDialogue || nextDialogue)) gap = Math.max(gap, line);
        const gt = doc.gt?.[b.i];
        const gp = doc.gp?.[b.i];
        return (
          <div key={b.i} style={{ marginBottom: gap }}>
            {b.paras.map((p, n) => (
              <p key={n} style={{ textIndent: t.indent && !p.dialogue && !b.keep ? `${t.indent}em` : undefined }}>
                {p.text}
              </p>
            ))}
            {!b.keep && t.origOpacity > 0 && (
              <span className="tr-orig" style={{ opacity: t.origOpacity }}>
                {b.src}
              </span>
            )}
            {!b.keep && f.gtranslate && gt && (
              <span className="tr-orig" style={{ opacity: gtAlpha }}>
                {gt}
              </span>
            )}
            {!b.keep && f.gpron && gp && (
              <span className="tr-orig" style={{ opacity: gtAlpha }}>
                {gp}
              </span>
            )}
          </div>
        );
      })}
    </>
  );

  return (
    <article
      className="tr-box tr-viewer"
      style={{ fontSize: t.fontSize, lineHeight: t.lineHeight, fontWeight: t.fontWeight, padding: `22px ${t.sidePad}px 26px`, wordBreak: f.charBreak ? "break-all" : "keep-all" }}
    >
      {f.paged ? (
        <Paged vert={f.vertTouch} noFx={f.noScrollFx} resetKey={doc.key} tick={tick}>
          {body}
        </Paged>
      ) : (
        body
      )}
    </article>
  );
}

export default memo(Viewer);
