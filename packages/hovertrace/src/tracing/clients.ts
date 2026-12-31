import { adopt, carry } from './content.ts'
import { shared } from './shared.ts'

type Share = (previous: unknown, next: unknown) => unknown

interface QueryClientLike {
  getDefaultOptions(): { queries?: { structuralSharing?: unknown } & Record<string, unknown> } & Record<string, unknown>
  setDefaultOptions(options: Record<string, unknown>): void
}

interface Diff {
  result?: unknown
}

interface CacheLike {
  diff(options: unknown): Diff
  read(options: unknown): unknown
}

const diffs = shared('diffs', () => new WeakMap<object, Diff>())

/** TanStack Query: copies made by structural sharing keep the trace of the data they were copied from. */
export function queryClient<T>(client: T, replaceEqualDeep?: Share): T {
  const target = client as Partial<QueryClientLike> | null
  if (typeof replaceEqualDeep !== 'function' || typeof target?.getDefaultOptions !== 'function' || typeof target.setDefaultOptions !== 'function') {
    return client
  }
  const defaults = target.getDefaultOptions()
  const sharing = defaults.queries?.structuralSharing
  if (sharing !== undefined && sharing !== true) return client
  const structuralSharing: Share = (previous, next) => carry(replaceEqualDeep(previous, next), next, previous)
  target.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, structuralSharing } })
  return client
}

/** Apollo Client: results the normalized cache rebuilds are matched to the responses they came from. */
export function apolloCache<T>(cache: T): T {
  const target = cache as Partial<CacheLike> | null
  const { diff, read } = target ?? {}
  if (typeof diff !== 'function' || typeof read !== 'function') return cache
  target!.diff = function (this: unknown, options: unknown) {
    const result = diff.call(this, options)
    if (typeof result !== 'object' || result === null || !('result' in result)) return result
    const adopted = adopt(result.result)
    if (adopted === result.result) return result
    const known = diffs.get(result)
    if (known) return known
    const copy = { ...result, result: adopted }
    diffs.set(result, copy)
    return copy
  }
  target!.read = function (this: unknown, options: unknown) {
    return adopt(read.call(this, options))
  }
  return cache
}

interface Payload {
  json: unknown
  meta?: unknown
}

interface Transformer {
  serialize(value: unknown, ...rest: unknown[]): Payload
  deserialize(payload: Payload, ...rest: unknown[]): unknown
}

const transformers = shared('transformers', () => new WeakMap<object, object>())

/** superjson: what it copies on the way out and back in keeps the trace of the value it copied. */
export function superjson<T>(transformer: T): T {
  const target = transformer as Partial<Transformer> | null
  if (typeof target?.serialize !== 'function' || typeof target.deserialize !== 'function') return transformer
  const known = transformers.get(target)
  if (known) return known as T
  const { serialize, deserialize } = target
  const traced: Transformer = {
    serialize(value, ...rest) {
      const payload = serialize.call(target, value, ...rest)
      if (typeof payload === 'object' && payload !== null && 'json' in payload) payload.json = carry(payload.json, value, undefined)
      return payload
    },
    deserialize(payload, ...rest) {
      const value = deserialize.call(target, payload, ...rest)
      return typeof payload === 'object' && payload !== null ? carry(value, payload.json, undefined) : value
    },
  }
  const wrapper = new Proxy(target, {
    get: (object, key, receiver) => (key === 'serialize' || key === 'deserialize' ? traced[key] : Reflect.get(object, key, receiver)),
  })
  transformers.set(target, wrapper)
  return wrapper as T
}
