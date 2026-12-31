import type { Plugin } from 'vite'
import { load } from './store.ts'
import { instrument } from './transform.ts'

const ROUTE = /^\/api\/hovertrace\/([^/?#]+)/

export function hovertrace(): Plugin {
  let root = process.cwd()
  return {
    name: 'hovertrace',
    apply: 'serve',
    enforce: 'pre',
    configResolved(config) {
      root = config.root
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const id = ROUTE.exec(request.url ?? '')?.[1]
        if (!id) return next()
        const entry = load(decodeURIComponent(id))
        response.statusCode = entry ? 200 : 404
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(entry ?? { error: 'Trace not found' }))
      })
    },
    transform: {
      filter: { id: { include: /\.tsx?$/, exclude: /\/node_modules\// } },
      handler(code, id) {
        return instrument(code, id, root)
      },
    },
  }
}
