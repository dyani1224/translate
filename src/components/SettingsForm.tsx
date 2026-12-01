import { useImperativeHandle, useState, type Ref } from "react";
import { MODEL_SUGGESTIONS } from "../lib/gemini";
import { DEFAULT_FLAGS, DEFAULT_PROMPT, DEFAULT_THEME, PRESETS, getSettings, saveSettings, type Flags, type Settings, type Theme } from "../lib/settings";
import { FL, Sub, Toggle } from "./Controls";

export type FormHandle = { commit: () => void };

const FONTS = ["Pretendard", "Noto Sans KR", "Noto Serif KR", "Nanum Myeongjo", "Nanum Gothic", "Gowun Batang", "Gowun Dodum", "IBM Plex Sans KR", "Hahmlet", "Song Myung"];

const numText = (v: number, d: number) => (v === d ? "" : String(v));
const toNum = (v: string, d: number, min: number, max: number) => {
  const n = Number(v);
  return v.trim() === "" || !Number.isFinite(n) ? d : Math.min(max, Math.max(min, n));
};

export default function SettingsForm({ ref, basicOpen, onBasicToggle }: { ref: Ref<FormHandle>; basicOpen: boolean; onBasicToggle: (o: boolean) => void }) {
  const [draft, setDraft] = useState<Settings>(() => getSettings());
  const [raw, setRaw] = useState<Record<string, string>>(() => {
    const t = getSettings().theme;
    return {
      origOpacity: numText(Math.round(t.origOpacity * 100), 0),
      fontSize: numText(t.fontSize, DEFAULT_THEME.fontSize),
      fontWeight: numText(t.fontWeight, DEFAULT_THEME.fontWeight),
      sidePad: numText(t.sidePad, DEFAULT_THEME.sidePad),
      lineHeight: numText(t.lineHeight, DEFAULT_THEME.lineHeight),
      paraGap: numText(t.paraGap, DEFAULT_THEME.paraGap),
      indent: numText(t.indent, DEFAULT_THEME.indent),
    };
  });
  const [saved, setSaved] = useState("");

  const set = (patch: Partial<Settings>) => setDraft(d => ({ ...d, ...patch }));
  const setTheme = (patch: Partial<Theme>) => setDraft(d => ({ ...d, theme: { ...d.theme, ...patch } }));
  const flag = (k: keyof Flags) => ({ checked: draft.flags[k], onChange: (v: boolean) => setDraft(d => ({ ...d, flags: { ...d.flags, [k]: v } })) });
  const num = (k: string) => ({ value: raw[k] ?? "", onChange: (v: string) => setRaw(r => ({ ...r, [k]: v })) });

  function build(): Settings {
    return {
      ...draft,
      theme: {
        ...draft.theme,
        origOpacity: toNum(raw.origOpacity, 0, 0, 100) / 100,
        fontSize: toNum(raw.fontSize, DEFAULT_THEME.fontSize, 8, 60),
        fontWeight: toNum(raw.fontWeight, DEFAULT_THEME.fontWeight, 100, 900),
        sidePad: toNum(raw.sidePad, DEFAULT_THEME.sidePad, 0, 200),
        lineHeight: toNum(raw.lineHeight, DEFAULT_THEME.lineHeight, 0.8, 4),
        paraGap: toNum(raw.paraGap, DEFAULT_THEME.paraGap, 0, 80),
        indent: toNum(raw.indent, DEFAULT_THEME.indent, 0, 8),
      },
    };
  }

  function commit() {
    saveSettings(build());
  }
  useImperativeHandle(ref, () => ({ commit }));

  function save(label: string) {
    commit();
    setSaved(label);
    setTimeout(() => setSaved(""), 1600);
  }

  const SaveBtn = ({ id }: { id: string }) => (
    <button type="button" className="tr-btn" onClick={() => save(id)}>
      {saved === id ? "저장했어요" : "저장"}
    </button>
  );

  return (
    <>
      <details className="tr-box" open={basicOpen} onToggle={e => onBasicToggle(e.currentTarget.open)}>
        <summary>기본 설정</summary>
        <div className="tr-body">
          <FL area rows={7} label={"키 목록 (줄 단위로 구분, 구글 AI 스튜디오 지원)\n예시:\nAIzaSyABC...\nAIzaSyDEF..."} value={draft.apiKeys} onChange={v => set({ apiKeys: v })} />
          <Sub title="모델 설정">
            <div className="tr-grid">
              <FL inputMode="decimal" label="온도 (기본: 1.0)" value={draft.temperature} onChange={v => set({ temperature: v })} />
              <FL inputMode="decimal" label="top-P (기본: 0.8)" value={draft.topP} onChange={v => set({ topP: v })} />
              <div className="tr-span">
                <FL list={MODEL_SUGGESTIONS} label="AI 모델 종류 (기본: 자동)" value={draft.model} onChange={v => set({ model: v })} />
              </div>
              <div className="tr-span">
                <FL list={["minimal", "low", "medium", "high"]} label="추론 레벨 (FAQ 참고)" value={draft.thinking} onChange={v => set({ thinking: v })} />
              </div>
              <Toggle span label="오류가 나도 다른 모델 쓰지 않기" small="많은 키 필요" {...flag("strictModel")} />
              <Toggle span label="번역 시 설정 저장하지 않기" {...flag("noAutoSave")} />
            </div>
          </Sub>
          <Sub title="기타 설정">
            <div className="tr-grid">
              <Toggle span label="JS 실행" small="보안 취약, 작동 미보장" {...flag("jsExec")} disabled />
            </div>
          </Sub>
          <SaveBtn id="basic" />
        </div>
      </details>

      <details className="tr-box">
        <summary>프롬프트 설정</summary>
        <div className="tr-body">
          <Sub title="시스템 프롬프트" open>
            <fieldset className="tr-legend">
              <legend>시스템 프롬프트</legend>
              <textarea className="tr-textarea" aria-label="시스템 프롬프트" value={draft.prompt} onChange={e => set({ prompt: e.target.value })} />
            </fieldset>
          </Sub>
          <Sub title="기본 시스템 프롬프트">
            <div className="tr-default-prompt">{DEFAULT_PROMPT}</div>
            <div>
              <button type="button" className="tr-mini" onClick={() => set({ prompt: DEFAULT_PROMPT })}>
                이 내용으로 되돌리기
              </button>
            </div>
          </Sub>
          <Sub title="번역 노트">
            <FL area label={"인물 이름, 말투, 고유명사 표기를 적어 주세요\n예) 田中 = 다나카, 주인공은 반말"} value={draft.note} onChange={v => set({ note: v })} />
          </Sub>
          <Sub title="치환 목록">
            <FL area label={"번역이 끝난 글에서 바꿀 말 (한 줄에 하나)\n형식: 바꿀말=>새말"} value={draft.replacements} onChange={v => set({ replacements: v })} />
          </Sub>
          <SaveBtn id="prompt" />
        </div>
      </details>

      <details className="tr-box">
        <summary>테마 설정</summary>
        <div className="tr-body">
          <div className="tr-field">
            <span className="tr-label">색상 프리셋</span>
            <div className="tr-swatches">
              {PRESETS.map(p => (
                <button key={p.name} type="button" className="tr-mini" style={{ background: p.theme.bg, color: p.theme.fg }} onClick={() => setTheme(p.theme)}>
                  {p.name}
                </button>
              ))}
            </div>
          </div>
          <div className="tr-grid">
            <FL label="글자 색 (예: #ffffffe0)" value={draft.theme.fg} onChange={v => setTheme({ fg: v })} />
            <FL label="배경 색 (예: #121611)" value={draft.theme.bg} onChange={v => setTheme({ bg: v })} />
            <div className="tr-span">
              <FL list={FONTS} label="폰트 종류 (이름 또는 파일 주소)" value={draft.theme.font} onChange={v => setTheme({ font: v })} />
            </div>
            <FL inputMode="decimal" label="원문 투명도 (기본: 0%)" {...num("origOpacity")} />
            <FL inputMode="decimal" label="글자 크기 (기본: 16px)" {...num("fontSize")} />
            <FL inputMode="decimal" label="글자 두께 (기본: 400)" {...num("fontWeight")} />
            <FL inputMode="decimal" label="좌우 간격 (기본: 24px)" {...num("sidePad")} />
          </div>
          <div className="tr-grid tr-grid-3">
            <FL inputMode="decimal" label="줄 간격 (기본: 1.5)" {...num("lineHeight")} />
            <FL inputMode="decimal" label="문장 간격 (기본: 8px)" {...num("paraGap")} />
            <FL inputMode="decimal" label="들여쓰기 (기본: 1)" {...num("indent")} />
          </div>
          <div className="tr-grid">
            <Toggle label="한자/일본어 병기 유지" {...flag("keepHanja")} />
            <Toggle label="페이지로 보기" {...flag("paged")} />
            <Toggle label="좌우 대신 상하 터치로 페이지 넘김" {...flag("vertTouch")} />
            <Toggle label="스크롤 효과 끄기" {...flag("noScrollFx")} />
            <Toggle label="문단 강제 띄우기" {...flag("forceParaBreak")} />
            <Toggle label="대사 강제 띄우기" {...flag("forceDialogue")} />
            <Toggle label="문장 강제 개행" {...flag("forceSentence")} />
            <Toggle label="대사는 개행 유지" {...flag("keepDialogueLines")} />
          </div>
          <Sub title="기타 설정">
            <div className="tr-grid">
              <Toggle label="제목 제거" {...flag("removeTitle")} />
              <Toggle label="재번역 시 확인" {...flag("confirmRetranslate")} />
              <Toggle label="원문의 개행 제거" {...flag("joinSource")} />
              <Toggle label="다운 시 HTML 제거" {...flag("htmlStrip")} />
              <Toggle label="원문에 구글 번역 추가" {...flag("gtranslate")} />
              <Toggle label="원문에 구글 발음 추가" {...flag("gpron")} />
              <Toggle label="원문부터 보기" small="새로고침 필요" {...flag("originalFirst")} />
              <Toggle label="빈 줄 제거" {...flag("removeBlank")} />
              <Toggle label="글자 단위 줄바꿈" {...flag("charBreak")} />
              <Toggle label="사이트 최하단 여백 추가" {...flag("bottomPad")} />
            </div>
          </Sub>
          <div>
            <button
              type="button"
              className="tr-mini"
              onClick={() => {
                setDraft(d => ({ ...d, theme: DEFAULT_THEME, flags: { ...DEFAULT_FLAGS, strictModel: d.flags.strictModel, noAutoSave: d.flags.noAutoSave, jsExec: d.flags.jsExec } }));
                setRaw({ origOpacity: "", fontSize: "", fontWeight: "", sidePad: "", lineHeight: "", paraGap: "", indent: "" });
              }}
            >
              테마 초기화
            </button>
          </div>
          <SaveBtn id="theme" />
        </div>
      </details>
    </>
  );
}
