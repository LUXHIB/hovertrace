import {
  box, from, getLookup, getSourceReads, isPlainObject, isScalar, merge, setArrayReads, track,
  type CodeLocation, type Read, type Trace,
} from './reads.ts'
import { shared } from './shared.ts'
import { save, textId } from './store.ts'

export const TRACE_HEADER = 'x-hovertrace'
export const TRACE_PROP = 'data-origin-props'

const MAX_LABEL = 40

const untraced = shared('untraced', () => new WeakMap<Trace, CodeLocation>())
const received = shared('received', () => new WeakMap<object, unknown>())

export function property<T>(origins: Trace, key: string, evaluate: () => T, location: CodeLocation | undefined): T {
  const { value, reads } = box(evaluate, location)
  const visible = key !== 'children' || typeof value === 'string' || typeof value === 'number'
  if (reads.length > 0 && visible && isScalar(value)) origins[key] = merge(origins[key], reads)
  else if (location && key === 'children' && visible && String(value).trim() && !untraced.has(origins)) untraced.set(origins, location)
  return value
}

export function untracedText(origins: Trace): CodeLocation | undefined {
  return origins.children ? undefined : untraced.get(origins)
}

export function spread<T>(origins: Trace, source: T): T {
  if (typeof source === 'object' && source !== null) {
    for (const key of Object.keys(source)) origins[key] = from(source, key)
  }
  return source
}

export function object<T extends object>(origins: Trace, value: T): T {
  return Object.values(origins).some((reads) => reads.length > 0) ? track(value, (key) => origins[key] ?? []) : value
}

export function collect(root: unknown, rootLookup = getLookup(root)): Trace {
  const trace: Trace = {}
  const seen = new Set<object>()

  function visit(value: unknown, path: string, reads: Read[] | undefined) {
    if (reads && reads.length > 0) trace[path] = reads
    if (typeof value !== 'object' || value === null || seen.has(value)) return
    const lookup = value === root ? rootLookup : getLookup(value)
    const readsOf = (item: unknown, key: string) => (Array.isArray(item) ? getSourceReads(item) : isScalar(item) ? lookup?.(key) : undefined)
    if (Array.isArray(value)) {
      seen.add(value)
      value.forEach((item, index) => visit(item, `${path}[${index}]`, readsOf(item, String(index))))
    } else if (isPlainObject(value)) {
      seen.add(value)
      for (const [key, item] of Object.entries(value)) visit(item, path ? `${path}.${key}` : key, readsOf(item, key))
    }
  }

  visit(root, '', Array.isArray(root) ? getSourceReads(root) : undefined)
  return trace
}

export function mark<T>(root: T, read: (path: string, value: unknown, labels: string[]) => Read[]): T {
  function visit(value: unknown, path: string, labels: string[]): unknown {
    if (typeof value !== 'object' || value === null) return value
    const known = received.get(value)
    if (known) return known
    if (Array.isArray(value)) {
      const items = value.map((item, index) => visit(item, `${path}[${index}]`, labels))
      setArrayReads(items, read(path, value, labels))
      received.set(value, items)
      return items
    }
    if (!isPlainObject(value)) return value
    const at = (key: string) => (path ? `${path}.${key}` : key)
    const own = Object.values(value).filter((item) => typeof item === 'string' && item.length <= MAX_LABEL) as string[]
    const nested = [...labels, ...own]
    const copy = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visit(item, at(key), nested)]))
    const result = track(copy, (key) => read(at(key), copy[key], nested))
    received.set(value, result)
    return result
  }

  return visit(root, '', []) as T
}

export function receive<T>(root: T, traceId: string, source: string, origin?: string): T {
  return mark(root, (path) => [{ kind: 'response', traceId, origin, source, path, code: [] }])
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])
const OWN_PATHS = /^\/(api\/hovertrace\/|_next\/|@|__)/

export function argument<T>(value: T): T {
  if (!isPlainObject(value)) return value
  const traceId = value[TRACE_PROP]
  if (typeof traceId === 'string') return receive(value, traceId, 'Server component props')
  const lookup = getLookup(value)
  return lookup ? track(value, lookup) : value
}

function patchResponses() {
  if (typeof window === 'undefined') {
    const json = Response.json
    Response.json = function (body: unknown, init?: ResponseInit) {
      const response = json.call(Response, body, init)
      const trace = collect(body)
      if (Object.keys(trace).length > 0) response.headers.set(TRACE_HEADER, save(trace))
      return response
    }
  } else {
    const json = Response.prototype.json
    Response.prototype.json = async function (this: Response) {
      const url = new URL(this.url || location.href)
      const source = url.pathname + url.search
      const traceId = this.headers.get(TRACE_HEADER)
      if (traceId) return receive(await json.call(this), traceId, source)
      const sameOrigin = url.origin === location.origin
      if ((!sameOrigin && !LOOPBACK.has(url.hostname)) || OWN_PATHS.test(url.pathname)) return json.call(this)
      const text = await this.text()
      const body: unknown = JSON.parse(text)
      return sameOrigin ? receive(body, textId(text), source) : receive(body, textId(text), url.origin + source, url.origin)
    }
  }
  return true
}

shared('responses', patchResponses)
