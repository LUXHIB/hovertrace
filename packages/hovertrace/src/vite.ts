import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'
import { load } from './store.ts'
import { instrument } from './transform.ts'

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

function resolvable(root: string, name: string): boolean {
  try {
    createRequire(join(root, 'package.json')).resolve(name)
    return true
  } catch {
    return false
  }
}

function prebundled(root: string): string[] {
  if (!resolvable(root, 'hovertrace/runtime')) return []
  return resolvable(root, 'react') ? ['hovertrace/runtime', 'hovertrace/element', 'hovertrace/inspector'] : ['hovertrace/runtime']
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

export function hovertrace(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'hovertrace',
    apply: 'serve',
    enforce: 'pre',
    config(user) {
      return { optimizeDeps: { include: prebundled(resolve(user.root ?? '.')) } }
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
          response.end(JSON.stringify(entry ?? { error: 'Trace not found' }))
        }
        const local = load(id)
        if (local || !id.startsWith('content-')) return send(local)
        void askBackends(proxyOrigins(config), id).then((entry) => send(entry ?? []))
      })
    },
    transform: {
      filter: { id: { include: /\.tsx?(\?|$)/, exclude: [/\/node_modules\//, /[?&](raw|url|worker|sharedworker|inline)\b/] } },
      handler(code, id) {
        return instrument(code, id.replace(/\?.*$/, ''), config.root)
      },
    },
  }
}
