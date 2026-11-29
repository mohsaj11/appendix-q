import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { tickedRows } from './checkboxes'
import { parseCoverSheet } from './parseCoverSheet'
import type { Grid } from './parseCoverSheet'

/** A minimal .xlsx with a "Cover Sheet" holding form-control checkboxes, laid out like the template. */
function workbook(boxes: { row: number; rowOff?: number; toRow?: number; toOff?: number; checked: boolean }[]) {
  const controls = boxes
    .map((b, i) => `<mc:AlternateContent><mc:Choice Requires="x14"><control shapeId="${6145 + i}" r:id="rCb${i}" name="Check Box ${i + 1}"><controlPr><anchor moveWithCells="1">` +
      `<from><xdr:col>2</xdr:col><xdr:colOff>400050</xdr:colOff><xdr:row>${b.row}</xdr:row><xdr:rowOff>${b.rowOff ?? 0}</xdr:rowOff></from>` +
      `<to><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${b.toRow ?? b.row + 1}</xdr:row><xdr:rowOff>${b.toOff ?? 0}</xdr:rowOff></to>` +
      `</anchor></controlPr></control></mc:Choice></mc:AlternateContent>`)
    .join('')
  const rows = Array.from({ length: 40 }, (_, r) => `<row r="${r + 1}" ht="22.5" customHeight="1"/>`).join('')
  const files: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(`<workbook><sheets><sheet name="Title" sheetId="1" r:id="rId1"/><sheet name="Cover Sheet" sheetId="2" r:id="rId2"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet/>`),
    'xl/worksheets/sheet2.xml': strToU8(`<worksheet><sheetFormatPr defaultRowHeight="12.75"/><sheetData>${rows}</sheetData><controls>${controls}</controls></worksheet>`),
    'xl/worksheets/_rels/sheet2.xml.rels': strToU8(`<Relationships>${boxes.map((_, i) => `<Relationship Id="rCb${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/ctrlProp" Target="../ctrlProps/ctrlProp${i + 1}.xml"/>`).join('')}</Relationships>`),
  }
  boxes.forEach((b, i) => {
    files[`xl/ctrlProps/ctrlProp${i + 1}.xml`] = strToU8(`<formControlPr objectType="CheckBox"${b.checked ? ' checked="Checked"' : ''} lockText="1"/>`)
  })
  return zipSync(files)
}

// Rows (0-based) as in the template: header on 19, options on 20, 21, 22.
const grid: Grid = []
grid[19] = [null, 'Outcome for Acceptance / Non-acceptance Checks', 'Select Outcome']
grid[20] = [null, 'Accepted – No Comments']
grid[21] = [null, 'Accepted – Address Comments']
grid[22] = [null, 'Not Accepted - reasons given:']

// The template's third box starts near the bottom of row 21 and spills into row 23; its middle is on row 22.
const layout = (tick: number) => [
  { row: 20, checked: tick === 0 },
  { row: 21, checked: tick === 1 },
  { row: 21, rowOff: 260350, toRow: 23, toOff: 38100, checked: tick === 2 },
]

describe('form-control checkboxes', () => {
  it('finds the row of each ticked box, using the middle of its anchor', () => {
    expect([...tickedRows(workbook(layout(0)), 'Cover Sheet')]).toEqual([20])
    expect([...tickedRows(workbook(layout(1)), 'Cover Sheet')]).toEqual([21])
    expect([...tickedRows(workbook(layout(2)), 'Cover Sheet')]).toEqual([22])
    expect([...tickedRows(workbook(layout(-1)), 'Cover Sheet')]).toEqual([])
  })

  it('ignores other sheets and unreadable files', () => {
    expect(tickedRows(workbook(layout(0)), 'Title').size).toBe(0)
    expect(tickedRows(new Uint8Array([1, 2, 3]), 'Cover Sheet').size).toBe(0)
  })

  it('turns a ticked box into the acceptance outcome', () => {
    const outcome = (tick: number) => {
      const s = parseCoverSheet(grid, 'x.xlsx', tickedRows(workbook(layout(tick)), 'Cover Sheet'))
      return [s.status, s.outcome]
    }
    expect(outcome(0)).toEqual(['accepted', 'Accepted – No Comments'])
    expect(outcome(1)).toEqual(['accepted', 'Accepted – Address Comments'])
    expect(outcome(2)).toEqual(['not-accepted', 'Not Accepted'])
    expect(outcome(-1)).toEqual(['pending', ''])
  })

  it('follows the label if the section moves down the sheet', () => {
    const moved: Grid = []
    moved[24] = grid[19]; moved[25] = grid[20]; moved[26] = grid[21]; moved[27] = grid[22]
    const t = tickedRows(workbook([{ row: 27, checked: true }]), 'Cover Sheet')
    expect(parseCoverSheet(moved, 'x.xlsx', t).status).toBe('not-accepted')
  })
})
