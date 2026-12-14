import { useMemo } from 'react'
import { keyOf } from './store'
import type { Submission } from './types'

export interface Cell { contractor: string; project: string }

/** All Appendix Qs for a contractor, project and month: one per programme code, sorted by code. */
export function useIndex(list: Submission[]) {
  return useMemo(() => {
    const m = new Map<string, Submission[]>()
    for (const s of list) {
      const k = `${keyOf(s.contractor)}|${keyOf(s.project)}|${s.month}`
      m.set(k, [...(m.get(k) ?? []), s])
    }
    for (const v of m.values()) v.sort((a, b) => (a.deliverable ?? '').localeCompare(b.deliverable ?? '', undefined, { numeric: true }))
    const pairs = new Set(list.map((s) => `${keyOf(s.contractor)}|${keyOf(s.project)}`))
    return {
      get: (c: string, p: string, month: string): Submission[] => m.get(`${keyOf(c)}|${keyOf(p)}|${month}`) ?? [],
      works: (c: string, p: string) => pairs.has(`${keyOf(c)}|${keyOf(p)}`),
    }
  }, [list])
}
