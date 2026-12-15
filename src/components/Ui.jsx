import { useId } from 'react'

export function Head({ e, t, p, children }) {
  return (
    <div className="hero">
      <div>
        <div className="eyebrow">{e}</div>
        <h1>{t}</h1>
        {p && <p>{p}</p>}
      </div>
      {children}
    </div>
  )
}

export function Metric({ n, l, d }) {
  return (
    <div className="card span3 metric">
      <div className="label">{l}</div>
      <div className="value">{n}</div>
      <div className="delta">{d}</div>
    </div>
  )
}

/** C9: グラフには必ず数値を併記し、表としても読めるようにする。 */
export function BarChart({ caption, rows, altIndex = -1 }) {
  const max = rows.reduce((m, r) => Math.max(m, r.value), 0) || 1
  return (
    <figure className="chart" role="group" aria-label={caption}>
      <div className="bar-chart">
        {rows.map((r, i) => (
          <div className="bar-wrap" key={r.label}>
            <span className="bar-value">{r.display ?? r.value}</span>
            <div
              className={'bar ' + (i === altIndex ? 'alt' : '')}
              style={{ height: `${Math.round((r.value / max) * 100)}%` }}
            />
            <span className="bar-label">{r.label}</span>
          </div>
        ))}
      </div>
      <figcaption className="visually-hidden">
        {caption}：
        {rows.map((r) => `${r.label} ${r.display ?? r.value}`).join('、')}
      </figcaption>
    </figure>
  )
}

export function Field({ label, hint, children, error }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errId = error ? `${id}-err` : undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      )}
      {children({ id, describedBy: [hintId, errId].filter(Boolean).join(' ') || undefined, invalid: Boolean(error) })}
      {error && (
        <p className="field-error" id={errId} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export function Notice({ children, tone = 'info' }) {
  return (
    <p className={'notice ' + tone} role="note">
      {children}
    </p>
  )
}

/** 色だけに頼らない状態表示（C9）。記号＋文言を必ず持つ。 */
export function Status({ tone = 'neutral', children }) {
  const mark = { ok: '●', warn: '▲', neutral: '○' }[tone] || '○'
  return (
    <span className={'status ' + tone}>
      <span aria-hidden="true">{mark}</span> {children}
    </span>
  )
}

export function Empty({ children }) {
  return <p className="empty">{children}</p>
}

/** C10: 900px 以下でサイドナビが消えるため、同じ項目をボトムタブへ退避する。 */
export function BottomTabs({ items, view, setView }) {
  return (
    <nav className="bottom-tabs" aria-label="画面切り替え（下部）">
      {items.map(({ id, label, Icon, disabled }) => (
        <button
          key={id}
          type="button"
          className={view === id ? 'active' : ''}
          aria-current={view === id ? 'page' : undefined}
          disabled={disabled}
          onClick={() => setView(id)}
        >
          <Icon size={17} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
