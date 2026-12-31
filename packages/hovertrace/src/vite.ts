import { loadEnv, type Plugin, type ResolvedConfig } from 'vite'
import { configuredEditor, type HovertraceOptions } from './editors.ts'
import { load } from './store.ts'
import { instrument } from './transform.ts'
import { VERSION } from './version.ts'

export type { Editor, HovertraceOptions } from './editors.ts'

const ROUTE = /^\/api\/hovertrace\/([^/?#]+)/

function proxyOrigins(config: ResolvedConfig): string[] {
  const origins = Object.values(config.server.proxy ?? {}).map((entry) => {
    const target = typeof entry === 'string' ? entry : entry.target
    try {
      return typeof target === 'string' ? new URL(target).origin : undefined
    } catch {
      return undefined
    }
  })
  return [...new Set(origins.filter((origin) => origin !== undefined))]
}

async function askBackends(origins: string[], id: string): Promise<unknown> {
  for (const origin of origins) {
    try {
      const response = await fetch(`${origin}/api/hovertrace/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(2000) })
      const entry: unknown = response.ok ? await response.json() : undefined
      if (entry && !(Array.isArray(entry) && entry.length === 0)) return entry
    } catch {
      // A backend that is down or not traced has nothing to add.
    }
  }
  return undefined
}

export function hovertrace(options: HovertraceOptions = {}): Plugin {
  let config: ResolvedConfig
  return {
    name: 'hovertrace',
    apply: 'serve',
    enforce: 'pre',
    config(user, { mode }) {
      const directory = user.envDir === false ? undefined : (user.envDir ?? user.root ?? process.cwd())
      const fromEnv = process.env.HOVERTRACE_EDITOR ?? (directory ? loadEnv(mode, directory, 'HOVERTRACE_').HOVERTRACE_EDITOR : undefined)
      const editor = configuredEditor(options.editor, 'hovertrace()') ?? configuredEditor(fromEnv, 'HOVERTRACE_EDITOR')
      return { define: { 'process.env.HOVERTRACE_EDITOR': JSON.stringify(editor ?? '') } }
    },
    configResolved(resolved) {
      config = resolved
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const match = ROUTE.exec(request.url ?? '')?.[1]
        if (!match) return next()
        const id = decodeURIComponent(match)
        const send = (entry: unknown) => {
          response.statusCode = entry ? 200 : 404
          response.setHeader('content-type', 'application/json')
          response.setHeader('x-hovertrace-version', VERSION)
          response.end(JSON.stringify(entry ?? { error: 'Trace not found' }))
        }
        const local = load(id)
        if (local || !id.startsWith('content-')) return send(local)
        void askBackends(proxyOrigins(config), id).then((entry) => send(entry ?? []))
      })
    },
    transform: {
      filter: { id: { include: /\.tsx?$/, exclude: /\/node_modules\// } },
      handler(code, id) {
        return instrument(code, id, config.root)
      },
    },
  }
}
