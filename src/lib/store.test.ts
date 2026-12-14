import { describe, expect, it } from 'vitest'
import { addMonths, window3 } from './months'
import { distinct, keyOf, merge, refreshMonths, worstStatus } from './store'
import type { Submission } from './types'

const sub = (p: Partial<Submission>): Submission => ({
  id: crypto.randomUUID(), fileName: 'f.xlsx', importedAt: '', contractor: 'A', project: 'P1', month: '2026-11',
  status: 'accepted', outcome: '', assuranceOutcome: '', nec4Reasons: [], reasonsGiven: '', keyPoints: [],
  submissionReference: '', submissionDate: '', reviewedBy: '', warnings: [], deliverable: '', ...p,
})

describe('merge', () => {
  it('replaces a submission for the same contractor, project and month', () => {
    const a = sub({ status: 'not-accepted' })
    const b = sub({ contractor: 'a ', status: 'accepted' })
    const { list, replaced } = merge([a], [b, sub({ month: '2026-10' })])
    expect(replaced).toBe(1)
    expect(list).toHaveLength(2)
    expect(list.find((s) => s.month === '2026-11')!.status).toBe('accepted')
  })
  it('keeps incomplete rows rather than collapsing them', () => {
    expect(merge([sub({ contractor: '' })], [sub({ contractor: '' })]).list).toHaveLength(2)
  })
})

describe('project names', () => {
  it('treats Norwich to Tilbury and NTT as the same, keeping North and South apart', () => {
    expect(keyOf('ATNC Norwich to Tilbury - North')).toBe(keyOf('ATNC NTT (North)'))
    expect(keyOf('ATNC NTT - North')).not.toBe(keyOf('ATNC NTT - South'))
    expect(keyOf('ATNC NTT - North')).not.toBe(keyOf('AENC NTT - North'))
  })
  it('tidies saved project names to NTT on load', () => {
    expect(refreshMonths([sub({ project: 'ATNC Norwich to Tilbury - South' })])[0].project).toBe('ATNC NTT - South')
  })
})

describe('programmes', () => {
  it('keeps one Appendix Q per programme code in the same month', () => {
    const { list, replaced } = merge([sub({ deliverable: 'QB5' })], [sub({ deliverable: 'QB6' }), sub({ deliverable: 'qb5', fileName: 'g.xlsx', status: 'not-accepted' })])
    expect(replaced).toBe(1)
    expect(list.map((s) => [s.deliverable, s.status])).toEqual([['QB6', 'accepted'], ['qb5', 'not-accepted']])
  })
  it('replaces an older save of the same file that had no code', () => {
    const { list } = merge([sub({ fileName: 'a.xlsx', month: '2026-10', deliverable: undefined })], [sub({ fileName: 'a.xlsx', deliverable: 'SGT2' })])
    expect(list.map((s) => s.deliverable)).toEqual(['SGT2'])
  })
  it('takes the worst status across programmes', () => {
    expect(worstStatus([sub({}), sub({ status: 'not-accepted' }), sub({ status: 'pending' })])).toBe('not-accepted')
    expect(worstStatus([])).toBe('none')
  })
})

describe('refreshMonths', () => {
  it('moves saved files to the month their Submission Date belongs to and drops older duplicates', () => {
    const old = sub({ month: '2026-11', submissionDate: '2026-11-05', importedAt: '2026-12-01T10:00:00Z', status: 'not-accepted' })
    const redo = sub({ month: '2026-10', submissionDate: '2026-11-05', importedAt: '2026-12-08T10:00:00Z' })
    const late = sub({ project: 'P2', month: '2026-11', submissionDate: '28/11/2026' })
    const noDate = sub({ project: 'P3', month: '2026-09' })
    const out = refreshMonths([old, redo, late, noDate])
    expect(out.map((s) => [s.project, s.month, s.status])).toEqual([
      ['P1', '2026-10', 'accepted'], ['P2', '2026-11', 'accepted'], ['P3', '2026-09', 'accepted'],
    ])
  })
})

describe('helpers', () => {
  it('lists distinct names ignoring case', () => {
    expect(distinct([sub({ contractor: 'OTW' }), sub({ contractor: 'otw' }), sub({ contractor: 'B' })], 'contractor')).toEqual(['B', 'OTW'])
  })
  it('handles year boundaries', () => {
    expect(addMonths('2026-01', -2)).toBe('2025-11')
    expect(window3('2026-02')).toEqual(['2025-12', '2026-01', '2026-02'])
  })
})
