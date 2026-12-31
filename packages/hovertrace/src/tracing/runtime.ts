import type { CodeLocation } from './reads.ts'

export { object, property, spread } from './objects.ts'
export { argument, loaded, served } from './loaders.ts'
export { action, hookCall, hookEnter, hooked, hookReturn, hookTuple, returned, selected, sent, state, stateReads, store } from './boundaries.ts'
export { parse, stringify } from './json.ts'
export { drizzle } from '../databases/drizzle.ts'
export { prisma } from '../databases/prisma.ts'
export { all, resultOf, settled } from './promises.ts'
export { assigned, box, from, guard, length, member, merge, passthrough, reference, updated } from './reads.ts'

export function locations(file: string, label: string, lines: [number, string][]): CodeLocation[] {
  return lines.map(([line, source]) => ({ file, label: `${label}:${line}`, line, source }))
}
