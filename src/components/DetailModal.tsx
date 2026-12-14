import { useEffect } from 'react'
import { longMonth, window3 } from '../lib/months'
import { STATUS_ICON, STATUS_LABEL } from '../lib/status'
import type { Cell } from '../lib/useIndex'
import type { Submission } from '../lib/types'
import { worstStatus } from '../lib/store'

/** Split free text such as "a; b" or numbered lines into separate reasons. */
function splitReasons(t: string): string[] {
  return t.split(/\s*(?:;|\n|\r)\s*/).map((x) => x.replace(/^\d+[.)]\s*/, '').trim()).filter(Boolean)
}

export function DetailModal({ cell, month, get, onClose }: {
  cell: Cell
  month: string
  get: (c: string, p: string, m: string) => Submission[]
  onClose: () => void
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`${cell.project}, ${cell.contractor}`} onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2>{cell.project}</h2>
            <p className="muted">{cell.contractor}</p>
          </div>
          <button className="icon" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="modal-body">
          {window3(month).reverse().map((m) => {
            const subs = get(cell.contractor, cell.project, m)
            if (subs.length > 1) {
              const status = worstStatus(subs)
              return (
                <section key={m} className={`month-card ${status}`}>
                  <h3>
                    <span className={`tick ${status}`} aria-hidden>{STATUS_ICON[status]}</span>
                    {longMonth(m)}: {subs.length} programmes
                  </h3>
                  <div className="programmes">
                    {subs.map((s) => (
                      <div key={s.id} className={`programme ${s.status}`}>
                        <h4 className="programme-head">
                          <span className={`tick ${s.status}`} aria-hidden>{STATUS_ICON[s.status]}</span>
                          <span className="head-text">{s.deliverable || 'No code'}: {s.status === 'accepted' && s.outcome ? s.outcome : STATUS_LABEL[s.status]}</span>
                          <SourceInfo s={s} />
                        </h4>
                        <Summary s={s} />
                      </div>
                    ))}
                  </div>
                </section>
              )
            }
            const s = subs[0]
            const status = s?.status ?? 'none'
            return (
              <section key={m} className={`month-card ${status}`}>
                <h3>
                  <span className={`tick ${status}`} aria-hidden>{STATUS_ICON[status]}</span>
                  <span className="head-text">{longMonth(m)}{s?.deliverable ? ` (${s.deliverable})` : ''}: {status === 'accepted' && s?.outcome ? s.outcome : STATUS_LABEL[status]}</span>
                  {s && <SourceInfo s={s} />}
                </h3>
                {!s ? <p className="muted">No Appendix Q was uploaded for this month.</p> : <Summary s={s} />}
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Small ⓘ icon; hover (or tab to it) to see which file the summary came from. */
function SourceInfo({ s }: { s: Submission }) {
  const lines = [
    `File: ${s.fileName}`,
    s.contractReference && `Contract reference: ${s.contractReference}`,
    s.submissionDate && `Submitted: ${s.submissionDate}`,
    s.reviewedBy && `Reviewed by: ${s.reviewedBy}`,
  ].filter(Boolean) as string[]
  return (
    <span className="info" tabIndex={0} aria-label={`Source. ${lines.join('. ')}`}>
      <span aria-hidden>i</span>
      <span className="info-tip" role="tooltip">{lines.map((l) => <span key={l}>{l}</span>)}</span>
    </span>
  )
}

/** Reasons and comments for one Appendix Q. */
function Summary({ s }: { s: Submission }) {
  const given = splitReasons(s.reasonsGiven)
  return (
    <>
      {s.status === 'not-accepted' && (
        <>
          <h4>Reasons for non-acceptance</h4>
          {given.length || s.nec4Reasons.length ? (
            <ol className="reasons">
              {given.map((r, i) => <li key={`g${i}`}>{r}</li>)}
              {s.nec4Reasons.map((r) => <li key={r}>{r} <span className="muted small">(NEC4 clause 31.3)</span></li>)}
            </ol>
          ) : <p className="muted">No reasons were written on the Cover Sheet.</p>}
        </>
      )}
      {s.status === 'accepted' && (
        <p>{s.outcome === 'Accepted – No Comments' ? 'Accepted with no comments.' : 'Accepted, with comments the contractor needs to address.'}</p>
      )}
      {s.status === 'pending' && <p className="muted">The Cover Sheet has no acceptance outcome selected.</p>}
      {s.keyPoints.length > 0 && (
        <>
          <h4>Reviewer comments</h4>
          <ol className="reasons">{s.keyPoints.map((r, i) => <li key={i}>{r}</li>)}</ol>
        </>
      )}

    </>
  )
}
