import { readSheet } from 'read-excel-file/node'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { deliverableCode, monthFromName, parseCoverSheet, programmeMonth, reasonSummary } from './parseCoverSheet'
import type { Grid } from './parseCoverSheet'

const fixture = async (name: string) =>
  parseCoverSheet((await readSheet(path.join(__dirname, '../../tests/fixtures', name), 'Cover Sheet')) as Grid, name)

describe('parseCoverSheet', () => {
  it('reads an outcome chosen from the drop-down', async () => {
    const s = await fixture('accepted-dropdown.xlsx')
    expect(s).toMatchObject({
      contractor: 'Contractor A',
      project: 'Project Alpha',
      month: '2026-10', // Submission Date 04/11/2026 is the October programme
      status: 'accepted',
      outcome: 'Accepted – Address Comments',
      assuranceOutcome: 'Assured and submitted for Integration – Address Comments',
      submissionReference: 'SUB-001',
      keyPoints: ['Update the TRA register before next submission'],
      warnings: [],
    })
  })

  it('reads ticked options, NEC4 reasons and comments', async () => {
    const s = await fixture('not-accepted-marks.xlsx')
    expect(s.status).toBe('not-accepted')
    expect(s.month).toBe('2026-10')
    expect(s.reasonsGiven).toBe('Critical path is broken by open ends')
    expect(s.nec4Reasons).toEqual([
      'It does not show the information which this contract requires',
      'It does not comply with the Scope',
    ])
    expect(s.keyPoints).toEqual(['42 activities have no successor', 'Negative lag on 3 activities'])
    expect(s.reviewedBy).toBe('J. Planner')
    expect(reasonSummary(s)).toContain('Critical path is broken by open ends; It does not show')
  })

  it('falls back to the file name for the month and warns when there is no outcome', async () => {
    const s = await fixture('Appendix Q - Gamma - Sep 2026.xlsx')
    expect(s.month).toBe('2026-09')
    expect(s.status).toBe('pending')
    expect(s.warnings).toContain('No acceptance outcome selected')
  })
})

describe('monthFromName', () => {
  it.each([
    ['AppQ_2026-11_Alpha.xlsx', '2026-11'],
    ['Alpha November 2026.xlsx', '2026-11'],
    ['Alpha Oct-26.xlsx', '2026-10'],
    ['Alpha 202609.xlsx', '2026-09'],
    ['Alpha.xlsx', null],
  ])('%s -> %s', (name, month) => expect(monthFromName(name)).toBe(month))
})

describe('programmeMonth', () => {
  it.each([
    ['05/11/2026', '2026-10'],
    ['28/11/2026', '2026-11'],
    ['02/10/2026', '2026-09'],
    ['11/11/2026', '2026-10'],
    ['12/11/2026', '2026-11'],
    ['15/11/2026', '2026-11'],
    ['03/01/2027', '2026-12'],
    ['2026-11-05', '2026-10'],
    ['Nov 2026', '2026-11'],
    ['5th November 2026', '2026-10'],
    ['05 Nov 2026', '2026-10'],
    ['5-Nov-26', '2026-10'],
    ['November 5, 2026', '2026-10'],
    ['28th Nov 26', '2026-11'],
    ['12 November 2026', '2026-11'],
  ])('%s -> %s', (date, month) => expect(programmeMonth(date)).toBe(month))

  it('handles real date cells and Excel serial numbers', () => {
    expect(programmeMonth(new Date(Date.UTC(2026, 10, 5)))).toBe('2026-10')
    expect(programmeMonth(new Date(Date.UTC(2026, 10, 28)))).toBe('2026-11')
    expect(programmeMonth(46331)).toBe('2026-10') // 5 Nov 2026
  })
})

describe('deliverableCode', () => {
  it.each([
    ['QB5', 'QB5'],
    ['HWOP QB6', 'QB6'],
    ['HWOP-SGT3 programme', 'SGT3'],
    ['SGT 4', 'SGT4'],
    ['NEC4 ECC - SGT1', 'SGT1'],
    ['sgt2', 'SGT2'],
    ['', ''],
    ['HWOP', ''],
  ])('%s -> %s', (ref, code) => expect(deliverableCode(ref)).toBe(code))

  it('reads the code from row 10 of the Cover Sheet', () => {
    const grid: Grid = []
    grid[7] = [null, 'Package Name: HWOP']
    grid[8] = [null, 'Enterprise Partner Name: Hyosung']
    grid[9] = [null, 'Contract Reference:', 'HWOP QB5']
    const s = parseCoverSheet(grid, 'x.xlsx')
    expect(s.deliverable).toBe('QB5')
    expect(s.contractReference).toBe('HWOP QB5')
  })
})
