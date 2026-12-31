import { shared } from './shared.ts'

export interface CodeLocation {
  file: string
  label: string
  line: number
  source: string
}

export interface DatabaseQuery {
  /** Parameterized SQL, without parameter values. */
  sql: string
  durationMs: number
}

export interface DatabaseRead {
  kind: 'database'
  table: string
  column: string | null
  operation: string | null
  rowId: string | null
  value: string | null
  code: CodeLocation[]
  queries?: DatabaseQuery[]
}

export interface ResponseRead {
  kind: 'response'
  traceId: string
  /** Server to ask for the trace when it is not the page's own. */
  origin?: string
  source: string
  path: string
  code: CodeLocation[]
}

export interface MessageRead {
  kind: 'message'
  source: string
  path: string
  labels: string[]
  value: string | null
  receivedAt: number
  code: CodeLocation[]
}

export type Read = DatabaseRead | ResponseRead | MessageRead
export type Trace = Record<string, Read[]>
export type Lookup = (key: string) => Read[]
export type Reads = Map<string, Read>

export interface Box<T> {
  value: T
  reads: Read[]
}

interface Frame {
  reads: Reads
  location: CodeLocation | undefined
}

const MAX_MESSAGES = 100

const active = shared('active', () => ({ frame: null as Frame | null }))
const lookups = shared('lookups', () => new WeakMap<object, Lookup>())
const arrayReads = shared('arrayReads', () => new WeakMap<object, Read[]>())

function identity(read: Read): string {
  if (read.kind === 'message') return `${read.source}|${read.path}|${read.labels.join('|')}|${read.receivedAt}`
  return read.kind === 'database'
    ? `${read.table}|${read.column}|${read.operation}|${read.rowId}`
    : `${read.traceId}|${read.path}`
}

function addCode(existing: CodeLocation[], added: CodeLocation[]): CodeLocation[] {
  const seen = new Set(existing.map(({ label }) => label))
  return [...existing, ...added.filter(({ label }) => !seen.has(label))]
}

function add(target: Reads, reads: Iterable<Read>, location?: CodeLocation) {
  for (const read of reads) {
    const key = identity(read)
    const code = addCode(target.get(key)?.code ?? [], addCode(read.code, location ? [location] : []))
    target.set(key, { ...read, code })
  }
  const messages = [...target].filter(([, { kind }]) => kind === 'message')
  for (const [key] of messages.slice(0, Math.max(0, messages.length - MAX_MESSAGES))) target.delete(key)
}

export function merge(...groups: (Iterable<Read> | undefined)[]): Read[] {
  const reads: Reads = new Map()
  for (const group of groups) if (group) add(reads, group)
  return [...reads.values()]
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || '$$typeof' in value) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export function isScalar(value: unknown): boolean {
  if (value === undefined || typeof value === 'function') return false
  if (typeof value !== 'object' || value === null) return true
  return !Array.isArray(value) && !isPlainObject(value) && !('then' in value) && !('$$typeof' in value)
}

export function absorb(reads: Iterable<Read> | undefined) {
  if (active.frame && reads) add(active.frame.reads, reads, active.frame.location)
}

function capture<T>(evaluate: () => T, location: CodeLocation | undefined): Box<T> {
  const parent = active.frame
  const current: Frame = { reads: new Map(), location }
  active.frame = current
  try {
    const value = evaluate()
    return { value, reads: [...current.reads.values()] }
  } finally {
    active.frame = parent
  }
}

export function untracked<T>(evaluate: () => T): T {
  const parent = active.frame
  active.frame = null
  try {
    return evaluate()
  } finally {
    active.frame = parent
  }
}

export function box<T>(evaluate: () => T, location: CodeLocation | undefined): Box<T> {
  const result = capture(evaluate, location)
  if (Array.isArray(result.value) && result.reads.length > 0) {
    arrayReads.set(result.value, merge(arrayReads.get(result.value), result.reads))
  }
  return result
}

export function passthrough<T>(evaluate: () => T, location: CodeLocation | undefined): T {
  const { value, reads } = capture(evaluate, location)
  absorb(reads)
  return value
}

export function reference<T>(value: T, reads: Read[] | undefined): T {
  if (isScalar(value)) absorb(reads)
  return value
}

export function length(value: { length: number }): number {
  if (typeof value === 'object' && value !== null) absorb(arrayReads.get(value))
  return value.length
}

export function track<T extends object>(target: T, lookup: Lookup): T {
  const overwritten = new Set<string>()
  const current: Lookup = (key) => (overwritten.has(key) ? [] : lookup(key))
  const proxy = new Proxy(target, {
    get(object, key) {
      const value: unknown = Reflect.get(object, key)
      if (active.frame && typeof key === 'string' && isScalar(value)) absorb(current(key))
      return value
    },
    set(object, key, value) {
      if (typeof key === 'string') overwritten.add(key)
      return Reflect.set(object, key, value)
    },
  })
  lookups.set(proxy, current)
  return proxy
}

export function setLookup(target: object, lookup: Lookup) {
  lookups.set(target, lookup)
}

export function getLookup(target: unknown): Lookup | undefined {
  return typeof target === 'object' && target !== null ? lookups.get(target) : undefined
}

export function setArrayReads(target: object, reads: Read[]) {
  arrayReads.set(target, reads)
}

export function getArrayReads(target: object): Read[] | undefined {
  return arrayReads.get(target)
}

export function from(source: unknown, ...path: string[]): Read[] {
  const key = path.at(-1)
  if (key === undefined) return []
  const owner = path.slice(0, -1).reduce<unknown>((value, part) => (value as Record<string, unknown> | null)?.[part], source)
  return getLookup(owner)?.(key) ?? []
}
