import { useCallback, useEffect, useRef, useState } from 'react'
import { getNote, parseNote, putNote, seedSim } from '../api.js'

const NOTE_ID = 'default'

export default function Notepad({ config, onSnapshot, snapshot }) {
  const [body, setBody] = useState('')
  const [version, setVersion] = useState(0)
  const [status, setStatus] = useState('idle')
  const [lines, setLines] = useState([])
  const timer = useRef(null)
  const parseTimer = useRef(null)
  const loaded = useRef(false)

  useEffect(() => {
    getNote(NOTE_ID)
      .then((n) => {
        setBody(n.body)
        setVersion(n.version)
        loaded.current = true
      })
      .catch((e) => setStatus(`load error: ${e.message}`))
  }, [])

  const runParse = useCallback((text) => {
    parseNote(text)
      .then((res) => setLines(res.lines || []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!loaded.current) return
    clearTimeout(parseTimer.current)
    parseTimer.current = setTimeout(() => runParse(body), 200)
    return () => clearTimeout(parseTimer.current)
  }, [body, runParse])

  const save = useCallback(
    (text) => {
      setStatus('saving…')
      putNote(text, NOTE_ID)
        .then((res) => {
          setVersion(res.version)
          setStatus(`saved v${res.version}`)
          if (res.snapshot) onSnapshot?.(res.snapshot)
        })
        .catch((e) => setStatus(`save error: ${e.message}`))
    },
    [onSnapshot],
  )

  useEffect(() => {
    if (!loaded.current) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => save(body), 450)
    return () => clearTimeout(timer.current)
  }, [body, save])

  async function onSeed(persona) {
    setStatus('seeding…')
    try {
      const res = await seedSim({ persona, seed: 42, days: persona === 'small' ? 7 : 45 })
      setBody((await getNote(NOTE_ID)).body)
      setVersion(res.version)
      onSnapshot?.(res.snapshot)
      setStatus(`seeded ${persona} v${res.version}`)
    } catch (e) {
      setStatus(`seed error: ${e.message}`)
    }
  }

  const symbol = config.currency_symbol || '₹'
  const totals = snapshot?.totals

  return (
    <section className="panel">
      <h2>Notepad</h2>
      <p className="hint">
        One transaction per line. Examples: <code>2026-12-10 -45.50 groceries lulu</code>,{' '}
        <code>+5000 salary</code>, optional <code>#category</code>. Currency {symbol}
        {config.currency}.
      </p>

      <div className="filters" style={{ marginBottom: '0.75rem' }}>
        <button type="button" className="btn" onClick={() => onSeed('small')}>
          Seed sample
        </button>
        <button type="button" className="btn" onClick={() => onSeed('young_saver')}>
          Seed young_saver
        </button>
        <button type="button" className="btn" onClick={() => onSeed('family')}>
          Seed family
        </button>
      </div>

      <textarea
        className="notepad"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        spellCheck={false}
        placeholder={'2026-12-10 -45.50 groceries lulu\n+5000 salary\n-12.5 coffee #food'}
        aria-label="Transaction notepad"
      />

      <div className="meta-row">
        <span>{status}</span>
        <span>version {version}</span>
        {totals && (
          <span>
            net {symbol}
            {Number(totals.net).toLocaleString()} · {totals.transaction_count} txns
          </span>
        )}
      </div>

      <div className="line-feedback" aria-live="polite">
        {lines.map((l) => {
          if (l.skipped) {
            return (
              <div key={l.line_no} className="skip">
                L{l.line_no}: skipped
              </div>
            )
          }
          if (!l.ok) {
            return (
              <div key={l.line_no} className="err">
                L{l.line_no}: {l.error}
              </div>
            )
          }
          return (
            <div key={l.line_no} className="ok">
              L{l.line_no}: {l.date} {l.direction === 'in' ? '+' : '-'}
              {l.amount} {l.description}
              {l.explicit_tag ? ` #${l.explicit_tag}` : ''}
            </div>
          )
        })}
      </div>
    </section>
  )
}
