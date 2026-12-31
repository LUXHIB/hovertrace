import { databaseRead, display, replaceMethod } from './database.ts'
import { promises } from '../tracing/promises.ts'
import { absorb, isPlainObject, isScalar, setArrayReads, track, type DatabaseRead, type Read } from '../tracing/reads.ts'
import { shared } from '../tracing/shared.ts'

type Callable = (...args: any[]) => any
type Bag = Record<string, unknown>

interface SchemaType {
  options?: Bag
  caster?: SchemaType
  embeddedSchemaType?: SchemaType
  schema?: Schema
}

interface Schema {
  path(name: string): SchemaType | undefined
  pathType(name: string): string
  virtualpath?(name: string): { options?: Bag } | null
  aliases?: Record<string, string>
}

interface Model {
  (...args: unknown[]): unknown
  modelName: string
  schema: Schema
  collection: { collectionName?: string; name?: string }
  db?: { models?: Record<string, Model> }
  base?: { models?: Record<string, Model> }
  Query: { prototype: object }
}

interface Query {
  op?: string
  model?: Model
  _mongooseOptions?: { lean?: unknown; populate?: Record<string, { model?: unknown; populate?: unknown }> }
}

interface Target {
  model: Model
  populate: Record<string, { model?: unknown; populate?: unknown }>
}

const RESULTS = new Set(['find', 'findOne', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete'])
const COUNTS = ['countDocuments', 'estimatedDocumentCount']
const GROUP_OPERATIONS: Record<string, string | null> = { $sum: 'sum', $avg: 'avg', $min: 'min', $max: 'max', $first: null, $last: null }
const BEFORE_GROUP = new Set(['$match', '$sort', '$limit', '$skip'])
const AFTER_GROUP = new Set(['$match', '$sort', '$limit', '$skip'])

const traced = shared('mongoose', () => new WeakSet<object>())
const documents = shared('mongooseDocuments', () => new WeakMap<object, object>())
const proxies = shared('mongooseProxies', () => new WeakSet<object>())

const isObject = (value: unknown): value is Bag => typeof value === 'object' && value !== null
const isModel = (value: unknown): value is Model =>
  typeof value === 'function' && typeof (value as Model).modelName === 'string' && isObject((value as Model).schema) &&
  typeof (value as Model).schema.path === 'function' && isObject((value as Model).collection) && typeof (value as Model).Query === 'function'
const isDocument = (value: unknown): value is Bag => isObject(value) && isObject(value.$__) && isObject(value._doc) && isObject(value.$__schema)
const collectionOf = (model: Model) => model.collection.collectionName ?? model.collection.name ?? model.modelName

function populateOf(query: Query): Target['populate'] {
  return populateMap(query._mongooseOptions?.populate)
}

function modelNamed(root: Model, ref: unknown): Model | null {
  if (isModel(ref)) return ref
  if (typeof ref !== 'string') return null
  return root.db?.models?.[ref] ?? root.base?.models?.[ref] ?? null
}

function refOf(schema: Schema, path: string): unknown {
  const type = schema.path(path)
  const ref = type?.options?.ref ?? type?.caster?.options?.ref ?? type?.embeddedSchemaType?.options?.ref
  return ref ?? schema.virtualpath?.(path)?.options?.ref
}

function fieldOf(schema: Schema, key: string): string | null {
  const real = schema.aliases?.[key] ?? key
  if (real === '_id') return real
  const type = schema.pathType(real)
  if (type === 'real' || type === 'nested') return real
  return real === 'id' && type === 'virtual' ? '_id' : null
}

function populateMap(value: unknown): Target['populate'] {
  if (typeof value === 'string') return Object.fromEntries(value.split(/\s+/).filter(Boolean).map((path) => [path, {}]))
  if (Array.isArray(value)) return Object.assign({}, ...value.map(populateMap))
  if (!isObject(value)) return {}
  if (typeof value.path === 'string') return Object.fromEntries(value.path.split(/\s+/).filter(Boolean).map((path) => [path, value]))
  return value as Target['populate']
}

function subschemaOf(schema: Schema, path: string): Schema | null {
  const type = schema.path(path)
  const nested = type?.schema ?? type?.caster?.schema ?? type?.embeddedSchemaType?.schema
  return nested && typeof nested.path === 'function' ? nested : null
}

interface Place {
  collection: string
  schema: Schema | null
  /** Where `schema` starts in the document, for nested paths such as `address.city`. */
  within: string
  /** Path of the current object in the document, shown before each field. */
  path: string
  rowId: string | null
}

function fieldRead(place: Place, key: string, value: unknown): DatabaseRead[] {
  const real = place.schema ? fieldOf(place.schema, `${place.within}${key}`) : null
  if (!real) return []
  const column = `${place.path}${real.slice(place.within.length)}`
  return [databaseRead(place.collection, { column, rowId: place.rowId, value: display(value) })]
}

function traceLean(value: unknown, target: Target, place: Place): unknown {
  if (Array.isArray(value)) return value.map((item) => traceLean(item, target, place))
  if (!isPlainObject(value)) return value
  const here = place.rowId === null && '_id' in value ? { ...place, rowId: display(value._id) } : place
  const copy = { ...value }
  for (const [key, item] of Object.entries(copy)) {
    if (!Array.isArray(item) && !isPlainObject(item)) continue
    const path = `${here.path}${key}`
    const populated = target.populate[path]
    if (populated) {
      const model = modelNamed(target.model, populated.model ?? (here.schema ? refOf(here.schema, `${here.within}${key}`) : null))
      const inner: Target | null = model && { model, populate: populateMap(populated.populate) }
      copy[key] = model && inner ? traceRows(item, inner, { collection: collectionOf(model), schema: model.schema, within: '', path: '', rowId: null }) : item
      continue
    }
    if (!here.schema || refOf(here.schema, `${here.within}${key}`)) continue
    const nested = subschemaOf(here.schema, `${here.within}${key}`)
    const inner: Place = nested
      ? { ...here, schema: nested, within: '', path: `${path}.` }
      : { ...here, within: `${here.within}${key}.`, path: `${path}.` }
    copy[key] = traceLean(item, target, inner)
  }
  return track(copy, (key) => fieldRead(here, key, copy[key]))
}

function traceDocument(document: Bag, place: Place): object {
  const cached = documents.get(document)
  if (cached) return cached
  if (proxies.has(document)) return document
  const here: Place = { ...place, schema: document.$__schema as Schema, within: '', rowId: place.rowId ?? display(document._id) }
  const overwritten = new Set<string>()

  function nested(value: Bag, key: string): object {
    if (value.$isSubdocument === true) {
      const real = here.schema ? fieldOf(here.schema, key) : null
      return real ? traceDocument(value, { ...here, path: `${here.path}${real}.` }) : value
    }
    const model: unknown = value.constructor
    return isModel(model) ? traceDocument(value, { collection: collectionOf(model), schema: null, within: '', path: '', rowId: null }) : value
  }

  function list(items: unknown[], key: string): object {
    const cached = documents.get(items)
    if (cached) return cached
    const proxy = new Proxy(items, {
      get(array, index) {
        const item: unknown = Reflect.get(array, index)
        return typeof index === 'string' && /^\d+$/.test(index) && isDocument(item) ? nested(item, key) : item
      },
    })
    const model: unknown = (items[0] as Bag).constructor
    if ((items[0] as Bag).$isSubdocument !== true && isModel(model)) {
      setArrayReads(proxy, [databaseRead(collectionOf(model), { operation: 'rows', value: String(items.length) })])
    }
    documents.set(items, proxy)
    proxies.add(proxy)
    return proxy
  }

  const proxy = new Proxy(document, {
    get(object, key) {
      const value: unknown = Reflect.get(object, key)
      if (typeof key !== 'string' || key.startsWith('$') || overwritten.has(key)) return value
      if (isDocument(value)) return nested(value, key)
      if (Array.isArray(value) && value.length > 0 && value.every(isDocument)) return list(value, key)
      if (isScalar(value)) absorb(fieldRead(here, key, value))
      return value
    },
    set(object, key, value) {
      if (typeof key === 'string') overwritten.add(key)
      return Reflect.set(object, key, value)
    },
  })
  documents.set(document, proxy)
  proxies.add(proxy)
  return proxy
}

function traceRows(value: unknown, target: Target, place: Place): unknown {
  if (Array.isArray(value)) {
    const rows = value.map((item) => traceRows(item, target, place))
    setArrayReads(rows, [databaseRead(place.collection, { operation: 'rows', value: String(rows.length) })])
    return rows
  }
  if (isDocument(value)) return traceDocument(value, place)
  return traceLean(value, target, place)
}

function traceQueryResult(query: Query, result: unknown): unknown {
  const model = query.model
  if (!isModel(model) || typeof query.op !== 'string' || !RESULTS.has(query.op)) return result
  if (!Array.isArray(result) && !isPlainObject(result) && !isDocument(result)) return result
  return traceRows(result, { model, populate: populateOf(query) }, { collection: collectionOf(model), schema: model.schema, within: '', path: '', rowId: null })
}

type Group = Map<string, { operation: string | null; field: string | null }>

function groupOf(pipeline: unknown): Group | null {
  if (!Array.isArray(pipeline)) return null
  const index = pipeline.findIndex((stage) => isObject(stage) && ('$group' in stage || '$count' in stage))
  if (index < 0) return null
  const stageName = (stage: unknown) => (isObject(stage) && Object.keys(stage).length === 1 ? Object.keys(stage)[0]! : '')
  if (!pipeline.slice(0, index).every((stage) => BEFORE_GROUP.has(stageName(stage)))) return null
  if (!pipeline.slice(index + 1).every((stage) => AFTER_GROUP.has(stageName(stage)))) return null
  const stage = pipeline[index] as Bag
  if (typeof stage.$count === 'string') return new Map([[stage.$count, { operation: 'count', field: null }]])
  if (!isObject(stage.$group)) return null
  const fieldPath = (value: unknown) => (typeof value === 'string' && /^\$[^$]/.test(value) ? value.slice(1) : null)
  const group: Group = new Map()
  for (const [key, value] of Object.entries(stage.$group)) {
    if (key === '_id') {
      const field = fieldPath(value)
      if (field) group.set(key, { operation: null, field })
      continue
    }
    if (!isObject(value) || Object.keys(value).length !== 1) continue
    const [[name, argument]] = Object.entries(value) as [[string, unknown]]
    if (name === '$count' || (name === '$sum' && argument === 1)) group.set(key, { operation: 'count', field: null })
    else if (name in GROUP_OPERATIONS && fieldPath(argument)) group.set(key, { operation: GROUP_OPERATIONS[name]!, field: fieldPath(argument) })
  }
  return group
}

function traceAggregate(model: Model, pipeline: unknown, result: unknown): unknown {
  const group = groupOf(pipeline)
  if (!group || !Array.isArray(result)) return result
  const collection = collectionOf(model)
  const rows = result.map((row) => {
    if (!isPlainObject(row)) return row
    const copy = { ...row }
    return track(copy, (key): Read[] => {
      const source = group.get(key)
      if (!source) return []
      const value = display(copy[key])
      return [databaseRead(collection, { column: source.field, operation: source.operation, value })]
    })
  })
  setArrayReads(rows, [databaseRead(collection, { operation: 'rows', value: String(rows.length) })])
  return rows
}

export function mongoose<T>(model: T): T {
  if (!isModel(model) || traced.has(model)) return model
  traced.add(model)
  const prototype = model.Query.prototype
  const exec: unknown = Reflect.get(prototype, 'exec')
  if (typeof exec === 'function') {
    Reflect.set(prototype, 'exec', async function (this: Query, ...args: unknown[]) {
      const result: unknown = await exec.apply(this, args)
      try {
        return traceQueryResult(this, result)
      } catch {
        return result
      }
    })
  }
  for (const method of COUNTS) {
    replaceMethod(model, method, (count) => (...args: unknown[]) => {
      const query: unknown = count(...args)
      if (isObject(query)) promises.set(query, () => [databaseRead(collectionOf(model), { operation: 'count' })])
      return query
    })
  }
  replaceMethod(model, 'aggregate', (aggregate) => (...args: unknown[]) => {
    const built: unknown = aggregate(...args)
    if (!isObject(built) || typeof built.pipeline !== 'function') return built
    replaceMethod(built, 'exec', (exec) => async (...rest: unknown[]) => {
      const result: unknown = await exec(...rest)
      try {
        return traceAggregate(model, (built.pipeline as Callable)(), result)
      } catch {
        return result
      }
    })
    return built
  })
  return model
}
