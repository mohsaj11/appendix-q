import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

/**
 * Excel form-control tick boxes ("Check Box 1" etc.) are not cell values, so the normal sheet
 * reader can't see them. This opens the .xlsx (a zip), finds the named sheet's checkboxes, and
 * returns the 0-based row each ticked box sits on (the same row numbers the parsed grid uses).
 *
 * A box's row is taken from the vertical middle of its anchor, so a box drawn slightly across a
 * row boundary still lands on the row it visually belongs to.
 */
export function tickedRows(xlsx: Uint8Array, sheetName: string): Set<number> {
  const out = new Set<number>()
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(xlsx, { filter: (f) => f.name.endsWith('.xml') || f.name.endsWith('.rels') || f.name.endsWith('.vml') })
  } catch {
    return out
  }
  const read = (p: string) => (files[p] ? strFromU8(files[p]) : '')

  const sheetPath = findSheet(read, sheetName)
  if (!sheetPath) return out
  const sheet = read(sheetPath)
  const rels = relsFor(read, sheetPath)
  const rowAt = rowLocator(sheet)

  // Modern Excel: <control r:id=".."> with an anchor in the sheet, state in xl/ctrlProps/ctrlPropN.xml
  for (const m of sheet.matchAll(/<control\b[^>]*?r:id="([^"]+)"[^>]*>([\s\S]*?)<\/control>/g)) {
    const prop = read(rels.get(m[1]) ?? '')
    if (!/objectType="CheckBox"/i.test(prop) || !/\bchecked="(Checked|Mixed)"/i.test(prop)) continue
    const a = m[2].match(/<from>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>\s*<xdr:rowOff>(\d+)<\/xdr:rowOff>[\s\S]*?<to>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>\s*<xdr:rowOff>(\d+)<\/xdr:rowOff>/)
    if (a) out.add(rowAt(+a[1], +a[2], +a[3], +a[4], 1)) // offsets already in EMU
  }
  if (out.size || /<control\b/.test(sheet)) return out

  // Older files: only the legacy VML drawing holds the boxes (anchor offsets in pixels).
  const vmlId = sheet.match(/<legacyDrawing\b[^>]*r:id="([^"]+)"/)?.[1]
  const vml = vmlId ? read(rels.get(vmlId) ?? '') : ''
  for (const m of vml.matchAll(/<x:ClientData\b[^>]*ObjectType="Checkbox"[^>]*>([\s\S]*?)<\/x:ClientData>/gi)) {
    if (!/<x:Checked>\s*[12]\s*<\/x:Checked>/i.test(m[1])) continue
    const a = m[1].match(/<x:Anchor>\s*([\d\s,]+)<\/x:Anchor>/)?.[1].split(',').map((n) => +n.trim())
    if (a && a.length === 8) out.add(rowAt(a[2], a[3], a[6], a[7], 9525)) // 1px = 9525 EMU
  }
  return out
}

function resolve(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  const parts = base.split('/').slice(0, -1)
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.') parts.push(seg)
  }
  return parts.join('/')
}

function relsFor(read: (p: string) => string, part: string): Map<string, string> {
  const i = part.lastIndexOf('/')
  const xml = read(`${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`)
  const map = new Map<string, string>()
  for (const m of xml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = m[1].match(/\bId="([^"]+)"/)?.[1]
    const target = m[1].match(/\bTarget="([^"]+)"/)?.[1]
    if (id && target) map.set(id, resolve(part, target))
  }
  return map
}

/**
 * A small copy of the workbook holding only the Cover Sheet (other sheets emptied, pictures and
 * other bulky parts left out), stored without compression. Some contractors' workbooks are very
 * large (one had a 110 MB data sheet); reading those in full breaks the spreadsheet reader in the
 * browser. Returns null if the workbook can't be slimmed, so the caller can read the original.
 */
export function slimWorkbook(xlsx: Uint8Array, pick: (names: string[]) => string | undefined): { bytes: Uint8Array; sheet: string } | null {
  try {
    const head = unzipSync(xlsx, { filter: (f) => f.name === 'xl/workbook.xml' || f.name === 'xl/_rels/workbook.xml.rels' })
    const readHead = (p: string) => (head[p] ? strFromU8(head[p]) : '')
    const wb = readHead('xl/workbook.xml')
    const names = [...wb.matchAll(/<sheet\b([^>]*)\/?>/g)].map((m) => decode(m[1].match(/\bname="([^"]*)"/)?.[1] ?? ''))
    const sheet = pick(names)
    if (!sheet) return null
    const keep = findSheet(readHead, sheet)
    if (!keep) return null
    const isSheet = (n: string) => /^xl\/(worksheets|chartsheets|dialogsheets|macrosheets)\/[^/]+\.xml$/.test(n)
    const bulky = (n: string) => /^(xl\/(media|embeddings|printerSettings|externalLinks|pivotCache|pivotTables|queryTables|connections|persons|threadedComments)\/|customXml\/|docProps\/thumbnail|xl\/calcChain\.xml$|xl\/vbaProject)/.test(n)
    const others: string[] = []
    const files = unzipSync(xlsx, {
      filter: (f) => {
        if (isSheet(f.name) && f.name !== keep) { others.push(f.name); return false }
        return !bulky(f.name)
      },
    })
    for (const n of others) files[n] = strToU8('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>')
    return { bytes: zipSync(files, { level: 0 }), sheet }
  } catch {
    return null
  }
}

function findSheet(read: (p: string) => string, name: string): string | null {
  const wb = read('xl/workbook.xml')
  const rels = relsFor(read, 'xl/workbook.xml')
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const n = decode(m[1].match(/\bname="([^"]*)"/)?.[1] ?? '')
    const id = m[1].match(/\br:id="([^"]+)"/)?.[1]
    if (id && n === name) return rels.get(id) ?? null
  }
  return null
}

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")

/** Maps an anchor (rows + offsets, offsets in `unit` EMU each) to the row holding its vertical middle. */
function rowLocator(sheet: string) {
  const defPt = Number(sheet.match(/<sheetFormatPr\b[^>]*defaultRowHeight="([\d.]+)"/)?.[1] ?? 15)
  const heights = new Map<number, number>() // 0-based row -> height in points
  for (const m of sheet.matchAll(/<row\b[^>]*>/g)) {
    const r = m[0].match(/\br="(\d+)"/)?.[1]
    const ht = m[0].match(/\bht="([\d.]+)"/)?.[1]
    if (r && ht) heights.set(+r - 1, +ht)
  }
  const emu = (row: number) => (heights.get(row) ?? defPt) * 12700
  return (fromRow: number, fromOff: number, toRow: number, toOff: number, unit: number) => {
    const top = fromRow + Math.min(fromOff * unit / emu(fromRow), 1)
    const bottom = toRow + Math.min(toOff * unit / emu(toRow), 1)
    const mid = (top + bottom) / 2
    return Math.max(fromRow, Math.min(toRow, Math.floor(mid)))
  }
}
