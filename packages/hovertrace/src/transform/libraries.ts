export interface Library {
  /** Name the library exports. */
  name: string
  /** Packages it may be imported from. Leave out when apps generate the package themselves. */
  from?: RegExp
  /** What to hand to the runtime function: `new Name()`, the result of `name()`, or its first argument. */
  traces: 'instance' | 'result' | 'argument'
  /** Function in `runtime.ts` that adds the tracing. */
  runtime: string
}

export const LIBRARIES: Library[] = [
  { name: 'PrismaClient', traces: 'instance', runtime: 'prisma' },
  { name: 'drizzle', from: /^drizzle-orm\//, traces: 'result', runtime: 'drizzle' },
  { name: 'create', from: /^zustand$/, traces: 'argument', runtime: 'store' },
]
