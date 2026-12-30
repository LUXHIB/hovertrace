import { databaseRead, display, traceRawRows, trackJson } from './database.ts'
import { promises, throughCallback } from './promises.ts'
import { isPlainObject, setArrayReads, track, type DatabaseRead, type Read } from './reads.ts'
import { shared } from './shared.ts'

const TABLE_NAME = Symbol.for('drizzle:Name')
const ORIGINAL_NAME = Symbol.for('drizzle:OriginalName')
const SCHEMA = Symbol.for('drizzle:Schema')

type Callable = (...args: any[]) => any

interface Table {
  [TABLE_NAME]?: string
  [ORIGINAL_NAME]?: string
  [SCHEMA]?: string
}

interface Column {
  name: string
  primary: boolean
  keyAsName?: boolean
  table: Table
}

interface Casing {
  getColumnCasing: (column: Column) => string
}

interface Field {
  path: string[]
  field: unknown
}

interface TableConfig {
  columns: Record<string, Column>
  relations: Record<string, { referencedTable: Table }>
}

interface RelationalBuilder {
  schema: Record<string, TableConfig>
  tableNamesMap: Record<string, string>
  table: Table
  tableConfig: TableConfig
  findMany: Callable
  findFirst: Callable
}

interface Session {
  prepareQuery: Callable
}

interface Database {
  session: Session
  dialect: { casing?: Casing }
  query?: Record<string, RelationalBuilder>
  transaction?: Callable
  $count?: Callable
}

const traced = shared('drizzle', () => new WeakSet<object>())

const isObject = (value: unknown): value is Record<PropertyKey, unknown> => typeof value === 'object' && value !== null
const isColumn = (value: unknown): value is Column => isObject(value) && 'columnType' in value && isObject(value.table)
const isTable = (value: unknown): value is Table => isObject(value) && typeof value[ORIGINAL_NAME] === 'string'
const isFieldList = (value: unknown): value is Field[] =>
  Array.isArray(value) && value.every((item) => isObject(item) && Array.isArray(item.path))
const isRelationalBuilder = (value: unknown): value is RelationalBuilder =>
  isObject(value) && isObject(value.schema) && isObject(value.tableNamesMap) && isTable(value.table) &&
  isObject(value.tableConfig) && isObject(value.tableConfig.columns) && isObject(value.tableConfig.relations)
const tableName = (table: Table) => table[ORIGINAL_NAME] ?? table[TABLE_NAME] ?? 'unknown table'

function replace(target: object, name: string, wrap: (original: Callable) => Callable) {
  const original: unknown = Reflect.get(target, name)
  if (typeof original === 'function') Reflect.set(target, name, wrap(original.bind(target)))
}

function traceResults(prepared: object, wrap: (result: unknown) => unknown): object {
  for (const method of 'get' in prepared ? ['all', 'get'] : ['execute']) {
    replace(prepared, method, (run) => (...args) => {
      const result: unknown = run(...args)
      return result instanceof Promise ? result.then(wrap) : wrap(result)
    })
  }
  return prepared
}

function chunksOf(value: unknown): unknown[] {
  if (!isObject(value)) return []
  if (Array.isArray(value.queryChunks)) return value.queryChunks.flatMap(chunksOf)
  return 'fieldAlias' in value ? chunksOf(value.sql) : [value]
}

function expressionReads(field: unknown, value: unknown, tables: string[], nameOf: (column: Column) => string): DatabaseRead[] {
  const chunks = chunksOf(field)
  const columns = [...new Map(chunks.filter(isColumn).map((column) => [`${tableName(column.table)}.${nameOf(column)}`, column])).values()]
  const [first] = chunks
  const text = isObject(first) && Array.isArray(first.value) ? first.value.join('') : ''
  const operation = /^\s*(count|sum|avg|min|max)\(/i.exec(text)?.[1]?.toLowerCase() ?? null
  if (columns.length === 1) {
    return columns.map((column) =>
      databaseRead(tableName(column.table), { column: nameOf(column), operation, value: operation && display(value) }),
    )
  }
  if (columns.length > 1) return columns.map((column) => databaseRead(tableName(column.table), { column: nameOf(column) }))
  const sources = chunks.filter(isTable).map(tableName)
  if (sources.length > 0) return sources.map((table) => databaseRead(table, { operation }))
  return operation && tables.length > 0 ? [databaseRead(tables.join(', '), { operation, value: display(value) })] : []
}

function valueAt(row: unknown, path: string[]): unknown {
  return path.reduce<unknown>((value, key) => (isObject(value) ? value[key] : undefined), row)
}

function createRowTracer(fields: Field[], tables: string[], combined: boolean, nameOf: (column: Column) => string) {
  const byPath = new Map(fields.map(({ path, field }) => [JSON.stringify(path), field]))
  const keys = new Map<unknown, string[]>()
  for (const { path, field } of fields) {
    if (isColumn(field) && (field.primary || (field.name === 'id' && !keys.has(field.table[TABLE_NAME])))) {
      keys.set(field.table[TABLE_NAME], path)
    }
  }

  return function traceRow(row: unknown): unknown {
    function read(path: string[], value: unknown): Read[] {
      const field = byPath.get(JSON.stringify(path))
      if (combined) return field ? [databaseRead('raw SQL', { column: path.join('.'), value: display(value) })] : []
      if (!isColumn(field)) return expressionReads(field, value, tables, nameOf)
      const rowId = display(valueAt(row, keys.get(field.table[TABLE_NAME]) ?? ['']))
      return [databaseRead(tableName(field.table), { column: nameOf(field), rowId, value: display(value) })]
    }

    function visit(node: unknown, path: string[]): unknown {
      if (!isPlainObject(node)) return node
      const copy = Object.fromEntries(
        Object.entries(node).map(([key, item]) => {
          const at = [...path, key]
          if (!byPath.has(JSON.stringify(at))) return [key, visit(item, at)]
          return [key, typeof item === 'object' && item !== null ? trackJson(item, (nested) => read(at, nested)) : item]
        }),
      )
      return track(copy, (key) => read([...path, key], copy[key]))
    }

    return visit(row, [])
  }
}

function traceRows(result: unknown, tables: string[], traceRow: (row: unknown) => unknown): unknown {
  if (!Array.isArray(result)) return traceRow(result)
  const rows = result.map(traceRow)
  if (tables.length > 0) setArrayReads(rows, [databaseRead(tables.join(', '), { operation: 'rows', value: String(rows.length) })])
  return rows
}

function traceRaw(result: unknown): unknown {
  if (Array.isArray(result)) {
    if (Array.isArray(result[0])) traceRawRows(result[0])
    else traceRawRows(result)
  } else if (isObject(result) && Array.isArray(result.rows)) {
    traceRawRows(result.rows)
  }
  return result
}

function traceSession(session: Session, nameOf: (column: Column) => string) {
  if (traced.has(session)) return
  traced.add(session)
  replace(session, 'prepareQuery', (prepare) => (query: { sql: string }, fields: unknown, ...rest: unknown[]) => {
    const prepared = prepare(query, fields, ...rest) as object
    if (fields === undefined) return rest.some((item) => typeof item === 'function') ? prepared : traceResults(prepared, traceRaw)
    if (!isFieldList(fields)) return prepared
    const metadata = rest.find((item): item is { tables: string[] } => isObject(item) && Array.isArray(item.tables))
    const columns = fields.map(({ field }) => field).filter(isColumn)
    const tables = metadata?.tables ?? [...new Set(columns.map(({ table }) => tableName(table)))]
    const combined = /\s(union|intersect|except)\s/i.test(query.sql)
    const traceRow = createRowTracer(fields, tables, combined, nameOf)
    return traceResults(prepared, (result) => traceRows(result, tables, traceRow))
  })
}

function traceRelations(builder: RelationalBuilder, nameOf: (column: Column) => string) {
  if (traced.has(builder)) return
  traced.add(builder)
  const configOf = (table: Table) =>
    builder.schema[builder.tableNamesMap[`${table[SCHEMA] ?? 'public'}.${tableName(table)}`] ?? '']

  function wrap(value: unknown, table: Table, config: TableConfig | undefined): unknown {
    if (!config) return value
    return traceRows(value, [tableName(table)], (row) => {
      if (!isPlainObject(row)) return row
      const key = Object.keys(config.columns).find((name) => config.columns[name]!.primary) ?? 'id'
      const read = (name: string, item: unknown): Read[] => {
        const column = config.columns[name]
        return column ? [databaseRead(tableName(table), { column: nameOf(column), rowId: display(row[key]), value: display(item) })] : []
      }
      const copy = Object.fromEntries(
        Object.entries(row).map(([name, item]) => {
          const relation = config.relations[name]
          if (relation) return [name, wrap(item, relation.referencedTable, configOf(relation.referencedTable))]
          return [name, typeof item === 'object' && item !== null ? trackJson(item, (nested) => read(name, nested)) : item]
        }),
      )
      return track(copy, (name) => read(name, copy[name]))
    })
  }

  for (const method of ['findMany', 'findFirst']) {
    replace(builder, method, (find) => (...args) => {
      const query = find(...args) as object
      replace(query, '_prepare' in query ? '_prepare' : 'prepare', (prepare) => (...options) =>
        traceResults(prepare(...options), (result) => wrap(result, builder.table, builder.tableConfig)),
      )
      return query
    })
  }
}

export function drizzle<T extends object>(client: T): T {
  const database = client as T & Database
  if (traced.has(client) || !isObject(database.session) || !isObject(database.dialect)) return client
  traced.add(client)
  const { casing } = database.dialect
  const nameOf = (column: Column) => (column.keyAsName && casing ? casing.getColumnCasing(column) : column.name)

  traceSession(database.session, nameOf)
  for (const builder of Object.values(database.query ?? {})) {
    if (isRelationalBuilder(builder)) traceRelations(builder, nameOf)
  }
  replace(database, 'transaction', (run) => (work: Callable, ...options) =>
    throughCallback((inner: object, ...rest) => work(drizzle(inner), ...rest), (traced) => run(traced, ...options)),
  )
  replace(database, '$count', (count) => (source: unknown, ...filters) => {
    const result = count(source, ...filters) as object
    if (isTable(source)) promises.set(result, () => [databaseRead(tableName(source), { operation: 'count' })])
    return result
  })
  return client
}
