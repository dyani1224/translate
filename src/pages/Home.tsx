import { ArrowUpCircle, FileUp } from "lucide-react";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import Guide from "../components/Guide";
import SettingsForm, { type FormHandle } from "../components/SettingsForm";
import Viewer from "../components/Viewer";
import { clearAll, countDone, getDoc, listHistory, removeDoc, saveDoc, type Doc, type Meta } from "../lib/db";
import { joinSourceLines, parsePage, parseText } from "../lib/extract";
import { fillGoogle } from "../lib/gt";
import { apiKeyList, getSettings, useSettings } from "../lib/settings";
import { buildBlocks, pendingIndexes, prepare, translateDoc, type Progress } from "../lib/translate";
import "../translator.css";

type Phase = "idle" | "fetch" | "translate" | "done" | "stopped" | "error";

function urlFromLocation(pathname: string, search: string, hash: string) {
  const m = (pathname + search + hash).match(/^\/+(https?):\/*(.+)$/i);
  return m ? `${m[1].toLowerCase()}://${m[2]}` : null;
}

function textKey(text: string) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `text:${(h >>> 0).toString(36)}:${text.length}`;
}

const loadedFonts = new Set<string>();
function useThemeEffect() {
  const s = useSettings();
  const t = s.theme;
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--tr-bg", t.bg);
    root.setProperty("--tr-fg", t.fg);
    root.setProperty("--tr-accent", t.accent);
    root.setProperty("--tr-btn-fg", t.btnFg);
    const hex = t.bg.replace("#", "");
    const lum = hex.length >= 6 ? (parseInt(hex.slice(0, 2), 16) * 299 + parseInt(hex.slice(2, 4), 16) * 587 + parseInt(hex.slice(4, 6), 16) * 114) / 1000 : 255;
    document.documentElement.dataset.dark = String(lum < 128);
    document.documentElement.style.colorScheme = lum < 128 ? "dark" : "light";
  }, [t.bg, t.fg, t.accent, t.btnFg]);

  useEffect(() => {
    const name = t.font.trim();
    if (!name || loadedFonts.has(name)) return;
    loadedFonts.add(name);
    if (/^https?:\/\//i.test(name) || /\.(woff2?|ttf|otf)(\?|$)/i.test(name)) {
      const st = document.createElement("style");
      st.textContent = `@font-face{font-family:"__custom";src:url("${name.replace(/"/g, "")}")}`;
      document.head.appendChild(st);
    } else if (/^[\w ]+$/.test(name)) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, "+")}:wght@400;700&display=swap`;
      document.head.appendChild(l);
    }
  }, [t.font]);

  const font = t.font.trim();
  const family = !font ? undefined : /^https?:\/\//i.test(font) || /\.(woff2?|ttf|otf)(\?|$)/i.test(font) ? '"__custom", sans-serif' : `"${font}", sans-serif`;
  return family;
}

export default function Home() {
  const s = useSettings();
  const family = useThemeEffect();
  const loc = useLocation();
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [doc, setDoc] = useState<Doc | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [prog, setProg] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<Meta[]>([]);
  const [basicOpen, setBasicOpen] = useState(false);
  const [tick, bump] = useReducer((x: number) => x + 1, 0);
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<FormHandle>(null);
  const timer = useRef<number | undefined>(undefined);

  const refreshHistory = useCallback(() => void listHistory().then(setHistory), []);
  useEffect(refreshHistory, [refreshHistory]);

  useEffect(() => {
    if (phase !== "fetch" && phase !== "translate") return;
    const t0 = Date.now();
    setElapsed(0);
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const scheduleBump = useCallback(() => {
    if (timer.current) return;
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      bump();
    }, 120);
  }, []);

  const run = useCallback(
    async (source: { url: string } | { text: string }, force = false) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const { signal } = ctrl;
      setError("");
      setProg(null);
      setPhase("fetch");
      let current: Doc | null = null;
      try {
        const settings = getSettings();
        const key = "url" in source ? source.url : textKey(source.text);
        let cached = force ? undefined : await getDoc(key);
        if (signal.aborted) return;
        if (!cached) {
          if ("url" in source) {
            let target = source.url;
            if (/archiveofourown\.org/.test(target) && !/view_adult/.test(target)) target += (target.includes("?") ? "&" : "?") + "view_adult=true";
            const res = await fetch(`/api/fetch?url=${encodeURIComponent(target)}`, { signal });
            const body = await res.json().catch(() => ({ error: "서버 응답을 읽지 못했어요" }));
            if (!res.ok) throw new Error(body.error ?? "페이지를 불러오지 못했어요");
            const page = parsePage(body.html, body.url);
            if (settings.flags.joinSource) page.lines = joinSourceLines(page.lines);
            if (!page.lines.some(Boolean)) throw new Error("이 페이지에서 번역할 글을 찾지 못했어요");
            const keep = page.lines.map(l => l === "");
            cached = { key, url: source.url, title: page.title, lines: page.lines, keep, tr: page.lines.map(() => null), prev: page.prev, next: page.next, ts: Date.now() };
          } else {
            const parsed = parseText(source.text);
            if (settings.flags.joinSource && !parsed.keep.some((k, i) => k && parsed.lines[i] !== "")) {
              parsed.lines = joinSourceLines(parsed.lines);
              parsed.keep = parsed.lines.map(l => l === "");
            }
            if (!parsed.lines.some(Boolean)) throw new Error("번역할 글이 비어 있어요");
            const first = parsed.lines.find((l, i) => l && !parsed.keep[i]) ?? "";
            cached = { key, title: first.slice(0, 30), lines: parsed.lines, keep: parsed.keep, tr: parsed.lines.map(() => null), ts: Date.now() };
          }
        }
        current = cached;
        prepare(current);
        setDoc(current);
        bump();
        if (!pendingIndexes(current).length) {
          setPhase("done");
          await saveDoc(current);
          refreshHistory();
          return;
        }
        if (!apiKeyList(settings).length) {
          setBasicOpen(true);
          await saveDoc(current);
          throw new Error("원문은 불러왔어요. 기본 설정에 Gemini API 키를 입력한 뒤 번역 시작을 다시 눌러 주세요");
        }
        setPhase("translate");
        let lastSave = Date.now();
        const live = current;
        await translateDoc(
          live,
          settings,
          signal,
          p => setProg(p),
          () => {
            scheduleBump();
            if (Date.now() - lastSave > 4000) {
              lastSave = Date.now();
              void saveDoc(live);
            }
          },
        );
        bump();
        setPhase("done");
        await saveDoc(live);
        refreshHistory();
      } catch (e) {
        if (signal.aborted || (e as Error).name === "AbortError") {
          if (current) await saveDoc(current);
          bump();
          refreshHistory();
          return;
        }
        if (current) await saveDoc(current);
        bump();
        refreshHistory();
        setError((e as Error).message || "알 수 없는 문제가 생겼어요");
        setPhase("error");
      }
    },
    [refreshHistory, scheduleBump],
  );

  const locKey = loc.pathname + loc.search + loc.hash;
  useEffect(() => {
    const u = urlFromLocation(loc.pathname, loc.search, loc.hash);
    if (!u) return;
    setInput(u);
    void run({ url: u });
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locKey]);

  const busy = phase === "fetch" || phase === "translate";

  const docKey = doc?.key;
  const wantT = s.flags.gtranslate;
  const wantR = s.flags.gpron;
  useEffect(() => {
    if (!doc || (!wantT && !wantR) || phase === "fetch") return;
    const ctrl = new AbortController();
    void fillGoogle(doc, { t: wantT, r: wantR }, ctrl.signal, scheduleBump).then(() => {
      if (!ctrl.signal.aborted) void saveDoc(doc);
    });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey, wantT, wantR, phase === "fetch"]);

  function start() {
    const text = input.trim();
    if (!text || busy) return;
    if (!getSettings().flags.noAutoSave) formRef.current?.commit();
    if (/^https?:\/\/\S+$/i.test(text)) {
      const target = "/" + text;
      if (decodeURI(locKey) === decodeURI(target) || urlFromLocation(loc.pathname, loc.search, loc.hash) === text) void run({ url: text });
      else navigate(target);
    } else {
      if (loc.pathname !== "/") navigate("/");
      void run({ text });
    }
  }

  function stop() {
    abortRef.current?.abort();
    setPhase("stopped");
  }

  function goTo(url: string | undefined) {
    if (!url || busy) return;
    window.scrollTo({ top: 0 });
    navigate("/" + url);
  }

  async function openFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 3_000_000) return setError("파일이 너무 커요. 3MB 이하의 텍스트 파일을 올려 주세요");
    const buf = await file.arrayBuffer();
    let text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    if (text.includes("\ufffd")) {
      try {
        text = new TextDecoder("euc-kr").decode(buf);
      } catch {}
    }
    setInput(text);
    setError("");
    if (fileRef.current) fileRef.current.value = "";
  }

  function download() {
    if (!doc) return;
    const st = getSettings();
    const isSrt = doc.keep.some((k, i) => k && /-->/.test(doc.lines[i]));
    const name = `${doc.title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 60) || "번역"}`;
    const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    let body: string;
    let ext = "txt";
    let mime = "text/plain";
    const lines = buildBlocks(doc, st).flatMap(b => (b.kind === "blank" ? [""] : b.kind === "text" ? b.paras.map(p => p.text) : []));
    const title = st.flags.removeTitle ? "" : doc.title;
    if (isSrt) {
      body = lines.join("\n");
      ext = "srt";
    } else if (st.flags.htmlStrip) {
      body = `${title ? title + "\n\n" : ""}${lines.join("\n")}\n`;
    } else {
      const th = st.theme;
      const paras = lines.map(l => (l ? `<p>${esc(l)}</p>` : "<br>")).join("\n");
      body = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.title)}</title><style>body{margin:0 auto;max-width:720px;padding:24px ${th.sidePad}px 80px;background:${th.bg};color:${th.fg};font:${th.fontWeight} ${th.fontSize}px/${th.lineHeight} ${th.font && /^[\w ]+$/.test(th.font) ? `"${th.font}",` : ""}"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;word-break:keep-all}p{margin:0 0 ${th.paraGap}px;text-indent:${th.indent}em;white-space:pre-wrap}</style></head><body>${title ? `<h1>${esc(title)}</h1>` : ""}\n${paras}\n</body></html>`;
      ext = "html";
      mime = "text/html";
    }
    const blob = new Blob([body], { type: `${mime};charset=utf-8` });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function openHistory(m: Meta) {
    if (busy) return;
    window.scrollTo({ top: 0 });
    if (m.url) navigate("/" + m.url);
    else void getDoc(m.key).then(d => {
      if (!d) return;
      setInput(d.lines.join("\n"));
      navigate("/");
      void run({ text: d.lines.join("\n") });
    });
  }

  const total = prog?.total ?? 0;
  const pct = total ? Math.round(((prog?.done ?? 0) / total) * 100) : 0;
  const doneCount = doc ? countDone(doc) : 0;
  const missing = doc ? pendingIndexes(doc).length : 0;

  return (
    <main className="tr-wrap" style={{ maxWidth: 668, fontFamily: family }}>
      <SettingsForm ref={formRef} basicOpen={basicOpen} onBasicToggle={setBasicOpen} />

      <div className="tr-box tr-input-box">
        <label htmlFor="source" className="sr-only">
          번역할 내용 또는 페이지 주소
        </label>
        <textarea
          id="source"
          className="tr-textarea"
          placeholder="번역할 내용 또는 페이지 주소"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) start();
          }}
        />
        <button type="button" className="tr-upload" aria-label="텍스트 파일 불러오기" onClick={() => fileRef.current?.click()}>
          <FileUp size={20} />
        </button>
        <input ref={fileRef} type="file" accept=".txt,.srt,.md,.text,.vtt,text/plain" hidden onChange={e => void openFile(e.target.files?.[0])} />
      </div>

      {busy ? (
        <button type="button" className="tr-btn" onClick={stop}>
          번역 중지
        </button>
      ) : (
        <button type="button" className="tr-btn" onClick={start} disabled={!input.trim()}>
          {doc && missing > 0 && doneCount > 0 && input.trim() === (doc.url ?? "") ? "이어서 번역" : "번역 시작"}
        </button>
      )}

      {(busy || phase === "stopped" || phase === "error" || (phase === "done" && doc)) && (
        <div className={`tr-box tr-status${phase === "error" ? " tr-err" : ""}`} role="status" aria-live="polite">
          {phase === "fetch" && <span>페이지를 불러와 본문을 정리하는 중이에요… ({elapsed}초)</span>}
          {phase === "translate" && (
            <>
              <span>
                {prog ? `${prog.chunk}/${prog.chunks} 구간 번역 중 · ${Math.min(prog.done, total)}/${total}줄` : "번역을 준비하는 중이에요"} ({elapsed}초)
              </span>
              <div className="tr-bar" aria-hidden>
                <i style={{ width: `${pct}%` }} />
              </div>
              {prog?.status && <span className="tr-help">{prog.status}</span>}
            </>
          )}
          {phase === "stopped" && <span>번역을 멈췄어요. {doneCount}줄까지 저장돼 있고, 번역을 다시 시작하면 이어서 해요.</span>}
          {phase === "error" && (
            <>
              <span>{error}</span>
              {doc && missing > 0 && doneCount > 0 && <span className="tr-help">{doneCount}줄까지는 저장됐어요. 다시 시작하면 이어서 번역해요.</span>}
            </>
          )}
          {phase === "done" && doc && (
            <span>
              번역을 마쳤어요. 총 {doc.lines.filter((l, i) => l && !doc.keep[i]).length}줄
              {doc.url && (
                <>
                  {" · "}
                  <button type="button" className="tr-mini" onClick={() => {
                      if (s.flags.confirmRetranslate && !confirm("처음부터 다시 번역할까요?")) return;
                      void run({ url: doc.url! }, true);
                    }}>
                    처음부터 다시 번역
                  </button>
                </>
              )}
            </span>
          )}
        </div>
      )}
      {error && phase !== "error" && <div className="tr-box tr-status tr-err">{error}</div>}

      <div ref={viewerRef}>
        {doc ? (
          <Viewer doc={doc} s={s} tick={tick} />
        ) : (
          <Guide
            history={history}
            onOpen={openHistory}
            onRemove={m => void removeDoc(m.key).then(refreshHistory)}
            onClear={() => {
              if (confirm("번역 기록을 모두 지울까요?")) void clearAll().then(refreshHistory);
            }}
          />
        )}
      </div>

      {doc && (
        <>
          <button type="button" className="tr-btn" onClick={download} disabled={doneCount === 0}>
            다운로드
          </button>
          <div className="tr-row">
            <button type="button" className="tr-btn" disabled={!doc.prev || busy} onClick={() => goTo(doc.prev)}>
              이전 편
            </button>
            <button type="button" className="tr-btn" disabled={!doc.next || busy} onClick={() => goTo(doc.next)}>
              다음 편
            </button>
          </div>
          <div style={{ textAlign: "center" }}>
            <button
              type="button"
              className="tr-mini"
              onClick={() => {
                abortRef.current?.abort();
                setDoc(null);
                setPhase("idle");
                setError("");
                navigate("/");
                refreshHistory();
              }}
            >
              처음 화면으로
            </button>
          </div>
        </>
      )}

      {s.flags.bottomPad && <div style={{ height: "40vh" }} aria-hidden />}
      <div className="tr-top">
        <button type="button" aria-label="맨 위로" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          <ArrowUpCircle size={26} />
        </button>
      </div>
    </main>
  );
}
