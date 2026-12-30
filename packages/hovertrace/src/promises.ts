import type { Read } from './reads.ts'
import { shared } from './shared.ts'

export const promises = shared('promises', () => new WeakMap<object, (index?: string) => Read[]>())

export function all(items: Iterable<unknown>): Promise<unknown[]> {
  const list = [...items]
  const result = Promise.all(list)
  promises.set(result, (index) => settled(list[Number(index)]))
  return result
}

export function settled(promise: unknown, index?: string): Read[] {
  return typeof promise === 'object' && promise !== null ? (promises.get(promise)?.(index) ?? []) : []
}

export function resultOf<T extends object>(promise: T, box: { reads: Read[] }): T {
  promises.set(promise, (index) => (index === undefined ? box.reads : []))
  return promise
}

/** Links a promise returned by a library, such as a transaction, to the promise its callback returned. */
export function throughCallback(work: (...args: any[]) => unknown, start: (work: (...args: any[]) => unknown) => unknown): unknown {
  let inner: unknown
  const outer = start((...args) => (inner = work(...args)))
  if (outer instanceof Promise) promises.set(outer, (index) => settled(inner, index))
  return outer
}
