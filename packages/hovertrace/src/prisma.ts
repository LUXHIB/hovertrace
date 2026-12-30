import { shared } from './shared.ts'
import { isPlainObject, setArrayReads, track, type DatabaseRead, type Read } from './reads.ts'

interface Field {
  name: string
  kind: string
  type: string
  dbName?: string | null
}

interface Model {
  dbName: string | null
  fields: Field[]
}

type Models = Record<string, Model>
type Promises = WeakMap<object, (index?: string) => Read[]>

const AGGREGATES = new Set(['_sum', '_avg', '_min', '_max', '_count'])
const promises = shared('promises', (): Promises => new WeakMap())

function display(value: unknown): string | null {
  if (value === null || value === undefined) return null
  return value instanceof Date ? value.toISOString() : String(value)
}

function databaseRead(table: string, part: Partial<DatabaseRead>): DatabaseRead {
  return { kind: 'database', table, column: null, operation: null, rowId: null, value: null, code: [], ...part }
}

function trackJson(value: unknown, read: (nested: unknown) => Read[]): unknown {
  if (Array.isArray(value)) {
    const items = value.map((item) => trackJson(item, read))
    setArrayReads(items, read(`${items.length} entries`))
    return items
  }
  if (!isPlainObject(value)) return value
  const copy = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, trackJson(item, read)]))
  return track(copy, (key) => read(copy[key]))
}

function createWrapper(models: Models) {
  const tableOf = (name: string) => models[name]?.dbName ?? name

  function aggregate(value: Record<string, unknown>, name: string, operation: string): object {
    const fields = new Map(models[name]?.fields.map((field) => [field.name, field]))
    return track(value, (key) => {
      const field = fields.get(key)
      const table = field?.kind === 'object' ? tableOf(field.type) : tableOf(name)
      const column = field?.kind === 'object' || key === '_all' ? null : (field?.dbName ?? key)
      return [databaseRead(table, { column, operation, value: display(value[key]) })]
    })
  }

  return function wrap(value: unknown, name: string): unknown {
    if (Array.isArray(value)) {
      const rows = value.map((item) => wrap(item, name))
      setArrayReads(rows, [databaseRead(tableOf(name), { operation: 'rows', value: String(rows.length) })])
      return rows
    }
    if (!isPlainObject(value)) return value
    const fields = new Map(models[name]?.fields.map((field) => [field.name, field]))
    const row = Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        const field = fields.get(key)
        if (field?.kind === 'object') return [key, wrap(item, field.type)]
        if (AGGREGATES.has(key) && isPlainObject(item)) return [key, aggregate(item, name, key.slice(1))]
        if (!field || typeof item !== 'object' || item === null) return [key, item]
        const read = { column: field.dbName ?? key, rowId: display(value.id) }
        return [key, trackJson(item, (nested) => [databaseRead(tableOf(name), { ...read, value: display(nested) })])]
      }),
    )
    return track(row, (key) => {
      const field = fields.get(key)
      if (!field) return []
      const read = { column: field.dbName ?? key, rowId: display(row.id), value: display(row[key]) }
      return [databaseRead(tableOf(name), read)]
    })
  }
}

function wrapRaw(value: unknown): unknown {
  if (!Array.isArray(value)) return value
  const rows = value.map((row: unknown) => {
    if (!isPlainObject(row)) return row
    const copy = { ...row }
    return track(copy, (column) => [databaseRead('raw SQL', { column, rowId: display(copy.id), value: display(copy[column]) })])
  })
  setArrayReads(rows, [databaseRead('raw SQL', { operation: 'rows', value: String(rows.length) })])
  return rows
}

interface PrismaLike {
  _runtimeDataModel: { models: Models }
}

type Callable = (...args: unknown[]) => unknown

function wrapPromise(promise: object, wrap: (value: unknown) => unknown): object {
  return new Proxy(promise, {
    get(target, key) {
      const member: unknown = Reflect.get(target, key)
      if (typeof member !== 'function') return member
      if (key !== 'then') return member.bind(target)
      return (resolve?: Callable, reject?: Callable) =>
        (target as Promise<unknown>).then(wrap).then(resolve, reject)
    },
  })
}

function wrapClient<T extends object>(client: T, models: Models): T {
  const wrap = createWrapper(models)
  const names = new Map(Object.keys(models).map((name) => [name[0]!.toLowerCase() + name.slice(1), name]))

  const wrapDelegate = (delegate: object, name: string) =>
    new Proxy(delegate, {
      get(methods, operation) {
        const method: unknown = Reflect.get(methods, operation)
        if (typeof method !== 'function' || typeof operation !== 'string' || operation.startsWith('$')) return method
        return (...args: unknown[]) => {
          const promise = wrapPromise(method.apply(methods, args) as object, (value) => wrap(value, name))
          if (operation === 'count') {
            promises.set(promise, () => [databaseRead(models[name]?.dbName ?? name, { operation })])
          }
          return promise
        }
      },
    })

  return new Proxy(client, {
    get(target, key) {
      const member: unknown = Reflect.get(target, key)
      if (key === '$extends' && typeof member === 'function') {
        return (extension: unknown) => wrapClient(member.call(target, extension) as object, models)
      }
      if ((key === '$queryRaw' || key === '$queryRawUnsafe') && typeof member === 'function') {
        return (...args: unknown[]) => wrapPromise(member.apply(target, args) as object, wrapRaw)
      }
      if (key === '$transaction' && typeof member === 'function') {
        return (work: unknown, ...options: unknown[]) => {
          const traced = typeof work === 'function' ? (inner: object) => work(wrapClient(inner, models)) : work
          return member.call(target, traced, ...options)
        }
      }
      const name = typeof key === 'string' ? names.get(key) : undefined
      return name && typeof member === 'object' && member !== null ? wrapDelegate(member, name) : member
    },
  })
}

export function prisma<T extends object>(client: T): T {
  return wrapClient(client, (client as T & PrismaLike)._runtimeDataModel.models)
}

export function all(items: Iterable<unknown>): Promise<unknown[]> {
  const list = [...items]
  const result = Promise.all(list)
  promises.set(result, (index) => settled(list[Number(index)]))
  return result
}

export function settled(promise: unknown, index?: string): Read[] {
  return typeof promise === 'object' && promise !== null ? (promises.get(promise)?.(index) ?? []) : []
}

export function resultOf<T extends object>(promise: T, box: { reads: Read[] }): T {
  promises.set(promise, (index) => (index === undefined ? box.reads : []))
  return promise
}
