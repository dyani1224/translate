import type { Doc } from "./db";
import { generate } from "./gemini";
import type { Settings } from "./settings";

export type Progress = { chunk: number; chunks: number; done: number; total: number; status: string };

const TAG = /^\[(\d+)\]\s?(.*)$/;

function parseTagged(text: string) {
  const out = new Map<number, string>();
  let last = -1;
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(TAG);
    if (m) {
      last = Number(m[1]) - 1;
      out.set(last, m[2].trim());
    } else if (raw.trim() && last >= 0) {
      out.set(last, (out.get(last) + " " + raw.trim()).trim());
    }
  }
  return { map: out, last };
}

function buildSystem(s: Settings) {
  const parts = [s.prompt.trim()];
  if (s.flags.keepHanja) parts.push("[추가 지침]\n한자나 일본어로 된 고유명사·용어는 한글 번역 뒤에 원문을 괄호로 병기하세요. 예) 학원(学院)");
  const note = s.note.trim();
  if (note) parts.push(`[번역 노트]\n${note}`);
  return parts.join("\n\n");
}

export function pendingIndexes(doc: Doc) {
  const res: number[] = [];
  for (let i = 0; i < doc.lines.length; i++) if (!doc.keep[i] && doc.tr[i] == null) res.push(i);
  return res;
}

export function prepare(doc: Doc) {
  doc.lines.forEach((l, i) => {
    if (doc.keep[i] && doc.tr[i] == null) doc.tr[i] = l;
  });
}

function chunkOf(doc: Doc, pending: number[], limit: number) {
  const chunks: number[][] = [];
  let cur: number[] = [];
  let size = 0;
  for (const i of pending) {
    const len = doc.lines[i].length + 8;
    if (cur.length && size + len > limit) {
      chunks.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(i);
    size += len;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

export async function translateDoc(doc: Doc, s: Settings, signal: AbortSignal, onProgress: (p: Progress) => void, onLines: () => void) {
  prepare(doc);
  const total = pendingIndexes(doc).length;
  const system = buildSystem(s);
  const chunks = chunkOf(doc, pendingIndexes(doc), Math.max(2000, s.chunkChars));
  let finished = 0;
  let status = "";

  for (let c = 0; c < chunks.length; c++) {
    let pending = chunks[c];
    let stall = 0;
    while (pending.length) {
      const user = pending.map(i => `[${i + 1}] ${doc.lines[i]}`).join("\n");
      const report = (extra?: string) => {
        if (extra) status = extra;
        onProgress({ chunk: c + 1, chunks: chunks.length, done: finished, total, status });
      };
      report("번역 요청 중");
      const result = await generate({
        system,
        user,
        settings: s,
        signal,
        onStatus: report,
        onText: text => {
          const { map } = parseTagged(text);
          let n = 0;
          for (const [i, v] of map) {
            if (!pending.includes(i)) continue;
            if (v) doc.tr[i] = v;
            n++;
          }
          if (map.size === 0 && pending.length === 1 && text.trim()) doc.tr[pending[0]] = text.trim();
          finished = chunks.slice(0, c).reduce((a, x) => a + x.length, 0) + (chunks[c].length - pending.length) + n;
          onLines();
          onProgress({ chunk: c + 1, chunks: chunks.length, done: Math.min(finished, total), total, status });
        },
      });

      const { map, last } = parseTagged(result.text);
      if (map.size === 0 && pending.length === 1 && result.text.trim()) map.set(pending[0], result.text.trim());
      const truncated = result.finish !== "STOP";
      const before = pending.length;
      for (const i of pending) {
        const v = map.get(i);
        if (!v) {
          doc.tr[i] = null;
          continue;
        }
        if (truncated && i === last) {
          doc.tr[i] = null;
          continue;
        }
        doc.tr[i] = v;
      }
      pending = pending.filter(i => doc.tr[i] == null);
      finished = chunks.slice(0, c).reduce((a, x) => a + x.length, 0) + (chunks[c].length - pending.length);
      onLines();
      onProgress({ chunk: c + 1, chunks: chunks.length, done: Math.min(finished, total), total, status: pending.length ? "빠진 줄을 이어서 번역해요" : status });
      if (pending.length === before) {
        stall++;
        if (stall >= 3) throw new Error("번역 결과 형식이 맞지 않아요. 프롬프트나 모델을 바꿔 보세요");
      } else stall = 0;
    }
  }
}

export function applyReplacements(text: string, rules: string) {
  let out = text;
  for (const line of rules.split("\n")) {
    const m = line.match(/^(.+?)\s*(?:=>|=)\s*(.*)$/);
    if (m && m[1]) out = out.split(m[1]).join(m[2]);
  }
  return out;
}

export function splitDialogue(text: string) {
  return text
    .replace(/([^\n“「『])([“「『])/g, "$1\n$2")
    .replace(/([”」』])([^\n”」』\s.,!?…~])/g, "$1\n$2")
    .split("\n");
}

export const isDialogue = (t: string) => /^[「『“"‘]/.test(t);

const splitSentences = (t: string) => t.replace(/([.!?…。！？]+["”’」』)]*)[ \t]+(?=\S)/g, "$1\n");

export type Para = { text: string; dialogue: boolean };
export type Block = { i: number; kind: "blank" } | { i: number; kind: "pending"; src: string } | { i: number; kind: "text"; src: string; keep: boolean; paras: Para[] };

export function buildBlocks(doc: Doc, s: Settings): Block[] {
  const f = s.flags;
  const out: Block[] = [];
  doc.lines.forEach((src, i) => {
    if (doc.keep[i] && src === "") {
      if (!f.removeBlank) out.push({ i, kind: "blank" });
      return;
    }
    const t = doc.tr[i];
    if (t == null) {
      out.push({ i, kind: "pending", src });
      return;
    }
    if (doc.keep[i]) {
      out.push({ i, kind: "text", src, keep: true, paras: [{ text: t, dialogue: false }] });
      return;
    }
    const rep = applyReplacements(t, s.replacements);
    let pieces = f.forceDialogue ? splitDialogue(rep) : [rep];
    if (f.forceSentence) pieces = pieces.map(p => (f.keepDialogueLines && isDialogue(p) ? p : splitSentences(p)));
    out.push({ i, kind: "text", src, keep: false, paras: pieces.filter(p => p.trim()).map(p => ({ text: p, dialogue: isDialogue(p) })) });
  });
  return out;
}

export function finalLines(doc: Doc, s: Settings) {
  const out: string[] = [];
  for (const b of buildBlocks(doc, s)) {
    if (b.kind === "blank") out.push("");
    else if (b.kind === "text") b.paras.forEach(p => out.push(p.text));
  }
  return out;
}
