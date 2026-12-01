import { useSyncExternalStore } from "react";

export type Theme = {
  bg: string;
  fg: string;
  accent: string;
  btnFg: string;
  font: string;
  fontSize: number;
  fontWeight: number;
  sidePad: number;
  lineHeight: number;
  paraGap: number;
  indent: number;
  origOpacity: number;
};

export type Flags = {
  strictModel: boolean;
  noAutoSave: boolean;
  jsExec: boolean;
  keepHanja: boolean;
  paged: boolean;
  vertTouch: boolean;
  noScrollFx: boolean;
  forceParaBreak: boolean;
  forceDialogue: boolean;
  forceSentence: boolean;
  keepDialogueLines: boolean;
  removeTitle: boolean;
  confirmRetranslate: boolean;
  joinSource: boolean;
  htmlStrip: boolean;
  gtranslate: boolean;
  gpron: boolean;
  originalFirst: boolean;
  removeBlank: boolean;
  charBreak: boolean;
  bottomPad: boolean;
};

export type Settings = {
  apiKeys: string;
  model: string;
  thinking: string;
  temperature: string;
  topP: string;
  chunkChars: number;
  prompt: string;
  note: string;
  replacements: string;
  theme: Theme;
  flags: Flags;
};

export const DEFAULT_PROMPT = `당신은 소설과 웹 문서를 옮기는 전문 번역가입니다. 입력된 원문(일본어, 중국어, 영어 등)을 자연스럽고 읽기 좋은 한국어로 번역하세요.

규칙
- 각 줄은 [번호]로 시작합니다. 출력도 같은 번호를 붙여 줄마다 하나씩 번역하세요. 줄을 합치거나 나누거나 빠뜨리지 마세요.
- 요약, 생략, 순화 없이 원문의 내용과 수위를 그대로 옮기세요.
- 인물별 말투, 존댓말과 반말의 관계, 고유명사 표기를 처음부터 끝까지 일관되게 유지하세요.
- 설명이나 주석, 번역가의 말은 덧붙이지 말고 번역문만 출력하세요.
- 이미 한국어인 줄은 그대로 두세요.
- 원문의 부호(…, ―, 「」 등)는 한국어 소설 표기에 맞게 자연스럽게 다듬으세요.`;

export const PRESETS: { name: string; theme: Pick<Theme, "bg" | "fg" | "accent" | "btnFg"> }[] = [
  { name: "연두", theme: { bg: "#f3f6ee", fg: "#1f261f", accent: "#a9d6a9", btnFg: "#1f261f" } },
  { name: "종이", theme: { bg: "#f4ecd8", fg: "#3b3226", accent: "#d9c79b", btnFg: "#3b3226" } },
  { name: "다크 그린", theme: { bg: "#1f261f", fg: "#ffffffe0", accent: "#3a5a3a", btnFg: "#f0f6f0" } },
  { name: "블랙", theme: { bg: "#121611", fg: "#fffffff0", accent: "#2b3a2b", btnFg: "#e8f0e8" } },
];

export const DEFAULT_THEME: Theme = { ...PRESETS[0].theme, font: "", fontSize: 16, fontWeight: 400, sidePad: 24, lineHeight: 1.5, paraGap: 8, indent: 1, origOpacity: 0 };

export const DEFAULT_FLAGS: Flags = {
  strictModel: false,
  noAutoSave: false,
  jsExec: false,
  keepHanja: false,
  paged: false,
  vertTouch: false,
  noScrollFx: false,
  forceParaBreak: false,
  forceDialogue: false,
  forceSentence: false,
  keepDialogueLines: false,
  removeTitle: false,
  confirmRetranslate: false,
  joinSource: false,
  htmlStrip: false,
  gtranslate: false,
  gpron: false,
  originalFirst: false,
  removeBlank: false,
  charBreak: false,
  bottomPad: false,
};

export const DEFAULTS: Settings = {
  apiKeys: "",
  model: "",
  thinking: "",
  temperature: "",
  topP: "",
  chunkChars: 12000,
  prompt: DEFAULT_PROMPT,
  note: "",
  replacements: "",
  theme: DEFAULT_THEME,
  flags: DEFAULT_FLAGS,
};

const KEY = "nt:settings";
let current: Settings = load();
const listeners = new Set<() => void>();

function merge(raw: Partial<Settings> & Record<string, unknown>): Settings {
  const base = { ...DEFAULTS, ...raw } as Settings;
  base.theme = { ...DEFAULT_THEME, ...(raw.theme ?? {}) };
  base.flags = { ...DEFAULT_FLAGS, ...(raw.flags ?? {}) };
  if (typeof base.thinking !== "string") base.thinking = "";
  return base;
}

function load(): Settings {
  try {
    return merge(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return DEFAULTS;
  }
}

export function getSettings() {
  return current;
}

export function saveSettings(next: Settings) {
  current = merge(next as unknown as Record<string, unknown>);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {}
  listeners.forEach(l => l());
}

export function useSettings() {
  return useSyncExternalStore(
    cb => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export const apiKeyList = (s: Settings) =>
  s.apiKeys
    .split(/[\n,]+/)
    .map(k => k.trim())
    .filter(Boolean);
