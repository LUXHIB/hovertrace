import { box, isPlainObject, isScalar, setLookup, type Read } from './reads.ts'
import { shared } from './shared.ts'

type Resolver = (source: unknown, args: unknown, context: unknown, info: Info) => unknown

interface Path {
  prev: Path | undefined
  key: string | number
}

interface Info {
  fieldName: string
  path: Path
  returnType: unknown
  variableValues: unknown
}

interface Field {
  name: string
  value: unknown
  reads: Read[]
}

interface Execution {
  parents: Map<string, { keys: (string | number)[]; fields: Map<string, Field> }>
}

interface Schema {
  getTypeMap(): Record<string, unknown>
}

const MAX_PENDING = 50
const executions = shared('graphqlExecutions', () => new WeakMap<object, Execution>())
const pending = shared('graphqlPending', () => [] as Execution[])
const wrapped = shared('graphqlResolvers', () => new WeakSet<Resolver>())

function defaultResolve(source: unknown, args: unknown, context: unknown, info: Info): unknown {
  if ((typeof source !== 'object' || source === null) && typeof source !== 'function') return undefined
  const value = (source as Record<string, unknown>)[info.fieldName]
  if (typeof value !== 'function') return value
  return (source as Record<string, (args: unknown, context: unknown, info: Info) => unknown>)[info.fieldName]!(args, context, info)
}

function keysOf(path: Path): (string | number)[] {
  const keys: (string | number)[] = []
  for (let current: Path | undefined = path; current; current = current.prev) keys.unshift(current.key)
  return keys
}

function serialized(type: unknown, value: unknown): unknown {
  let named = type as { ofType?: unknown; serialize?: (value: unknown) => unknown } | undefined
  while (named?.ofType) named = named.ofType as typeof named
  if (typeof named?.serialize !== 'function') return undefined
  try {
    return named.serialize(value)
  } catch {
    return undefined
  }
}

function record(info: Info, value: unknown, reads: Read[]) {
  const owner = info.variableValues
  if (typeof owner !== 'object' || owner === null) return
  const shown = serialized(info.returnType, value)
  if (shown === undefined) return
  let execution = executions.get(owner)
  if (!execution) {
    execution = { parents: new Map() }
    executions.set(owner, execution)
    pending.push(execution)
    if (pending.length > MAX_PENDING) pending.shift()
  }
  const keys = keysOf(info.path)
  const name = String(keys.pop())
  const id = JSON.stringify(keys)
  const parent = execution.parents.get(id) ?? { keys, fields: new Map<string, Field>() }
  parent.fields.set(name, { name, value: shown, reads })
  execution.parents.set(id, parent)
}

function trace(resolve: Resolver | undefined): Resolver {
  const traced: Resolver = (source, args, context, info) => {
    const { value, reads } = box(() => (resolve ?? defaultResolve)(source, args, context, info), undefined)
    if (reads.length > 0 && value !== null && isScalar(value)) record(info, value, reads)
    return value
  }
  wrapped.add(traced)
  return traced
}

/** Records which reads each field of a GraphQL result came from, so the response can carry them. */
export function graphqlSchema<T>(schema: T): T {
  const types = typeof (schema as Partial<Schema> | null)?.getTypeMap === 'function' ? (schema as Schema).getTypeMap() : {}
  for (const [name, type] of Object.entries(types)) {
    if (name.startsWith('__') || typeof type !== 'object' || type === null || !('isTypeOf' in type)) continue
    const getFields = (type as { getFields?: () => Record<string, { resolve?: Resolver }> }).getFields
    if (typeof getFields !== 'function') continue
    for (const field of Object.values(getFields.call(type))) {
      if (!field.resolve || !wrapped.has(field.resolve)) field.resolve = trace(field.resolve)
    }
  }
  return schema
}

function child(node: unknown, key: string | number): unknown {
  return typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[key] : undefined
}

function matches(execution: Execution, data: unknown): Map<object, Map<string, Field>> | null {
  const targets = new Map<object, Map<string, Field>>()
  for (const { keys, fields } of execution.parents.values()) {
    const node = keys.reduce(child, data)
    if (!isPlainObject(node)) return null
    for (const field of fields.values()) {
      if (JSON.stringify(node[field.name]) !== JSON.stringify(field.value)) return null
    }
    targets.set(node, fields)
  }
  return targets.size > 0 ? targets : null
}

/** Links a GraphQL result about to be sent to the execution that produced it, checking every recorded value. */
export function linkExecution(root: unknown) {
  if (pending.length === 0) return
  for (const result of Array.isArray(root) ? root : [root]) {
    if (!isPlainObject(result) || !isPlainObject(result.data)) continue
    for (let index = pending.length - 1; index >= 0; index--) {
      const targets = matches(pending[index]!, result.data)
      if (!targets) continue
      for (const [node, fields] of targets) setLookup(node, (key) => fields.get(key)?.reads ?? [])
      pending.splice(index, 1)
      break
    }
  }
}
