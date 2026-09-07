import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../store/AppStore'
import { extractProfile, PROFILE_FIELDS } from '../llm/extractProfile'
import { inr } from '../utils/format'

/** Screen 2 — the one screen where the model does the work: free text in, typed struct out. */
export default function AdvisorChat() {
  const navigate = useNavigate()
  const { messages, profile, expecting, profileComplete, dispatch, insights } = useApp()
  const [draft, setDraft] = useState('')
  const [thinking, setThinking] = useState(false)
  const [justCaptured, setJustCaptured] = useState([])
  const scrollRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, thinking])

  async function send(e) {
    e?.preventDefault()
    const text = draft.trim()
    if (!text || thinking) return

    setDraft('')
    setJustCaptured([])
    dispatch({ type: 'chat/append', message: { id: `u${Date.now()}`, role: 'user', text } })
    setThinking(true)

    const result = await extractProfile({ message: text, profile, expecting, history: messages })

    dispatch({
      type: 'chat/turn',
      message: { id: `a${Date.now()}`, role: 'assistant', text: result.reply },
      profile: result.profile,
      expecting: result.expecting,
    })
    setJustCaptured(result.captured)
    setThinking(false)
    inputRef.current?.focus()
  }

  return (
    <div className="screen screen--chat">
      <div className="screen__head">
        <div>
          <h1>Let's shape the plan</h1>
          <p className="screen__sub">
            Answer in your own words — I'll pull the structured fields out as we go.
          </p>
        </div>
      </div>

      <div className="chat-layout">
        <section className="card card--chat">
          <div className="card__head">
            <h2>Advisor</h2>
            <span className="tag tag--llm">LLM extraction</span>
          </div>

          <div className="chat-scroll" ref={scrollRef}>
            {messages.map((m) => (
              <div key={m.id} className={`bubble bubble--${m.role}`}>
                {m.role === 'assistant' && <span className="bubble__who">Advisor</span>}
                <p>{m.text}</p>
              </div>
            ))}
            {thinking && (
              <div className="bubble bubble--assistant bubble--thinking">
                <span className="dots"><i /><i /><i /></span>
              </div>
            )}
          </div>

          <form className="composer" onSubmit={send}>
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={profileComplete ? 'All captured — continue on the right' : 'Type a reply…'}
              disabled={thinking}
              aria-label="Your reply"
            />
            <button type="submit" disabled={!draft.trim() || thinking} aria-label="Send">
              →
            </button>
          </form>
        </section>

        <aside className="card card--profile">
          <div className="card__head">
            <h2>Profile</h2>
            <span className="legend-note">
              {PROFILE_FIELDS.filter((f) => profile[f.key] !== null && profile[f.key] !== undefined).length} of{' '}
              {PROFILE_FIELDS.length} captured
            </span>
          </div>

          {/* Values live only in memory for this screen — nothing here is displayed or persisted;
              they're shown for review on the next screen once every field is captured. */}
          <ul className="profile-list">
            {PROFILE_FIELDS.map((f) => {
              const filled = profile[f.key] !== null && profile[f.key] !== undefined
              return (
                <li
                  key={f.key}
                  className={`${filled ? 'is-filled' : ''} ${justCaptured.includes(f.key) ? 'is-new' : ''} ${expecting === f.key ? 'is-asking' : ''}`}
                >
                  <span className="profile-list__check" aria-hidden="true">
                    {filled ? '✓' : '▢'}
                  </span>
                  <span className="profile-list__label">{f.label}</span>
                  <span className="profile-list__value">{filled ? 'captured' : '…'}</span>
                </li>
              )
            })}
          </ul>

          <div className="profile-foot">
            <p className="hint">
              Your measured surplus is <strong>{inr(insights.avgSurplus)}/mo</strong> — the advisor uses it to sanity-check
              what you commit.
            </p>
            <button className="btn btn--primary btn--block" disabled={!profileComplete} onClick={() => navigate('/confirm')}>
              Continue ▸
            </button>
            {!profileComplete && <span className="hint hint--center">Enabled once every field is captured</span>}
          </div>
        </aside>
      </div>
    </div>
  )
}
