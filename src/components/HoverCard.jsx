import { useEffect, useId, useRef, useState } from 'react'

/**
 * Hover/focus explanation card (Screens 4, 5, 8).
 *
 * The body is LLM-written, so it loads on demand — `load` is called the first
 * time the card opens and its result is cached. Grounding is rendered as a
 * footer: an explanation the user cannot trace back to a source is not one
 * they should act on.
 */
export default function HoverCard({ load, children, placement = 'bottom', label = 'why' }) {
  const [open, setOpen] = useState(false)
  const [content, setContent] = useState(null)
  const [loading, setLoading] = useState(false)
  const requested = useRef(false)
  const closeTimer = useRef(null)
  const id = useId()

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const show = () => {
    clearTimeout(closeTimer.current)
    setOpen(true)
    if (!requested.current) {
      requested.current = true
      setLoading(true)
      Promise.resolve(load()).then((result) => {
        setContent(result)
        setLoading(false)
      })
    }
  }

  // small grace period so the pointer can travel into the card
  const hide = () => {
    closeTimer.current = setTimeout(() => setOpen(false), 120)
  }

  return (
    <span
      className="hovercard"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      <button
        type="button"
        className="hovercard__trigger"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => {
          e.stopPropagation()
          if (open) setOpen(false)
          else show()
        }}
      >
        {children ?? (
          <>
            {label} <span aria-hidden="true">▸</span>
          </>
        )}
      </button>

      {open && (
        <span className={`hovercard__panel hovercard__panel--${placement}`} id={id} role="tooltip">
          {loading && (
            <span className="hovercard__loading">
              <span className="dots"><i /><i /><i /></span> writing explanation…
            </span>
          )}

          {!loading && content && (
            <>
              {content.checks?.length > 0 && (
                <ul className="checklist">
                  {content.checks.map((c, i) => (
                    <li key={i} className={c.ok ? 'is-ok' : 'is-not'}>
                      <span aria-hidden="true">{c.ok ? '✓' : '✕'}</span> {c.label}
                    </li>
                  ))}
                </ul>
              )}

              <p className="hovercard__text">{content.text}</p>

              {content.grounding?.length > 0 && (
                <span className="hovercard__grounding">
                  <span className="hovercard__grounding-title">Grounded in</span>
                  {content.grounding.map((g, i) => (
                    <code key={i}>{g}</code>
                  ))}
                </span>
              )}
            </>
          )}
        </span>
      )}
    </span>
  )
}
