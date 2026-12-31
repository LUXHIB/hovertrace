import type { Read, Trace } from './reads.ts'
import { shared } from './shared.ts'

const MAX_ENTRIES = 5000
const MAX_LIVE_ENTRIES = 2000
const MAX_READS = 200

type Entry = Read[] | Trace
const entries = /* @__PURE__ */ shared('entries', () => new Map<string, Entry>())
const liveEntries = /* @__PURE__ */ shared('liveEntries', () => new Map<string, Entry>())

const isLive = (entry: Entry) => (Array.isArray(entry) ? entry : Object.values(entry).flat()).some(({ kind }) => kind === 'message')

export function hash(text: string): string {
  let first = 5381
  let second = 52711
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    first = (Math.imul(first, 33) ^ code) >>> 0
    second = (Math.imul(second, 31) ^ code) >>> 0
  }
  return first.toString(36) + second.toString(36)
}

export const textId = (text: string) => `content-${hash(text)}`

export function contentId(value: unknown): string | null {
  try {
    return textId(JSON.stringify(value))
  } catch {
    return null
  }
}

export function save(entry: Entry, name?: string): string {
  const limited = Array.isArray(entry)
    ? entry.slice(0, MAX_READS)
    : Object.fromEntries(Object.entries(entry).map(([path, reads]) => [path, reads.slice(0, MAX_READS)]))
  const id = name ?? hash(JSON.stringify(limited))
  const [pool, limit] = isLive(limited) ? [liveEntries, MAX_LIVE_ENTRIES] : [entries, MAX_ENTRIES]
  pool.delete(id)
  pool.set(id, limited)
  if (pool.size > limit) pool.delete(pool.keys().next().value!)
  return id
}

export function load(id: string): Entry | undefined {
  return entries.get(id) ?? liveEntries.get(id)
}
