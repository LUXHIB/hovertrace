import { collect, object, receive, spread } from './objects.ts'
import { absorb, box, getArrayReads, getLookup, isPlainObject, isScalar, merge, type CodeLocation, type Read, type Trace } from './reads.ts'
import { shared } from './shared.ts'
import { contentId, save } from './store.ts'

type Setter = (...args: never[]) => unknown
type Initializer = (set: (partial: unknown, replace?: boolean, ...options: unknown[]) => void, ...rest: unknown[]) => object

const stateHistory = shared('stateHistory', () => new WeakMap<Setter, Map<unknown, Read[]>>())
const hooks = shared('hooks', () => ({ pending: null as HookResult | null }))

interface HookResult {
  done: boolean
  value?: unknown
  reads: Read[]
  items?: Read[][]
}

export function sent<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value
  const trace = collect(value)
  const id = Object.keys(trace).length > 0 ? contentId(value) : null
  if (id) save(trace, id)
  return value
}

export function action<T>(result: T): T | Promise<unknown> {
  if (typeof window === 'undefined' || !(result instanceof Promise)) return result
  return result.then((value: unknown) => {
    const known = getLookup(value) ?? (Array.isArray(value) ? getArrayReads(value) : undefined)
    const id = !known && (isPlainObject(value) || Array.isArray(value)) ? contentId(value) : null
    return id ? receive(value, id, 'Server action') : value
  })
}

export function returned<T>(result: { reads: Read[] }, evaluate: () => T, location: CodeLocation | undefined): T {
  const { value, reads } = box(evaluate, location)
  if (isScalar(value)) result.reads = reads
  return value
}

export function state<T>(setter: Setter, evaluate: () => T, location: CodeLocation | undefined, guard?: Read[]): T {
  const { value, reads } = box(evaluate, location)
  if (isScalar(value)) {
    const history = stateHistory.get(setter) ?? new Map<unknown, Read[]>()
    history.delete(value)
    history.set(value, guard ? merge(guard, reads) : reads)
    if (history.size > 50) history.delete(history.keys().next().value)
    stateHistory.set(setter, history)
  }
  return value
}

export function stateReads(setter: Setter, value: unknown): Read[] {
  return stateHistory.get(setter)?.get(value) ?? []
}

export function store(initialize: Initializer): Initializer {
  return (set, ...rest) => {
    const tracedSet = (partial: unknown, replace?: boolean, ...options: unknown[]) =>
      set(
        (previous: object) => {
          const next: unknown = typeof partial === 'function' ? partial(previous) : partial
          if (replace || next === previous || typeof next !== 'object' || next === null) return next
          const origins: Trace = {}
          spread(origins, previous)
          spread(origins, next)
          return object(origins, { ...previous, ...next })
        },
        true,
        ...options,
      )
    return initialize(tracedSet, ...rest)
  }
}

export function selected(hook: unknown, select: (value: unknown) => unknown): Read[] {
  const read = typeof hook === 'function' && 'getState' in hook ? hook.getState : undefined
  return typeof read === 'function' ? box(() => select(read()), undefined).reads : []
}

/** Called just before `const value = useCustomHook()`, so the hook's return can hand its reads to the caller. */
export function hookCall(): HookResult {
  const result: HookResult = { done: false, reads: [] }
  hooks.pending = result
  return result
}

export function hookEnter(): HookResult {
  const result = hooks.pending ?? { done: false, reads: [] }
  hooks.pending = null
  return result
}

export function hookReturn<T>(result: HookResult, evaluate: () => T, location: CodeLocation | undefined): T {
  const { value, reads } = box(evaluate, location)
  absorb(reads)
  Object.assign(result, { done: true, value, reads, items: undefined })
  return value
}

export function hookTuple(result: HookResult, items: (() => unknown)[], location: CodeLocation | undefined): unknown[] {
  const boxes = items.map((item) => box(item, location))
  const value = boxes.map((item) => item.value)
  const reads = merge(...boxes.map((item) => item.reads))
  absorb(reads)
  Object.assign(result, { done: true, value, reads, items: boxes.map((item) => item.reads) })
  return value
}

export function hooked(result: HookResult, value: unknown, index?: number): Read[] {
  if (!result.done || !Object.is(result.value, value)) return []
  return index === undefined ? result.reads : (result.items?.[index] ?? [])
}
