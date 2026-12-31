import { sent } from './boundaries.ts'
import { argument as received, receive } from './objects.ts'
import { getArrayReads, getLookup, isPlainObject } from './reads.ts'
import { contentId } from './store.ts'

const SOURCE = 'Loader data'
const onServer = () => typeof window === 'undefined'

export function loaded<T>(value: T): T {
  if (!isPlainObject(value) && !Array.isArray(value)) return value
  if (onServer()) sent(value)
  else if (getLookup(value) ?? getArrayReads(value)) return value
  const id = contentId(value)
  return id ? receive(value, id, SOURCE) : value
}

const isDataWithInit = (value: object): value is { data: unknown } =>
  'type' in value && value.type === 'DataWithResponseInit' && 'data' in value

function save<T>(value: T): T {
  sent(typeof value === 'object' && value !== null && isDataWithInit(value) ? value.data : value)
  return value
}

export function served<T>(value: T): T | Promise<unknown> {
  if (!onServer()) return value
  if (typeof value === 'object' && value !== null && 'then' in value && typeof value.then === 'function') {
    return Promise.resolve(value).then(save)
  }
  return save(value)
}

const isRouteProps = (value: Record<string, unknown>) => 'loaderData' in value && 'params' in value && 'matches' in value

export function argument<T>(value: T): T {
  const result = received(value)
  if (!isPlainObject(result) || !isRouteProps(result) || result.loaderData === undefined) return result
  return { ...result, loaderData: loaded(result.loaderData) } as T
}
