import type { Doc } from "./db";

type Result = { t: string; r: string };

async function ask(q: string, signal: AbortSignal): Promise<Result | null> {
  try {
    const res = await fetch(`/api/gt?q=${encodeURIComponent(q.slice(0, 1200))}`, { signal });
    if (!res.ok) return null;
    return (await res.json()) as Result;
  } catch {
    return null;
  }
}

export async function fillGoogle(doc: Doc, want: { t: boolean; r: boolean }, signal: AbortSignal, onUpdate: () => void) {
  doc.gt ??= doc.lines.map(() => null);
  doc.gp ??= doc.lines.map(() => null);
  const todo: number[] = [];
  doc.lines.forEach((l, i) => {
    if (doc.keep[i] || !l.trim()) return;
    if ((want.t && doc.gt![i] == null) || (want.r && doc.gp![i] == null)) todo.push(i);
  });
  let cursor = 0;
  let failures = 0;
  const worker = async () => {
    while (cursor < todo.length && !signal.aborted && failures < 5) {
      const i = todo[cursor++];
      const r = await ask(doc.lines[i], signal);
      if (!r) {
        failures++;
        continue;
      }
      doc.gt![i] = r.t || "";
      doc.gp![i] = r.r || "";
      onUpdate();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}
