import { collect, mark } from './objects.ts'
import type { MessageRead, Read } from './reads.ts'
import { shared } from './shared.ts'
import { save, textId } from './store.ts'

type Reader = (path: string, value: unknown, labels: string[]) => Read[]

const MAX_TEXTS = 500
const texts = shared('texts', () => new Map<string, Reader>())
/** The original JSON.stringify, also when a traced server has replaced it. */
const originalStringify = shared('stringify', () => JSON.stringify)

function remember(text: string, reader: Reader) {
  texts.delete(text)
  texts.set(text, reader)
  if (texts.size > MAX_TEXTS) texts.delete(texts.keys().next().value!)
}

export function stringify(...args: Parameters<typeof JSON.stringify>): string {
  const text = originalStringify(...args)
  if (typeof text === 'string' && typeof args[0] === 'object' && !args[1]) {
    const trace = collect(args[0])
    if (Object.keys(trace).length > 0) {
      remember(text, (path) => trace[path] ?? [])
      if (typeof window === 'undefined') save(trace, textId(text))
    } else {
      texts.delete(text)
    }
  }
  return text
}

export function parse(...args: Parameters<typeof JSON.parse>): unknown {
  const value: unknown = JSON.parse(...args)
  const reader = args[1] ? undefined : texts.get(args[0])
  return reader ? mark(value, reader) : value
}

export interface MessageServer {
  origin?: string
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** The server that sent a message, if the page may ask it for traces: its own origin or one on this machine. */
export function messageServer(url: URL, pageOrigin: string): MessageServer | undefined {
  const protocol = url.protocol === 'wss:' ? 'https:' : url.protocol === 'ws:' ? 'http:' : url.protocol
  if (protocol !== 'http:' && protocol !== 'https:') return undefined
  const origin = `${protocol}//${url.host}`
  if (origin === pageOrigin) return {}
  return LOOPBACK.has(url.hostname) ? { origin } : undefined
}

export function rememberMessage(text: string, source: string, receivedAt = Date.now(), server?: MessageServer) {
  const link = server ? { traceId: textId(text), ...(server.origin ? { origin: server.origin } : {}) } : {}
  remember(text, (path, value, labels) => {
    const shown = typeof value === 'object' && value !== null ? null : String(value)
    const read: MessageRead = { kind: 'message', source, path, labels, value: shown, receivedAt, code: [], ...link }
    return [read]
  })
}

function patchMessages(): boolean {
  if (typeof window === 'undefined') return false
  const descriptor = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'data')
  const read = descriptor?.get
  if (!read) return false
  const seen = new WeakSet<MessageEvent>()
  Object.defineProperty(MessageEvent.prototype, 'data', {
    ...descriptor,
    get(this: MessageEvent) {
      const data: unknown = read.call(this)
      const { target } = this
      if (typeof data === 'string' && !seen.has(this) && (target instanceof WebSocket || target instanceof EventSource)) {
        seen.add(this)
        const url = new URL(target.url)
        const { origin, protocol, host, pathname } = url
        const source = `${origin === 'null' ? `${protocol}//${host}` : origin}${pathname}`
        if (!pathname.startsWith('/_next/')) rememberMessage(data, source, Date.now(), messageServer(url, location.origin))
      }
      return data
    },
  })
  return true
}

shared('messages', patchMessages)
