import { cloneElement, type ReactElement } from 'react'
import { collect, TRACE_PROP, untracedText } from './objects.ts'
import { setLookup, type CodeLocation, type Trace } from './reads.ts'
import { save } from './store.ts'

export { argument, object, property, spread } from './objects.ts'
export { action, returned, selected, sent, state, stateReads, store } from './boundaries.ts'
export { parse, stringify } from './json.ts'
export { drizzle } from './drizzle.ts'
export { prisma } from './prisma.ts'
export { all, resultOf, settled } from './promises.ts'
export { box, from, length, merge, passthrough, reference } from './reads.ts'

export function locations(file: string, label: string, lines: [number, string][]): CodeLocation[] {
  return lines.map(([line, source]) => ({ file, label: `${label}:${line}`, line, source }))
}

function isClientReference(type: unknown): boolean {
  return typeof type === 'function' && '$$typeof' in type && type.$$typeof === Symbol.for('react.client.reference')
}

export function element(origins: Trace, node: ReactElement<Record<string, unknown>>): ReactElement {
  const text = origins.children ? { 'data-origin': save(origins.children) } : undefined
  if (typeof node.type === 'string') {
    const location = untracedText(origins)
    const attributes = text ?? (location && { 'data-untraced': JSON.stringify(location) })
    return attributes ? cloneElement(node, attributes) : node
  }

  const trace = isClientReference(node.type) ? collect({ ...node.props }, (key) => origins[key] ?? []) : {}
  const received = Object.keys(trace).length > 0 ? { [TRACE_PROP]: save(trace) } : undefined
  const result = text || received ? cloneElement(node, { ...text, ...received }) : node
  setLookup(result.props, (key) => origins[key] ?? [])
  return result
}
