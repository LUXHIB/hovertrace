import { catalogOf, isFieldList, traceFieldRows, type Catalog, type Run } from './catalog.ts'
import { databaseQuery } from './database.ts'
import { shared } from '../tracing/shared.ts'

type Callable = (...args: any[]) => any

interface Queryable {
  query: Callable
  connect?: Callable
}

const traced = shared('pg', () => new WeakSet<object>())
const originals = shared('pgQuery', () => new WeakMap<object, Run>())

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isThenable = (value: unknown): value is PromiseLike<unknown> => isObject(value) && typeof value.then === 'function'

/** The query function of a pool or client before any tracing, so lookups made through it are never traced. */
export function untracedQuery(client: object): Run | undefined {
  const original = originals.get(client)
  if (original) return original
  const query: unknown = Reflect.get(client, 'query')
  return typeof query === 'function' ? (sql, values) => query.call(client, sql, values) : undefined
}

function statement(args: unknown[]): string | null {
  const [first, second] = args
  if (args.some((arg) => typeof arg === 'function')) return null
  if (typeof first === 'string') return second === undefined || Array.isArray(second) ? first : null
  if (!isObject(first) || typeof first.text !== 'string' || typeof first.submit === 'function' || 'callback' in first) return null
  return first.rowMode === undefined ? first.text : null
}

export async function labelResult(result: unknown, catalog: Catalog, sql: string | null, durationMs: number, run?: Run): Promise<void> {
  if (!isObject(result) || !Array.isArray(result.rows) || result.rows.length === 0 || !isFieldList(result.fields)) return
  const { rows, fields } = result as { rows: unknown[]; fields: Parameters<Catalog['origins']>[0] }
  const origins = await catalog.origins(fields, run)
  const query = databaseQuery(sql, durationMs)
  traceFieldRows(rows, fields, origins, query ? [query] : undefined)
}

function traceQuery(client: Queryable, catalog: Catalog) {
  const run: Callable = client.query.bind(client)
  const lookup: Run = (sql, values) => run(sql, values)
  originals.set(client, lookup)
  client.query = (...args: unknown[]) => {
    const sql = statement(args)
    if (sql === null) return run(...args)
    const start = performance.now()
    const result: unknown = run(...args)
    if (!isThenable(result)) return result
    return result.then(async (value) => {
      const durationMs = performance.now() - start
      try {
        await labelResult(value, catalog, sql, durationMs, lookup)
      } catch {}
      return value
    })
  }
}

function traceClient(client: unknown, catalog: Catalog) {
  if (!isObject(client) || traced.has(client) || typeof client.query !== 'function') return
  traced.add(client)
  traceQuery(client as unknown as Queryable, catalog)
}

export function pg<T extends object>(client: T): T {
  const queryable = client as T & Queryable
  if (traced.has(client) || typeof queryable.query !== 'function') return client
  traced.add(client)
  const isPool = typeof queryable.connect === 'function' && 'totalCount' in client
  const catalog = catalogOf(client, untracedQuery(client)!)
  traceQuery(queryable, catalog)
  if (isPool) {
    const connect: Callable = queryable.connect!.bind(client)
    queryable.connect = (...args: unknown[]) => {
      const result: unknown = connect(...args)
      if (args.length > 0 || !isThenable(result)) return result
      return result.then((pooled) => (traceClient(pooled, catalog), pooled))
    }
  }
  return client
}
