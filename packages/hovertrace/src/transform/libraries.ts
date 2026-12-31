export interface Library {
  /** Name the library exports. */
  name: string
  /** Packages it may be imported from, by name or as a default or namespace import (`pg.Pool`). Leave out when apps generate the package themselves. */
  from?: RegExp
  /** What to hand to the runtime function: `new Name()`, the result of `name()`, or its first argument. */
  traces: 'instance' | 'result' | 'argument'
  /** Function in `runtime.ts` that adds the tracing. */
  runtime: string
}

export const ROUTERS = /^(react-router(-dom)?|@remix-run\/react|@tanstack\/react-(router|start))$/
export const SERVER_FUNCTIONS = /^@tanstack\/(react-)?start$/

export const LIBRARIES: Library[] = [
  { name: 'PrismaClient', traces: 'instance', runtime: 'prisma' },
  { name: 'drizzle', from: /^drizzle-orm\//, traces: 'result', runtime: 'drizzle' },
  { name: 'Kysely', from: /^kysely$/, traces: 'instance', runtime: 'kysely' },
  { name: 'Pool', from: /^pg$/, traces: 'instance', runtime: 'pg' },
  { name: 'Client', from: /^pg$/, traces: 'instance', runtime: 'pg' },
  { name: 'model', from: /^mongoose$/, traces: 'result', runtime: 'mongoose' },
  { name: 'create', from: /^zustand$/, traces: 'argument', runtime: 'store' },
  { name: 'useLoaderData', from: ROUTERS, traces: 'result', runtime: 'loaded' },
  { name: 'useRouteLoaderData', from: ROUTERS, traces: 'result', runtime: 'loaded' },
]
