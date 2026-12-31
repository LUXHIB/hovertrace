import { getArrayReads, getLookup, isPlainObject, setArrayReads, track, untracked } from './reads.ts'
import { shared } from './shared.ts'
import { hash } from './store.ts'

type Container = Record<string, unknown> | unknown[]
interface Entry {
  node: Container | null
  source: string
}

const MAX_INDEXED = 20_000
const index = shared('contentIndex', () => new Map<string, Entry>())
const adopted = shared('adopted', () => new WeakMap<object, unknown>())

const isContainer = (value: unknown): value is Container => Array.isArray(value) || isPlainObject(value)
const isTraced = (value: object) => getLookup(value) !== undefined || getArrayReads(value) !== undefined

function fingerprints(root: unknown, frozenOnly: boolean): Map<object, string | null> {
  const known = new Map<object, string | null>()
  function visit(value: unknown): string | null {
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return `s${JSON.stringify(value)}`
    }
    if (!isContainer(value)) return null
    if (known.has(value)) return known.get(value)!
    known.set(value, null)
    if (frozenOnly && !Object.isFrozen(value)) return null
    const parts: string[] = []
    let complete = true
    if (Array.isArray(value)) {
      for (const item of value) {
        const part = visit(item)
        complete &&= part !== null
        parts.push(part ?? '')
      }
    } else {
      for (const key of Object.keys(value).sort()) {
        if (value[key] === undefined) continue
        const part = visit(value[key])
        complete &&= part !== null
        parts.push(`${JSON.stringify(key)}:${part}`)
      }
    }
    const fingerprint = complete && parts.length > 0 ? hash(`${Array.isArray(value) ? '[' : '{'}${parts.join(',')}`) : null
    known.set(value, fingerprint)
    return fingerprint
  }
  visit(root)
  return known
}

/** Remembers every object in a traced response by its content, so copies made by client libraries can be recognised. */
export function remember(root: unknown, source: string) {
  untracked(() => {
    for (const [node, fingerprint] of fingerprints(root, false)) {
      if (!fingerprint || !isContainer(node) || !isTraced(node)) continue
      const existing = index.get(fingerprint)
      index.delete(fingerprint)
      const ambiguous = existing !== undefined && (existing.node === null || existing.source !== source)
      index.set(fingerprint, { node: ambiguous ? null : node, source })
    }
    while (index.size > MAX_INDEXED) index.delete(index.keys().next().value!)
  })
}

function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!isContainer(a) || !isContainer(b) || Array.isArray(a) !== Array.isArray(b)) return false
  const keysA = Object.keys(a).filter((key) => (a as Record<string, unknown>)[key] !== undefined)
  const keysB = Object.keys(b).filter((key) => (b as Record<string, unknown>)[key] !== undefined)
  if (keysA.length !== keysB.length) return false
  return keysA.every((key) => Object.hasOwn(b, key) && sameContent((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
}

function rebuild(value: Container, children: (key: string, child: unknown) => unknown): Container {
  const copy: Container = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value))
  for (const key of Object.keys(value)) (copy as Record<string, unknown>)[key] = children(key, (value as Record<string, unknown>)[key])
  return copy
}

function finish(value: Container, copy: Container, like: Container | undefined): unknown {
  const reads = like && Array.isArray(like) ? getArrayReads(like) : undefined
  if (reads) setArrayReads(copy, reads)
  if (Object.isFrozen(value)) Object.freeze(copy)
  const lookup = like && !Array.isArray(like) ? getLookup(like) : undefined
  return lookup && !Array.isArray(copy) ? track(copy, lookup) : copy
}

function copyMatched(value: Container, match: Container): unknown {
  const known = adopted.get(value)
  if (known) return known
  const copy = rebuild(value, (key, child) =>
    isContainer(child) ? copyMatched(child, (match as Record<string, unknown>)[key] as Container) : child,
  )
  const result = finish(value, copy, match)
  adopted.set(value, result)
  return result
}

/**
 * Returns a frozen value whose objects came from a traced response, copied by a library such as a normalized cache,
 * as copies that carry the response's trace. Equal inputs give the same copy, and anything unknown is returned as it is.
 */
export function adopt<T>(value: T): T {
  if (!isContainer(value) || !Object.isFrozen(value) || index.size === 0) return value
  return untracked(() => {
    const known = fingerprints(value, true)
    function visit(node: unknown): unknown {
      if (!isContainer(node) || !Object.isFrozen(node) || isTraced(node)) return node
      if (adopted.has(node)) return adopted.get(node)
      const fingerprint = known.get(node)
      const match = fingerprint ? index.get(fingerprint)?.node : undefined
      if (match && sameContent(node, match)) return copyMatched(node, match)
      let changed = false
      const copy = rebuild(node, (_, child) => {
        const result = visit(child)
        changed ||= result !== child
        return result
      })
      const result = changed ? finish(node, copy, undefined) : node
      adopted.set(node, result)
      return result
    }
    return visit(value) as T
  })
}

const asText = (value: unknown) => (value instanceof Date ? value.toISOString() : value)
const sameValue = (a: unknown, b: unknown) => Object.is(a, b) || Object.is(asText(a), asText(b))

function nodesOf(root: unknown): Set<object> {
  const nodes = new Set<object>()
  const visit = (value: unknown) => {
    if (!isContainer(value) || nodes.has(value)) return
    nodes.add(value)
    for (const child of Object.values(value)) visit(child)
  }
  visit(root)
  return nodes
}

/**
 * Gives objects a library has just created by copying `source`, such as structural sharing, the trace of the object at
 * the same place in `source`. Objects in `existing` were already handed out and are left alone.
 */
export function carry<T>(copy: T, source: unknown, existing: unknown): T {
  return untracked(() => {
    const before = nodesOf(existing)
    const fromSource = nodesOf(source)
    function visit(node: unknown, like: unknown): unknown {
      if (!isContainer(node) || !isContainer(like) || node === like || before.has(node) || fromSource.has(node)) return node
      if (Array.isArray(node) !== Array.isArray(like) || Object.isFrozen(node) || isTraced(node)) return node
      for (const key of Object.keys(node)) {
        const child = (node as Record<string, unknown>)[key]
        const result = visit(child, (like as Record<string, unknown>)[key])
        if (result !== child) (node as Record<string, unknown>)[key] = result
      }
      if (Array.isArray(node)) {
        const reads = getArrayReads(like)
        if (reads) setArrayReads(node, reads)
        return node
      }
      const lookup = getLookup(like)
      if (!lookup) return node
      const shared = like as Record<string, unknown>
      return track(node, (key) => untracked(() => (sameValue(node[key], shared[key]) ? lookup(key) : [])))
    }
    return visit(copy, source) as T
  })
}
