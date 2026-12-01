import { useId, type ReactNode } from "react";

export function FL({ label, value, onChange, list, area, inputMode, rows }: { label: string; value: string; onChange: (v: string) => void; list?: string[]; area?: boolean; inputMode?: "decimal" | "numeric" | "text"; rows?: number }) {
  const id = useId();
  const has = value !== "";
  const common = { id, "aria-label": label, placeholder: label, value, className: `${area ? "tr-textarea" : "tr-input"}${has ? " has" : ""}` };
  return (
    <div className="tr-fl">
      {area ? (
        <textarea {...common} rows={rows} spellCheck={false} autoComplete="off" onChange={e => onChange(e.target.value)} />
      ) : (
        <input {...common} inputMode={inputMode} list={list ? id + "-l" : undefined} autoComplete="off" spellCheck={false} onChange={e => onChange(e.target.value)} />
      )}
      {has && (
        <span className="tr-fl-label" aria-hidden>
          {label}
        </span>
      )}
      {list && (
        <datalist id={id + "-l"}>
          {list.map(o => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
    </div>
  );
}

export function Toggle({ label, small, checked, onChange, disabled, span }: { label: ReactNode; small?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; span?: boolean }) {
  return (
    <label className={`tr-toggle${span ? " tr-span" : ""}`}>
      <span>
        {label}
        {small && <small>({small})</small>}
      </span>
      <input type="checkbox" role="switch" className="tr-switch" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
    </label>
  );
}

export function Sub({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="tr-box" open={open}>
      <summary>{title}</summary>
      <div className="tr-body">{children}</div>
    </details>
  );
}
