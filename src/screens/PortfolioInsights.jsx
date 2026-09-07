import { useMemo, useRef, useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import { useApp } from '../store/AppStore'
import { projectPlan } from '../engine/projection'
import { askDocuments, deleteDocument, uploadDocuments } from '../llm/documentRag'
import { inr, inrCompact, pct } from '../utils/format'

const SUGGESTED_DOC_QUESTIONS = [
  'Does this match my recorded plan?',
  'What stands out about my spending or cash flow?',
  'Any upcoming maturities or renewals I should know about?',
  'Summarise the key numbers in this document',
]

const VEHICLE_LABEL = { mutualFund: 'Mutual Funds', stock: 'Direct Stocks', debt: 'Debt', gold: 'Gold' }
const VEHICLE_COLOR = { mutualFund: 'var(--c-equity)', stock: 'var(--c-cash)', debt: 'var(--c-debt)', gold: 'var(--c-gold)' }
const VEHICLE_KEYS = ['mutualFund', 'stock', 'debt', 'gold']

/** Which of the 4 target-allocation buckets a holding counts toward. */
function holdingBucket(h) {
  if (h.assetClass === 'equity') return h.holdingType === 'stock' ? 'stock' : 'mutualFund'
  if (h.assetClass === 'debt') return 'debt'
  if (h.assetClass === 'gold') return 'gold'
  return null
}

/**
 * Screen 6 — the full picture: current holdings against the agent's target
 * allocation, a switch/reinvest/hold call for each existing holding, the
 * plan you set up, and a projection that (unlike Screen 5's) counts your
 * existing corpus alongside new contributions. Falls back to a plan-only
 * view when no portfolio was connected.
 */
export default function PortfolioInsights() {
  const { portfolio, investmentPlan, profile, plan, selectedFund, personal } = useApp()
  const [holdingActions, setHoldingActions] = useState({})

  const { currentAllocation, targetAllocation, rebalancing } = investmentPlan
  const hasPortfolio = currentAllocation.total > 0

  // Combines the existing corpus with the term/amount actually chosen on
  // Screen 5 — projectPlan is the same engine Screen 5 uses, just with the
  // existing portfolio added as a starting lump sum.
  const dive = useMemo(
    () =>
      projectPlan({
        monthly: plan.monthly,
        years: plan.termYears,
        expectedReturn: investmentPlan.projection.expectedReturn,
        target: profile.target,
        lumpSum: currentAllocation.total,
      }),
    [plan, investmentPlan.projection.expectedReturn, profile.target, currentAllocation.total],
  )

  const canSwitch = rebalancing.strategy !== 'divert_surplus_only'

  function suggestedAction(bucket) {
    if (!canSwitch || !bucket) return 'reinvest'
    const drift = (currentAllocation[bucket] ?? 0) - (targetAllocation[bucket] ?? 0)
    return drift > 8 ? 'switch' : 'reinvest'
  }

  function actionFor(key, bucket) {
    return holdingActions[key] ?? suggestedAction(bucket)
  }

  function setAction(key, action) {
    setHoldingActions((a) => ({ ...a, [key]: action }))
  }

  const planContext = {
    goal: profile.goal,
    targetAmount: profile.target,
    horizonYears: plan.termYears,
    monthlyCommitment: plan.monthly,
    recommendedFund: selectedFund.name,
    riskTolerance: profile.risk,
    location: personal.location,
    targetAllocation,
    currentAllocation: hasPortfolio ? currentAllocation : null,
    rebalancingStrategy: rebalancing.strategy,
  }

  return (
    <div className="screen">
      <div className="screen__head">
        <div>
          <h1>{personal.name ? `${personal.name}, here's` : "Here's"} the full picture</h1>
          <p className="screen__sub">
            {hasPortfolio
              ? `Your imported portfolio, weighed against the agent's target allocation.`
              : `No existing portfolio was connected — this is your plan on its own.`}
          </p>
        </div>
        <div className="stat-row">
          {hasPortfolio && (
            <div className="stat">
              <span className="stat__label">Current portfolio</span>
              <span className="stat__value">{inr(currentAllocation.total)}</span>
            </div>
          )}
          <div className="stat stat--accent">
            <span className="stat__label">Projected at {plan.termYears}y</span>
            <span className="stat__value">{inrCompact(dive.base.value)}</span>
          </div>
        </div>
      </div>

      <div className="insights-layout">
        <section className="card">
          <div className="card__head">
            <h2>Your plan</h2>
            <span className="tag tag--rule">agent-researched</span>
          </div>
          <ul className="signal-list">
            <li className="signal signal--good">
              <strong>
                {inr(plan.monthly)}/mo into {selectedFund.name}
              </strong>
              <span>for {plan.termYears} years, following the target mix below</span>
            </li>
            <li className={`signal signal--${rebalancing.strategy === 'divert_surplus_only' ? 'info' : 'warn'}`}>
              <strong>{rebalancing.recommendedFund}</strong>
              <span>{rebalancing.explanation}</span>
            </li>
          </ul>
        </section>

        <section className="card">
          <div className="card__head">
            <h2>{hasPortfolio ? 'Current mix vs target' : 'Target allocation'}</h2>
          </div>
          <div className="mix-layout">
            {hasPortfolio && (
              <div className="chart" style={{ height: 160, width: 160 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={VEHICLE_KEYS.map((k) => ({ key: k, value: currentAllocation[k] })).filter((m) => m.value > 0)}
                      dataKey="value"
                      nameKey="key"
                      cx="50%"
                      cy="50%"
                      startAngle={90}
                      endAngle={-270}
                      innerRadius={42}
                      outerRadius={66}
                      paddingAngle={2}
                      strokeWidth={0}
                      isAnimationActive={false}
                    >
                      {VEHICLE_KEYS.filter((k) => currentAllocation[k] > 0).map((k) => (
                        <Cell key={k} fill={VEHICLE_COLOR[k]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
            <ul className="drift-list">
              {VEHICLE_KEYS.map((k) => {
                const drift = Number(((currentAllocation[k] ?? 0) - targetAllocation[k]).toFixed(1))
                return (
                  <li key={k}>
                    <span className="swatch" style={{ background: VEHICLE_COLOR[k] }} />
                    <span className="drift-list__name">{VEHICLE_LABEL[k]}</span>
                    {hasPortfolio && <span className="mono">{pct(currentAllocation[k], 1)}</span>}
                    <span className="drift-list__target">target {pct(targetAllocation[k])}</span>
                    {hasPortfolio && (
                      <span className={`drift-list__drift ${Math.abs(drift) > 8 ? 'is-off' : ''}`}>
                        {drift > 0 ? '+' : ''}
                        {drift}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      </div>

      {hasPortfolio && (
        <section className="card">
          <div className="card__head">
            <h2>Your holdings</h2>
            <span className="tag tag--rule">{canSwitch ? 'rebalancing suggested' : 'direct new surplus only'}</span>
          </div>
          <ol className="fund-list">
            {portfolio.holdings.map((h) => {
              const key = h.fundId ?? h.symbol
              const bucket = holdingBucket(h)
              const gainPct = h.invested ? ((h.current - h.invested) / h.invested) * 100 : 0
              const action = actionFor(key, bucket)
              return (
                <li key={key} className="fund">
                  <span className="fund__rank" style={{ background: VEHICLE_COLOR[bucket] ?? 'var(--c-text-faint)' }} aria-hidden="true" />
                  <div className="fund__body">
                    <div className="fund__title">
                      <h3>{h.name}</h3>
                      <span className="tag tag--rule">{h.holdingType === 'stock' ? 'Stock' : 'Fund'}</span>
                    </div>
                    <div className="fund__meta">
                      <span>{VEHICLE_LABEL[bucket] ?? h.assetClass}</span>
                      <span>{inr(h.current)}</span>
                      <span className={gainPct >= 0 ? '' : 'is-off'}>
                        {gainPct >= 0 ? '+' : ''}
                        {gainPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="fund__actions">
                    <div className="radio-row">
                      <button
                        className={`radio-chip ${action === 'switch' ? 'is-on' : ''}`}
                        disabled={!canSwitch}
                        title={canSwitch ? `Switch into ${rebalancing.recommendedFund}` : 'The plan directs new surplus instead of selling'}
                        onClick={() => setAction(key, 'switch')}
                      >
                        Switch
                      </button>
                      <button
                        className={`radio-chip ${action === 'reinvest' ? 'is-on' : ''}`}
                        onClick={() => setAction(key, 'reinvest')}
                      >
                        Reinvest
                      </button>
                      <button className={`radio-chip ${action === 'hold' ? 'is-on' : ''}`} onClick={() => setAction(key, 'hold')}>
                        Hold
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
          {canSwitch && (
            <p className="hint">
              Suggested: switch holdings that are well over target into <strong>{rebalancing.recommendedFund}</strong>{' '}
              (agent's pick), reinvest the rest. Nothing here executes a real trade — pick what you'd actually do.
            </p>
          )}
        </section>
      )}

      <section className="card">
        <div className="card__head">
          <h2>Projected outcome{hasPortfolio ? ' — plan + existing portfolio' : ''}</h2>
          <span className="tag tag--rule">computed · {pct(investmentPlan.projection.expectedReturn, 1)} blended</span>
        </div>

        <div className="dive-grid">
          <DiveCell
            label="Approx time to goal"
            value={dive.goal?.reachable ? `~${dive.goal.years} yrs` : 'Beyond horizon'}
            note={hasPortfolio ? `counting your ${inrCompact(currentAllocation.total)} already invested` : 'from a standing start'}
          />
          <DiveCell
            label={`Projected at ${plan.termYears}y`}
            value={inrCompact(dive.base.value)}
            note={`range ${inrCompact(dive.scenarios[0].value)} – ${inrCompact(dive.scenarios[2].value)}`}
          />
          {dive.goal && (
            <DiveCell
              label={`Against your ${inr(profile.target)} goal`}
              value={dive.goal.reachable ? 'On track' : `${Math.round(dive.goal.coverage * 100)}% covered`}
              note={dive.goal.reachable ? undefined : `${inr(dive.goal.requiredMonthly)}/mo would close the gap`}
              tone={dive.goal.reachable ? 'neutral' : 'warn'}
            />
          )}
        </div>
      </section>

      <DocumentQA planContext={planContext} />
    </div>
  )
}

function DiveCell({ label, value, note, tone }) {
  return (
    <div className={`dive-cell ${tone === 'warn' ? 'is-warn' : ''}`}>
      <span className="dive-cell__label">{label}</span>
      <span className="dive-cell__value">{value}</span>
      {note && <span className="dive-cell__note">{note}</span>}
    </div>
  )
}

/**
 * Document upload + RAG chat. Nothing is queryable until at least one
 * document is uploaded — the upload/disclaimer state and the chat state
 * are mutually exclusive, not stacked.
 */
function DocumentQA({ planContext }) {
  const { documentSessionId, documents, dispatch } = useApp()
  const fileInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState(null)
  const [dragOver, setDragOver] = useState(false)
  const [question, setQuestion] = useState('')
  const [thread, setThread] = useState([])
  const [busy, setBusy] = useState(false)

  const hasDocuments = documents.length > 0

  async function handleFiles(fileList) {
    const all = Array.from(fileList)
    const files = all.filter((f) => /\.(pdf|txt)$/i.test(f.name))
    if (!files.length) {
      setUploadError('Only .pdf and .txt files are supported.')
      return
    }
    setUploading(true)
    setUploadError(null)
    try {
      const result = await uploadDocuments(documentSessionId, files)
      if (result.documents?.length) {
        dispatch({ type: 'documents/added', sessionId: result.sessionId, documents: result.documents })
      }
      const skipped = all.length - files.length
      if (result.errors?.length) {
        setUploadError(result.errors.map((e) => `${e.filename}: ${e.error}`).join('; '))
      } else if (skipped > 0) {
        setUploadError(`${skipped} file${skipped > 1 ? 's' : ''} skipped — only .pdf and .txt are supported.`)
      }
    } catch (err) {
      console.warn('Document upload failed:', err)
      setUploadError('Upload failed — check the backend is running.')
    } finally {
      setUploading(false)
    }
  }

  async function handleRemove(doc) {
    try {
      await deleteDocument(documentSessionId, doc.id)
    } catch (err) {
      console.warn('Document delete failed:', err)
    }
    dispatch({ type: 'documents/removed', documentId: doc.id })
  }

  async function ask(text) {
    const q = (text ?? question).trim()
    if (!q || busy) return
    setQuestion('')
    setBusy(true)
    setThread((t) => [...t, { role: 'user', text: q }])
    try {
      const res = await askDocuments({ sessionId: documentSessionId, question: q, planContext })
      setThread((t) => [
        ...t,
        res.supported
          ? { role: 'assistant', text: res.answer, sources: res.sources }
          : { role: 'assistant', text: 'Upload a document first — I can only answer from what you share.', sources: [] },
      ])
    } catch (err) {
      console.warn('Document Q&A failed:', err)
      setThread((t) => [
        ...t,
        { role: 'assistant', text: 'Something went wrong answering that — try again in a moment.', sources: [] },
      ])
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card card--ask">
      <div className="card__head">
        <h2>Ask your documents</h2>
        <span className="tag tag--llm">RAG · self-hosted retrieval</span>
      </div>

      <p className="callout">
        Documents are processed and searched entirely on our servers using local models — nothing is sent externally
        to index or search them. To answer your specific question, only the small, relevant excerpts are sent to our
        AI provider for the final answer.
      </p>

      <div
        className={`dropzone ${dragOver ? 'is-dragover' : ''}`}
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files)
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt"
          multiple
          onChange={(e) => {
            if (e.target.files?.length) handleFiles(e.target.files)
            e.target.value = ''
          }}
        />
        <p>{uploading ? 'Uploading…' : 'Click to choose, or drag in bank statements, portfolio reports (.pdf, .txt)'}</p>
      </div>
      {uploadError && <p className="hint hint--warn">{uploadError}</p>}

      {hasDocuments && (
        <ul className="doc-list">
          {documents.map((doc) => (
            <li key={doc.id} className="doc-list__item">
              <span>{doc.filename}</span>
              <span className="doc-list__meta">
                <span className="tag tag--rule">
                  {doc.chunkCount} excerpt{doc.chunkCount === 1 ? '' : 's'}
                </span>
                <button className="doc-list__remove" onClick={() => handleRemove(doc)} aria-label={`Remove ${doc.filename}`}>
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {!hasDocuments ? (
        <p className="hint hint--center">Upload at least one document to activate Q&A.</p>
      ) : (
        <>
          {thread.length > 0 && (
            <div className="ask-thread">
              {thread.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="bubble bubble--user">
                    <p>{m.text}</p>
                  </div>
                ) : (
                  <div key={i} className="ask-answer">
                    <p>{m.text}</p>
                    {m.sources?.length > 0 && (
                      <div className="ask-answer__grounding">
                        <span>Grounded in</span>
                        {m.sources.map((s, j) => (
                          <code key={j} title={s.excerpt}>
                            {s.filename}
                          </code>
                        ))}
                      </div>
                    )}
                  </div>
                ),
              )}
              {busy && (
                <div className="ask-answer ask-answer--busy">
                  <span className="dots"><i /><i /><i /></span>
                </div>
              )}
            </div>
          )}

          <div className="suggested">
            {SUGGESTED_DOC_QUESTIONS.map((q) => (
              <button key={q} className="chip" onClick={() => ask(q)} disabled={busy}>
                {q}
              </button>
            ))}
          </div>

          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault()
              ask()
            }}
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about your uploaded documents…"
              disabled={busy}
              aria-label="Ask a question"
            />
            <button type="submit" disabled={!question.trim() || busy} aria-label="Ask">
              →
            </button>
          </form>
        </>
      )}
    </section>
  )
}
