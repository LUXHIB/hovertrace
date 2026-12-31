import { isPlainObject, setArrayReads, track, type DatabaseQuery, type DatabaseRead, type Read } from '../tracing/reads.ts'
import { shared } from '../tracing/shared.ts'
import type { Catalog, Field } from './catalog.ts'

const MAX_SQL = 2000
const MAX_QUERIES = 20

type Callable = (...args: any[]) => any

export interface RawResult {
  fields: Field[]
  catalog: Catalog
}

export interface QueryLog {
  queries: DatabaseQuery[]
  ignored: boolean
  /** Column metadata of the one raw query run, or null once a second one makes it ambiguous. */
  raw?: RawResult | null
}

interface Storage {
  run<T>(store: QueryLog, run: () => T): T
  getStore(): QueryLog | undefined
}

function createStorage(): Storage | null {
  const scope = globalThis as { AsyncLocalStorage?: new () => Storage }
  if (scope.AsyncLocalStorage) return new scope.AsyncLocalStorage()
  const hooks = typeof process === 'object' ? process.getBuiltinModule?.('node:async_hooks') : undefined
  return hooks ? new hooks.AsyncLocalStorage<QueryLog>() : null
}

const storage = /* @__PURE__ */ shared('queryStorage', createStorage)

export function display(value: unknown): string | null {
  if (value === null || value === undefined) return null
  return value instanceof Date ? value.toISOString() : String(value)
}

export function databaseRead(table: string, part: Partial<DatabaseRead>, queries?: DatabaseQuery[]): DatabaseRead {
  const read: DatabaseRead = { kind: 'database', table, column: null, operation: null, rowId: null, value: null, code: [], ...part }
  if (queries && queries.length > 0) read.queries = queries
  return read
}

export function databaseQuery(sql: unknown, durationMs: number): DatabaseQuery | null {
  if (typeof sql !== 'string' || !Number.isFinite(durationMs)) return null
  const text = sql.trim()
  if (!text) return null
  return { sql: text.length > MAX_SQL ? `${text.slice(0, MAX_SQL)}…` : text, durationMs: Math.round(durationMs * 100) / 100 }
}

export const queryLog = (): QueryLog => ({ queries: [], ignored: false })

/** Runs `run` so that every `recordQuery()` it causes, however deep in async code, lands in `log`. */
export function withQueryLog<T>(log: QueryLog, run: () => T): T {
  return storage ? storage.run(log, run) : run()
}

export function recordQuery(sql: unknown, durationMs: number) {
  const log = storage?.getStore()
  const query = log && !log.ignored && log.queries.length < MAX_QUERIES ? databaseQuery(sql, durationMs) : null
  if (query) log!.queries.push(query)
}

export function recordFields(fields: Field[], catalog: Catalog) {
  const log = storage?.getStore()
  if (log && !log.ignored) log.raw = log.raw === undefined ? { fields, catalog } : null
}

export function ignoreQueries(log: QueryLog) {
  log.ignored = true
  log.queries.length = 0
  log.raw = null
}

export function timed(run: () => unknown, done: (result: unknown, durationMs: number) => unknown): unknown {
  const start = performance.now()
  const result = run()
  return result instanceof Promise ? result.then((value) => done(value, performance.now() - start)) : done(result, performance.now() - start)
}

export function replaceMethod(target: object, name: string, wrap: (original: Callable) => Callable) {
  const original: unknown = Reflect.get(target, name)
  if (typeof original === 'function') Reflect.set(target, name, wrap(original.bind(target)))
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

export function traceRawRows(rows: unknown, queries?: DatabaseQuery[]): unknown {
  if (!Array.isArray(rows)) return rows
  rows.forEach((row: unknown, index) => {
    if (!isPlainObject(row)) return
    const copy = { ...row }
    rows[index] = track(copy, (column) => [
      databaseRead('raw SQL', { column, rowId: display(copy.id), value: display(copy[column]) }, queries),
    ])
  })
  setArrayReads(rows, [databaseRead('raw SQL', { operation: 'rows', value: String(rows.length) }, queries)])
  return rows
}
