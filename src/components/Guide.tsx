import type { Meta } from "../lib/db";

const faq: [string, string][] = [
  ["번역이 마음에 안 들어요. 이름이나 말투가 달라요.", "프롬프트 설정의 번역 노트에 인물 이름과 말투를 적어 주세요. 모델을 바꾸거나 시스템 프롬프트를 고쳐도 도움이 돼요."],
  ["원문과 나란히 보고 싶어요.", "테마 설정에서 원문 투명도를 올리면 번역 문단 아래에 원문이 함께 나와요."],
  ["다크 모드가 있나요?", "테마 설정의 색상 프리셋에서 다크 그린이나 블랙을 고르면 돼요. 글자 색과 배경 색은 직접 입력할 수도 있어요."],
  ["번역하다 멈추면 어떻게 되나요?", "번역된 줄까지는 기록에 저장돼 있어요. 같은 주소로 다시 번역을 시작하면 빠진 줄부터 이어서 번역해요."],
  ["한도에 걸려요.", "Gemini 무료 키는 모델마다 하루 요청 수가 정해져 있어요. 키를 여러 개 넣거나 다른 모델을 적어 두면 한도가 찰 때 자동으로 넘어가요."],
  ["키는 어디에 저장되나요?", "입력한 키와 번역 기록은 이 브라우저에만 저장되고, 번역은 이 브라우저에서 Gemini로 직접 요청해요. 페이지 원문을 가져올 때만 이 사이트의 서버를 거쳐요."],
];

export default function Guide({ history, onOpen, onRemove, onClear }: { history: Meta[]; onOpen: (m: Meta) => void; onRemove: (m: Meta) => void; onClear: () => void }) {
  return (
    <section className="tr-box tr-guide">
      <div>
        <p style={{ margin: 0 }}>
          <b>처음이라면 기본 설정에서 Gemini API 키를 먼저 입력해 주세요.</b>
        </p>
        <p style={{ margin: "4px 0 0" }}>그다음 번역할 글이나 페이지 주소를 넣고 번역 시작을 누르면 돼요. 주소창에서 이 사이트 주소 뒤에 번역할 주소를 이어 붙여도 바로 시작해요.</p>
      </div>

      <details>
        <summary>API 키 만드는 방법</summary>
        <div>
          <ol style={{ margin: 0, paddingLeft: "1.2em" }}>
            <li>
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                Google AI Studio
              </a>
              에 구글 계정으로 로그인해요.
            </li>
            <li>API 키 만들기를 눌러 키를 만들어요.</li>
            <li>복사한 키를 기본 설정의 API 키 칸에 붙여넣어요. 기기마다 한 번씩만 입력하면 돼요.</li>
          </ol>
        </div>
      </details>

      <details>
        <summary>번역할 수 있는 것</summary>
        <div>
          <ul>
            <li>소설가가 되자, 하멜른, 카쿠요무, RoyalRoad, AO3 같은 소설 사이트는 본문만 뽑아 이전 편, 다음 편으로 넘겨 볼 수 있어요.</li>
            <li>그 밖의 웹페이지는 본문으로 보이는 부분을 뽑아 번역해요.</li>
            <li>글을 직접 붙여넣거나 .txt, .srt 파일을 올려도 돼요. 자막(srt)은 시간 정보를 그대로 두고 대사만 번역해요.</li>
          </ul>
        </div>
      </details>

      <details open={history.length > 0}>
        <summary>번역 기록 ({history.length})</summary>
        <div>
          {history.length === 0 && <p style={{ margin: 0, opacity: 0.65 }}>아직 번역한 글이 없어요.</p>}
          {history.map(m => (
            <div className="tr-hist" key={m.key}>
              <button type="button" className="tr-open" onClick={() => onOpen(m)}>
                <span className="tr-t">{m.title || m.url}</span>
                <span className="tr-s">
                  {m.done}/{m.total}줄 · {new Date(m.ts).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                </span>
              </button>
              <button type="button" className="tr-mini" onClick={() => onRemove(m)} aria-label={`${m.title} 기록 삭제`}>
                삭제
              </button>
            </div>
          ))}
          {history.length > 0 && (
            <div style={{ paddingTop: 10 }}>
              <button type="button" className="tr-mini" onClick={onClear}>
                기록 모두 지우기
              </button>
            </div>
          )}
        </div>
      </details>

      <h2>자주 묻는 질문</h2>
      {faq.map(([q, a]) => (
        <div key={q}>
          <div className="tr-q">Q. {q}</div>
          <p className="tr-a">{a}</p>
        </div>
      ))}
    </section>
  );
}
