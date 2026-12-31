import type { CodeLocation, DatabaseRead, MessageRead, Read, Trace } from '../tracing/reads.ts'
import { load } from '../tracing/store.ts'

export interface Origins {
  messages: MessageRead[]
  responses: { source: string; path: string }[]
  code: CodeLocation[]
  database: DatabaseRead[]
}

const requests = new Map<string, Promise<Read[] | Trace>>()

function find(id: string, origin = ''): Promise<Read[] | Trace> {
  const local = load(id)
  if (local) return Promise.resolve(local)
  const url = `${origin}/api/hovertrace/${id}`
  const known = requests.get(url)
  if (known) return known
  const request = fetch(url).then((response) => {
    if (!response.ok) throw new Error('This trace has expired. Reload the page.')
    return response.json() as Promise<Read[] | Trace>
  })
  requests.set(url, request)
  request.catch(() => requests.delete(url))
  return request
}

export async function resolveOrigins(id: string): Promise<Origins> {
  const origins: Origins = { messages: [], responses: [], code: [], database: [] }
  const labels = new Set<string>()

  async function visit(reads: Read[]) {
    for (const read of reads) {
      if (read.kind === 'response') {
        origins.responses.push({ source: read.source, path: read.path })
        const trace: Read[] | Trace = await find(read.traceId, read.origin).catch(() => ({}))
        if (!Array.isArray(trace)) await visit(trace[read.path] ?? [])
      } else if (read.kind === 'message') {
        origins.messages.push(read)
      } else {
        origins.database.push(read)
      }
      for (const location of read.code) {
        if (!labels.has(location.label)) origins.code.push(location)
        labels.add(location.label)
      }
    }
  }

  const entry = await find(id)
  if (Array.isArray(entry)) await visit(entry)
  return origins
}
