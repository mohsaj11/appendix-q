import { slimWorkbook, tickedRows } from './checkboxes'
import { parseCoverSheet, programmeMonth, tidyProject } from './parseCoverSheet'
import type { Grid } from './parseCoverSheet'
import type { Submission } from './types'

const KEY = 'appendix-q:submissions'

export function load(): Submission[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? refreshMonths(JSON.parse(raw) as Submission[]) : []
  } catch {
    return []
  }
}

/**
 * Re-work each saved file's month from its Submission Date with the current rule, so files saved
 * under an older rule move to the right month. If two files then share a contractor, project and
 * month, keep the one uploaded last.
 */
export function refreshMonths(list: Submission[]): Submission[] {
  const fixed = list.map((s) => {
    const m = s.submissionDate ? programmeMonth(s.submissionDate) : null
    const project = tidyProject(s.project)
    return (m && m !== s.month) || project !== s.project ? { ...s, month: m ?? s.month, project } : s
  })
  const latest = new Map<string, Submission>()
  const out: Submission[] = []
  for (const s of fixed) {
    if (!(s.contractor && s.project && s.month)) { out.push(s); continue }
    const k = pairKey(s)
    const prev = latest.get(k)
    if (prev && prev.importedAt > s.importedAt) continue
    if (prev) out.splice(out.indexOf(prev), 1)
    latest.set(k, s)
    out.push(s)
  }
  return out
}

export function save(list: Submission[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage unavailable; the data stays in memory for this visit.
  }
}

/** Case- and spacing-insensitive key so "OTW" and "otw " count as the same contractor. */
/**
 * Matching key for names: case, spacing and punctuation are ignored, so "OTW" and "otw ",
 * or "ATNC NTT - North" and "ATNC NTT (North)", count as the same. "Norwich to Tilbury" = "NTT".
 */
export const keyOf = (s: string) =>
  s.toLowerCase().replace(/norwich\s*(?:to|-|–|—)\s*tilbury/g, 'ntt').replace(/[^a-z0-9]+/g, ' ').trim()
export const pairKey = (s: Pick<Submission, 'contractor' | 'project' | 'month' | 'deliverable'>) =>
  `${keyOf(s.contractor)}|${keyOf(s.project)}|${s.month}|${keyOf(s.deliverable ?? '')}`

/** Worst status first: one not-accepted programme makes the whole month not accepted. */
const RANK = { 'not-accepted': 0, pending: 1, accepted: 2 } as const
export function worstStatus(list: Pick<Submission, 'status'>[]) {
  return list.length ? list.reduce((a, b) => (RANK[b.status] < RANK[a.status] ? b : a)).status : 'none'
}

export async function readWorkbook(file: File): Promise<Submission> {
  const { default: readExcelFile } = await import('read-excel-file/browser')
  const original = new Uint8Array(await file.arrayBuffer())
  const pickCover = (names: string[]) => names.find((n) => /cover\s*sheet/i.test(n)) ?? names[1] ?? names[0]
  // Read a slim copy holding just the Cover Sheet; very large workbooks fail to read in full.
  const slim = slimWorkbook(original, pickCover)
  const bytes = slim?.bytes ?? original
  const sheets = await readExcelFile(new Blob([bytes as BlobPart]))
  const cover = sheets.find((s) => s.sheet === slim?.sheet) ?? sheets.find((s) => /cover\s*sheet/i.test(s.sheet)) ?? sheets[1] ?? sheets[0]
  const ticked = tickedRows(bytes, cover.sheet)
  const parsed = parseCoverSheet(cover.data as Grid, file.name, ticked)
  if (!/cover\s*sheet/i.test(cover.sheet)) parsed.warnings.push(`No "Cover Sheet" tab; read "${cover.sheet}" instead`)
  return { ...parsed, id: crypto.randomUUID(), importedAt: new Date().toISOString() }
}

/**
 * Add new submissions, replacing any older one for the same contractor, project and month.
 * Returns the merged list and how many were replaced.
 */
export function merge(existing: Submission[], incoming: Submission[]): { list: Submission[]; replaced: number } {
  const byKey = new Map(existing.map((s) => [pairKey(s), s]))
  let replaced = 0
  const list = existing.slice()
  for (const s of incoming) {
    const k = pairKey(s)
    // Same contractor, project, month and programme code. A file saved before programme codes
    // were read (no deliverable field at all) is replaced when the same file is uploaded again.
    const old = (s.contractor && s.project && s.month ? byKey.get(k) : undefined) ??
      list.find((e) => e.deliverable === undefined && e.fileName === s.fileName && keyOf(e.contractor) === keyOf(s.contractor) && keyOf(e.project) === keyOf(s.project))
    if (old) {
      list.splice(list.indexOf(old), 1)
      replaced++
    }
    list.push(s)
    byKey.set(k, s)
  }
  return { list, replaced }
}

/** Distinct names in first-seen spelling, sorted. */
export function distinct(list: Submission[], field: 'contractor' | 'project'): string[] {
  const m = new Map<string, string>()
  for (const s of list) if (s[field]) m.set(keyOf(s[field]), m.get(keyOf(s[field])) ?? s[field])
  return [...m.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

export function download(name: string, content: string, type: string): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
