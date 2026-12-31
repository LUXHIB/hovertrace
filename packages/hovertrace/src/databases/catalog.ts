import { databaseRead, display, trackJson } from './database.ts'
import { getLookup, isPlainObject, setArrayReads, track, type DatabaseQuery, type DatabaseRead } from '../tracing/reads.ts'
import { shared } from '../tracing/shared.ts'

const LOOKUP_TIMEOUT_MS = 1500
const CACHE_MS = 60_000

const COLUMNS_SQL = `select a.attrelid::int8 as table_id, a.attnum::int4 as column_id, a.attname as column_name, c.relname as table_name,
  n.nspname as schema_name, exists (
    select 1 from pg_catalog.pg_index i where i.indrelid = a.attrelid and i.indisprimary and i.indnatts = 1 and i.indkey[0] = a.attnum
  ) as is_primary
from pg_catalog.pg_attribute a
join pg_catalog.pg_class c on c.oid = a.attrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where a.attrelid = any($1::oid[]) and a.attnum > 0 and not a.attisdropped`

export interface Field {
  name: string
  tableID: number
  columnID: number
}

export interface Origin {
  table: string
  column: string
  primary: boolean
}

type Columns = Map<number, Origin>
export type Run = (sql: string, values: unknown[]) => unknown

export interface Catalog {
  /** `run` sends the lookup over a given connection instead of the pool, such as the client holding a transaction. */
  origins(fields: Field[], run?: Run): Promise<(Origin | null)[]>
}

interface Entry {
  columns: Promise<Columns | null>
  loadedAt: number
}

const catalogs = shared('pgCatalogs', () => new WeakMap<object, Catalog>())

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

export function isFieldList(value: unknown): value is Field[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((field) => isObject(field) && typeof field.name === 'string' && typeof field.tableID === 'number' && typeof field.columnID === 'number')
  )
}

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), LOOKUP_TIMEOUT_MS)
    ;(timer as { unref?: () => void }).unref?.()
    promise.then(resolve, () => resolve(fallback)).finally(() => clearTimeout(timer))
  })
}

function readColumns(rows: unknown, ids: number[]): Map<number, Columns> {
  const tables = new Map<number, Columns>(ids.map((id) => [id, new Map()]))
  if (!Array.isArray(rows)) return tables
  for (const row of rows) {
    if (!isObject(row)) continue
    const columns = tables.get(Number(row.table_id))
    if (!columns || typeof row.column_name !== 'string' || typeof row.table_name !== 'string') continue
    const table = row.schema_name === 'public' || typeof row.schema_name !== 'string' ? row.table_name : `${row.schema_name}.${row.table_name}`
    columns.set(Number(row.column_id), { table, column: row.column_name, primary: row.is_primary === true })
  }
  return tables
}

function createCatalog(pool: Run): Catalog {
  const entries = new Map<number, Entry>()

  function load(ids: number[], run: Run) {
    const request = Promise.resolve()
      .then(() => run(COLUMNS_SQL, [ids]))
      .then((result) => readColumns(isObject(result) ? result.rows : undefined, ids))
    const loadedAt = Date.now()
    for (const id of ids) {
      const columns = request.then((tables) => tables.get(id) ?? null, () => null)
      entries.set(id, { columns, loadedAt })
      columns.then((found) => {
        if (found === null && entries.get(id)?.columns === columns) entries.delete(id)
      })
    }
  }

  return {
    async origins(fields, run = pool) {
      const ids = [...new Set(fields.map(({ tableID }) => tableID).filter((id) => id > 0))]
      const now = Date.now()
      const missing = ids.filter((id) => {
        const entry = entries.get(id)
        return !entry || now - entry.loadedAt > CACHE_MS
      })
      if (missing.length > 0) load(missing, run)
      const tables = new Map(
        await Promise.all(ids.map(async (id) => [id, await withTimeout(entries.get(id)!.columns, null)] as const)),
      )
      return fields.map(({ tableID, columnID }) => tables.get(tableID)?.get(columnID) ?? null)
    },
  }
}

/** One catalog per connection pool, shared by its clients and by every library that queries through it. */
export function catalogOf(owner: object, run: Run): Catalog {
  let catalog = catalogs.get(owner)
  if (!catalog) catalogs.set(owner, (catalog = createCatalog(run)))
  return catalog
}

export function hasLookups(rows: unknown[]): boolean {
  return rows.some((row) => getLookup(row) !== undefined)
}

export function traceFieldRows(rows: unknown[], fields: Field[], origins: (Origin | null)[], queries?: DatabaseQuery[]) {
  const byName = new Map<string, Origin | null>()
  fields.forEach((field, index) => byName.set(field.name, origins[index] ?? null))
  const keys = new Map<string, string>()
  for (const [name, origin] of byName) if (origin?.primary && !keys.has(origin.table)) keys.set(origin.table, name)

  rows.forEach((row: unknown, index) => {
    if (!isPlainObject(row)) return
    const copy = { ...row }
    const read = (name: string, value: unknown): DatabaseRead[] => {
      const origin = byName.get(name)
      if (origin === undefined) return []
      if (origin === null) return [databaseRead('raw SQL', { column: name, value: display(value) }, queries)]
      const key = keys.get(origin.table)
      return [databaseRead(origin.table, { column: origin.column, rowId: key === undefined ? null : display(copy[key]), value: display(value) }, queries)]
    }
    for (const [name, value] of Object.entries(copy)) {
      if (isObject(value) && (Array.isArray(value) || isPlainObject(value))) copy[name] = trackJson(value, (nested) => read(name, nested))
    }
    rows[index] = track(copy, (name) => read(name, copy[name]))
  })
  const tables = [...new Set(origins.flatMap((origin) => (origin ? [origin.table] : [])))]
  setArrayReads(rows, [databaseRead(tables.length > 0 ? tables.join(', ') : 'raw SQL', { operation: 'rows', value: String(rows.length) }, queries)])
}
