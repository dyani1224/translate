import { apiKeyList, type Settings } from "./settings";

export const AUTO_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
export const MODEL_SUGGESTIONS = ["gemini-3-flash-preview", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"];

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const cooldown = new Map<string, number>();
let rotate = 0;

class Fatal extends Error {}

export function modelOrder(s: Settings) {
  const wanted = s.model.split(/[\n,]+/).map(m => m.trim()).filter(Boolean);
  if (s.flags.strictModel && wanted.length) return [...new Set(wanted)];
  return [...new Set([...wanted, ...AUTO_MODELS])];
}

const LEVELS = ["minimal", "low", "medium", "high"];

function thinkingConfig(model: string, raw: string) {
  const v = raw.trim().toLowerCase();
  const num = /^\d+$/.test(v) ? Number(v) : null;
  if (/gemini-3/.test(model)) {
    if (LEVELS.includes(v)) return { thinkingLevel: v };
    if (num != null) return { thinkingLevel: num <= 0 ? "minimal" : num < 4000 ? "low" : num < 16000 ? "medium" : "high" };
    return { thinkingLevel: "minimal" };
  }
  if (/gemini-2\.5/.test(model)) {
    const pro = /pro/.test(model);
    const table: Record<string, number> = { minimal: pro ? 128 : 0, low: 1024, medium: 8192, high: 24576 };
    const budget = num != null ? (pro ? Math.max(128, num) : num) : (table[v] ?? table.minimal);
    return { thinkingBudget: budget };
  }
  return undefined;
}

const SAFETY = ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT", "HARM_CATEGORY_CIVIC_INTEGRITY"].map(category => ({
  category,
  threshold: "BLOCK_NONE",
}));

async function errorMessage(res: Response) {
  try {
    const body = await res.json();
    return String(body?.error?.message ?? res.statusText).slice(0, 200);
  } catch {
    return res.statusText;
  }
}

async function once(model: string, key: string, system: string, user: string, s: Settings, signal: AbortSignal, onText: (t: string) => void) {
  const num = (v: string, d: number) => (v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
  const generationConfig: Record<string, unknown> = { temperature: num(s.temperature, 1.0), topP: num(s.topP, 0.8), maxOutputTokens: 65000 };
  const thinking = thinkingConfig(model, s.thinking);
  if (thinking) generationConfig.thinkingConfig = thinking;
  const res = await fetch(`${BASE}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig,
      safetySettings: SAFETY,
    }),
  });
  if (!res.ok || !res.body) {
    const msg = await errorMessage(res);
    const err = new Error(msg) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let text = "";
  let finish = "";
  let blocked = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = pending.search(/\r?\n\r?\n/)) >= 0) {
      const block = pending.slice(0, cut);
      pending = pending.slice(cut).replace(/^\r?\n\r?\n/, "");
      const data = block.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("");
      if (!data) continue;
      let json: any;
      try {
        json = JSON.parse(data);
      } catch {
        continue;
      }
      if (json.promptFeedback?.blockReason) blocked = json.promptFeedback.blockReason;
      const cand = json.candidates?.[0];
      if (cand?.finishReason) finish = cand.finishReason;
      for (const part of cand?.content?.parts ?? []) {
        if (part.thought) continue;
        if (typeof part.text === "string") text += part.text;
      }
      onText(text);
    }
  }
  if (!text.trim() && (blocked || finish === "SAFETY" || finish === "PROHIBITED_CONTENT" || finish === "OTHER")) {
    const err = new Error(`검열로 막혔어요 (${blocked || finish})`) as Error & { status: number };
    err.status = 451;
    throw err;
  }
  return { text, finish: finish || "STOP" };
}

export type GenerateOpts = {
  system: string;
  user: string;
  settings: Settings;
  signal: AbortSignal;
  onText: (t: string) => void;
  onStatus: (msg: string) => void;
};

export async function generate(o: GenerateOpts) {
  const keys = apiKeyList(o.settings);
  if (!keys.length) throw new Fatal("설정에서 Gemini API 키를 먼저 입력해 주세요");
  const models = modelOrder(o.settings);
  const combos: { model: string; key: string; tag: string }[] = [];
  for (const model of models) keys.forEach((key, i) => combos.push({ model, key, tag: `${model}|${i}` }));
  const ready = combos.filter(c => (cooldown.get(c.tag) ?? 0) < Date.now());
  const list = ready.length ? ready : combos;
  const start = rotate++ % keys.length;
  const ordered = list.sort((a, b) => models.indexOf(a.model) - models.indexOf(b.model) || ((keys.indexOf(a.key) - start + keys.length) % keys.length) - ((keys.indexOf(b.key) - start + keys.length) % keys.length));

  let lastErr = "";
  for (const c of ordered) {
    for (let retry = 0; retry < 2; retry++) {
      if (o.signal.aborted) throw new DOMException("aborted", "AbortError");
      o.onStatus(`${c.model} 로 번역 중`);
      try {
        return { ...(await once(c.model, c.key, o.system, o.user, o.settings, o.signal, o.onText)), model: c.model };
      } catch (e) {
        if (o.signal.aborted || (e as Error).name === "AbortError") throw new DOMException("aborted", "AbortError");
        const status = (e as { status?: number }).status ?? 0;
        lastErr = (e as Error).message;
        if (status === 429) {
          cooldown.set(c.tag, Date.now() + 60_000);
          o.onStatus(`${c.model} 요청 한도 초과, 다른 모델·키로 넘어가요`);
          break;
        }
        if (status === 503 || status === 500 || status === 0) {
          if (retry === 0) {
            o.onStatus(`${c.model} 응답 지연, 잠시 뒤 다시 시도해요`);
            await new Promise(r => setTimeout(r, 2500));
            continue;
          }
          break;
        }
        if (status === 400 && /API key/i.test(lastErr)) {
          cooldown.set(c.tag, Date.now() + 3600_000);
          lastErr = "API 키가 올바르지 않아요";
          break;
        }
        if (status === 403) {
          cooldown.set(c.tag, Date.now() + 3600_000);
          lastErr = "이 API 키로는 사용할 수 없어요 (" + lastErr + ")";
          break;
        }
        break;
      }
    }
  }
  throw new Fatal(lastErr ? `번역하지 못했어요: ${lastErr}` : "번역하지 못했어요");
}
