import { isPlainObject, setArrayReads, track, type DatabaseRead, type Read } from './reads.ts'

export function display(value: unknown): string | null {
  if (value === null || value === undefined) return null
  return value instanceof Date ? value.toISOString() : String(value)
}

export function databaseRead(table: string, part: Partial<DatabaseRead>): DatabaseRead {
  return { kind: 'database', table, column: null, operation: null, rowId: null, value: null, code: [], ...part }
}

export function trackJson(value: unknown, read: (nested: unknown) => Read[]): unknown {
  if (Array.isArray(value)) {
    const items = value.map((item) => trackJson(item, read))
    setArrayReads(items, read(`${items.length} entries`))
    return items
  }
  if (!isPlainObject(value)) return value
  const copy = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, trackJson(item, read)]))
  return track(copy, (key) => read(copy[key]))
}

export function traceRawRows(rows: unknown): unknown {
  if (!Array.isArray(rows)) return rows
  rows.forEach((row: unknown, index) => {
    if (!isPlainObject(row)) return
    const copy = { ...row }
    rows[index] = track(copy, (column) => [
      databaseRead('raw SQL', { column, rowId: display(copy.id), value: display(copy[column]) }),
    ])
  })
  setArrayReads(rows, [databaseRead('raw SQL', { operation: 'rows', value: String(rows.length) })])
  return rows
}
