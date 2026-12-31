import { hasLookups } from './catalog.ts'
import { databaseQuery, databaseRead, display, replaceMethod, timed, traceRawRows, trackJson } from './database.ts'
import { throughCallback } from '../tracing/promises.ts'
import { getLookup, isPlainObject, setArrayReads, track, type DatabaseQuery, type Read } from '../tracing/reads.ts'
import { shared } from '../tracing/shared.ts'

type Callable = (...args: any[]) => any
type Node = Record<string, unknown> & { kind?: unknown }

type Source =
  | { kind: 'column'; table: string; column: string }
  | { kind: 'aggregate'; operation: string; table: string; column: string | null }
  | { kind: 'columns'; columns: { table: string; column: string }[] }

interface Shape {
  outputs: Map<string, Source>
  hidden: Set<string>
  everything: string | null
  tables: string[] | null
}

interface Executor {
  executeQuery: Callable
  plugins?: readonly unknown[]
}

const AGGREGATES = new Set(['count', 'sum', 'avg', 'min', 'max'])
const RESULT_SAFE_PLUGINS = new Set(['WithSchemaPlugin', 'ParseJSONResultsPlugin', 'DeduplicateJoinsPlugin', 'HandleEmptyInListsPlugin'])
const DERIVED_EXECUTORS = ['withPlugin', 'withPlugins', 'withPluginAtFront', 'withoutPlugins', 'withConnectionProvider']
const DERIVED_DATABASES = ['withPlugin', 'withoutPlugins', 'withSchema', 'withTables']

const traced = shared('kysely', () => new WeakSet<object>())

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as Node).kind === 'string'
const kindOf = (value: unknown) => (isNode(value) ? value.kind : undefined)
const nameOf = (value: unknown): string | null => {
  if (!isNode(value)) return null
  if (value.kind === 'IdentifierNode') return typeof value.name === 'string' ? value.name : null
  if (value.kind === 'ColumnNode') return nameOf(value.column)
  return null
}
const normalize = (name: string) => name.replaceAll('_', '').toLowerCase()

interface Scope {
  names: Map<string, string | null>
  sources: (string | null)[]
}

function tableName(node: Node, hidden: Set<string>): string | null {
  const table = node.table as Node | undefined
  const name = nameOf(table?.identifier)
  if (!name || hidden.has(name)) return null
  const schema = nameOf(table?.schema)
  return schema && schema !== 'public' ? `${schema}.${name}` : name
}

function addSource(scope: Scope, node: unknown, hidden: Set<string>) {
  if (kindOf(node) === 'TableNode') {
    const table = tableName(node as Node, hidden)
    const name = nameOf(((node as Node).table as Node | undefined)?.identifier)
    if (name) scope.names.set(name, table)
    scope.sources.push(table)
  } else if (kindOf(node) === 'AliasNode') {
    const { node: inner, alias } = node as Node
    const name = nameOf(alias)
    const table = kindOf(inner) === 'TableNode' ? tableName(inner as Node, hidden) : null
    if (name) scope.names.set(name, table)
    scope.sources.push(table)
  } else {
    scope.sources.push(null)
  }
}

function scopeOf(root: Node): Scope {
  const hidden = new Set<string>()
  const ctes = ((root.with as Node | undefined)?.expressions as Node[] | undefined) ?? []
  for (const cte of ctes) {
    const table = (cte.name as Node | undefined)?.table as Node | undefined
    const name = nameOf((table?.table as Node | undefined)?.identifier)
    if (name) hidden.add(name)
  }
  const scope: Scope = { names: new Map(), sources: [] }
  const froms = (node: unknown) => ((node as Node | undefined)?.froms as unknown[] | undefined) ?? []
  if (root.kind === 'InsertQueryNode') addSource(scope, root.into, hidden)
  if (root.kind === 'UpdateQueryNode') addSource(scope, root.table, hidden)
  for (const from of froms(root.from)) addSource(scope, from, hidden)
  for (const using of froms(root.using)) addSource(scope, using, hidden)
  for (const join of (root.joins as Node[] | undefined) ?? []) addSource(scope, join.table, hidden)
  return scope
}

function resolve(scope: Scope, reference: Node): { table: string; column: string } | null {
  const column = nameOf(reference.column)
  if (!column) return null
  if (reference.table === undefined) {
    const [only] = scope.sources
    return scope.sources.length === 1 && only ? { table: only, column } : null
  }
  const name = nameOf(((reference.table as Node).table as Node | undefined)?.identifier)
  const table = name ? scope.names.get(name) : undefined
  return table ? { table, column } : null
}

function references(node: unknown, found: Node[]): boolean {
  if (Array.isArray(node)) return node.every((item) => references(item, found))
  if (!isNode(node)) return true
  if (node.kind === 'SelectQueryNode' || node.kind === 'RawNode') return false
  if (node.kind === 'ReferenceNode') return (found.push(node), true)
  return Object.values(node).every((value) => references(value, found))
}

function describe(scope: Scope, node: unknown): Source | null {
  if (!isNode(node)) return null
  if (node.kind === 'ReferenceNode') {
    const column = resolve(scope, node)
    return column ? { kind: 'column', ...column } : null
  }
  if (node.kind === 'ColumnNode') return describe(scope, { kind: 'ReferenceNode', column: node })
  if (node.kind === 'AggregateFunctionNode' && typeof node.func === 'string' && AGGREGATES.has(node.func)) {
    const aggregated = ((node.aggregated as unknown[] | undefined) ?? []).map((item) => (kindOf(item) === 'SelectionNode' ? (item as Node).selection : item))
    const tables = scope.sources.every(Boolean) ? (scope.sources as string[]) : []
    if (aggregated.length === 0 || (aggregated.length === 1 && kindOf(aggregated[0]) === 'SelectAllNode')) {
      return tables.length > 0 ? { kind: 'aggregate', operation: node.func, table: tables.join(', '), column: null } : null
    }
    const column = aggregated.length === 1 ? describe(scope, aggregated[0]) : null
    return column?.kind === 'column' ? { kind: 'aggregate', operation: node.func, table: column.table, column: column.column } : null
  }
  const found: Node[] = []
  if (!references(node, found) || found.length === 0) return null
  const columns = found.map((reference) => resolve(scope, reference))
  if (columns.some((column) => column === null)) return null
  const unique = [...new Map(columns.map((column) => [`${column!.table}.${column!.column}`, column!])).values()]
  return { kind: 'columns', columns: unique }
}

function shapeOf(root: Node): Shape | null {
  const selections = root.kind === 'SelectQueryNode' ? root.selections : (root.returning as Node | undefined)?.selections
  if (!Array.isArray(selections)) return null
  const scope = scopeOf(root)
  const shape: Shape = { outputs: new Map(), hidden: new Set(), everything: null, tables: scope.sources.every(Boolean) ? (scope.sources as string[]) : null }
  const everything = new Set<string | null>()
  for (const item of selections as Node[]) {
    const selection = kindOf(item) === 'SelectionNode' ? item.selection : item
    if (!isNode(selection)) continue
    if (selection.kind === 'SelectAllNode') {
      shape.outputs.clear()
      for (const source of scope.sources) everything.add(source)
    } else if (selection.kind === 'ReferenceNode' && kindOf(selection.column) === 'SelectAllNode') {
      shape.outputs.clear()
      const name = nameOf(((selection.table as Node | undefined)?.table as Node | undefined)?.identifier)
      everything.add(name ? (scope.names.get(name) ?? null) : null)
    } else if (selection.kind === 'AliasNode') {
      const alias = nameOf(selection.alias)
      const source = describe(scope, selection.node)
      if (alias && source) (shape.outputs.set(alias, source), shape.hidden.delete(alias))
      else if (alias) (shape.outputs.delete(alias), shape.hidden.add(alias))
    } else {
      const name = selection.kind === 'AggregateFunctionNode' ? (selection.func as string) : nameOf(selection.column ?? selection)
      const source = describe(scope, selection)
      if (name && source) (shape.outputs.set(name, source), shape.hidden.delete(name))
      else if (name) (shape.outputs.delete(name), shape.hidden.add(name))
    }
  }
  const [only] = everything
  shape.everything = everything.size === 1 && only ? only : null
  return shape
}

function createRowTracer(shape: Shape, renamed: boolean, queries: DatabaseQuery[] | undefined) {
  const normalized = new Map<string, Source | null>()
  for (const [name, source] of shape.outputs) {
    const key = normalize(name)
    normalized.set(key, normalized.has(key) ? null : source)
  }
  const sourceOf = (key: string): Source | null => {
    const exact = shape.outputs.get(key)
    if (exact) return exact
    if (shape.hidden.has(key)) return null
    if (renamed) return normalized.get(normalize(key)) ?? null
    return shape.everything ? { kind: 'column', table: shape.everything, column: key } : null
  }

  return (row: Record<string, unknown>): object => {
    const existing = getLookup(row)
    const copy = { ...row }
    const keys = new Map<string, string>()
    for (const key of Object.keys(copy)) {
      const source = sourceOf(key)
      if (source?.kind === 'column' && source.column === 'id' && !keys.has(source.table)) keys.set(source.table, key)
    }
    const read = (key: string, value: unknown): Read[] => {
      const source = sourceOf(key)
      if (!source) return []
      if (source.kind === 'columns') return source.columns.map(({ table, column }) => databaseRead(table, { column }, queries))
      if (source.kind === 'aggregate') {
        return [databaseRead(source.table, { column: source.column, operation: source.operation, value: display(value) }, queries)]
      }
      const id = keys.get(source.table)
      return [databaseRead(source.table, { column: source.column, rowId: id === undefined ? null : display(copy[id]), value: display(value) }, queries)]
    }
    for (const [key, value] of Object.entries(copy)) {
      if (Array.isArray(value) || isPlainObject(value)) copy[key] = trackJson(value, (nested) => read(key, nested))
    }
    return track(copy, (key) => {
      const known = existing?.(key) ?? []
      if (known.some((item) => item.kind !== 'database' || item.table !== 'raw SQL')) return known
      const own = read(key, copy[key])
      return own.length > 0 ? own : known
    })
  }
}

function hasRenamingPlugin(executor: Executor): boolean {
  const plugins = Array.isArray(executor.plugins) ? executor.plugins : []
  return plugins.some((plugin) => {
    const name = (plugin as { constructor?: { name?: unknown } } | null)?.constructor?.name
    return typeof name !== 'string' || !RESULT_SAFE_PLUGINS.has(name)
  })
}

function traceResult(result: unknown, compiled: unknown, executor: Executor, durationMs: number): unknown {
  if (typeof result !== 'object' || result === null || !Array.isArray((result as { rows?: unknown }).rows)) return result
  const { query: root, sql } = compiled as { query?: unknown; sql?: unknown }
  const rows = (result as { rows: unknown[] }).rows
  if (!isNode(root) || rows.length === 0) return result
  const query = databaseQuery(sql, durationMs)
  const queries = query ? [query] : undefined
  if (root.kind === 'RawNode') {
    if (hasLookups(rows)) return result
    const copy = [...rows]
    traceRawRows(copy, queries)
    return { ...result, rows: copy }
  }
  const shape = shapeOf(root)
  if (!shape) return result
  const traceRow = createRowTracer(shape, hasRenamingPlugin(executor), queries)
  const traced = rows.map((row) => (isPlainObject(row) || getLookup(row) ? traceRow(row as Record<string, unknown>) : row))
  if (shape.tables && shape.tables.length > 0) {
    setArrayReads(traced, [databaseRead(shape.tables.join(', '), { operation: 'rows', value: String(traced.length) }, queries)])
  }
  return { ...result, rows: traced }
}

function traceExecutor(executor: unknown): unknown {
  if (typeof executor !== 'object' || executor === null || traced.has(executor)) return executor
  const target = executor as Executor
  if (typeof target.executeQuery !== 'function') return executor
  traced.add(executor)
  replaceMethod(executor, 'executeQuery', (execute) => (compiled: unknown, ...rest: unknown[]) =>
    timed(() => execute(compiled, ...rest), (result, durationMs) => {
      try {
        return traceResult(result, compiled, target, durationMs)
      } catch {
        return result
      }
    }),
  )
  for (const method of DERIVED_EXECUTORS) {
    replaceMethod(executor, method, (derive) => (...args: unknown[]) => traceExecutor(derive(...args)))
  }
  return executor
}

function traceTransactionBuilder(builder: unknown): unknown {
  if (typeof builder !== 'object' || builder === null || traced.has(builder)) return builder
  traced.add(builder)
  replaceMethod(builder, 'execute', (execute) => (work: unknown, ...rest: unknown[]) =>
    typeof work === 'function'
      ? throughCallback((...args) => work(...args), (callback) => execute(callback, ...rest))
      : execute(work, ...rest),
  )
  for (const method of ['setIsolationLevel', 'setAccessMode']) {
    replaceMethod(builder, method, (set) => (...args: unknown[]) => traceTransactionBuilder(set(...args)))
  }
  return builder
}

export function kysely<T extends object>(client: T): T {
  const database = client as T & { getExecutor?: unknown }
  if (traced.has(client) || typeof database.getExecutor !== 'function') return client
  const executor: unknown = database.getExecutor()
  if (typeof executor !== 'object' || executor === null || typeof (executor as Executor).executeQuery !== 'function') return client
  traced.add(client)
  traceExecutor(executor)
  replaceMethod(client, 'transaction', (start) => (...args: unknown[]) => traceTransactionBuilder(start(...args)))
  for (const method of DERIVED_DATABASES) {
    replaceMethod(client, method, (derive) => (...args: unknown[]) => {
      const derived: unknown = derive(...args)
      return typeof derived === 'object' && derived !== null ? kysely(derived) : derived
    })
  }
  return client
}
