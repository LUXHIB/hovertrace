import { REGISTER, SetupError, type Kind } from '../detect.ts'
import type { Checks } from './checks.ts'
import type { Proxy } from './vite-config.ts'

export const CHECK_PATH = '/api/hovertrace/doctor-check'

export type Probe =
  | { result: 'traced'; version?: string }
  | { result: 'redirect'; location: string }
  | { result: 'blocked'; status: number }
  | { result: 'page'; status: number }
  | { result: 'other'; status: number }
  | { result: 'down' }
  | { result: 'slow' }

export function normalizeUrl(url: string): string {
  const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `http://${url}`
  try {
    const parsed = new URL(withProtocol)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error()
    return parsed.href.replace(/\/+$/, '')
  } catch {
    throw new SetupError(`"${url}" is not a web address. Use one like http://localhost:3000.`)
  }
}

export async function probe(base: string, timeout = 15_000): Promise<Probe> {
  let response: Response
  try {
    response = await fetch(`${base}${CHECK_PATH}`, { redirect: 'manual', signal: AbortSignal.timeout(timeout) })
  } catch (error) {
    return error instanceof Error && error.name === 'TimeoutError' ? { result: 'slow' } : { result: 'down' }
  }
  const { status, headers } = response
  const version = headers.get('x-hovertrace-version')
  const body = await response.text().catch(() => '')
  if (version) return { result: 'traced', version }
  if (status === 404 && /^\s*\{\s*"error"\s*:\s*"Trace not found"\s*\}\s*$/.test(body)) return { result: 'traced' }
  if (status >= 300 && status < 400) return { result: 'redirect', location: headers.get('location') ?? 'another page' }
  if (status === 401 || status === 403) return { result: 'blocked', status }
  if (headers.get('content-type')?.includes('text/html') || /^\s*<(!doctype|html)/i.test(body)) return { result: 'page', status }
  return { result: 'other', status }
}

const WIRING_FIX: Record<Kind, string> = {
  next: 'Check that the route file exists and that middleware lets /api/hovertrace/* through, then restart next dev.',
  vite: 'Add hovertrace() to plugins in your Vite config, then restart the dev server.',
  server: `Start the server with ${REGISTER}, without NODE_ENV=production.`,
}
const MIDDLEWARE_FIX = 'Let /api/hovertrace/* through your middleware or proxy during development.'

export async function checkLive(url: string, kind: Kind, installed: string | undefined, checks: Checks) {
  checks.group = 'Live'
  const found = await probe(url)
  switch (found.result) {
    case 'traced':
      checks.ok(`${url} answers trace requests${found.version ? ` (hovertrace ${found.version})` : ''}.`)
      if (!found.version) checks.note('The running server uses an older hovertrace. Restart it to use the installed version.')
      else if (installed && found.version !== installed) checks.note(`The running server uses hovertrace ${found.version}, but ${installed} is installed. Restart it.`)
      break
    case 'redirect':
      checks.problem(`${url}${CHECK_PATH} redirects to ${found.location}. Sign-in middleware is probably in the way.`, MIDDLEWARE_FIX)
      break
    case 'blocked':
      checks.problem(`${url}${CHECK_PATH} answered ${found.status}. Sign-in middleware is probably in the way.`, MIDDLEWARE_FIX)
      break
    case 'page':
      checks.problem(`${url}${CHECK_PATH} answered with a web page, not Hovertrace.`, WIRING_FIX[kind])
      break
    case 'other':
      checks.problem(`${url}${CHECK_PATH} answered ${found.status} without Hovertrace. A production build never answers.`, WIRING_FIX[kind])
      break
    case 'down':
      checks.problem(`Nothing answers at ${url}.`, 'Start your dev server, then run this again.')
      break
    case 'slow':
      checks.problem(`${url} did not answer within 15 seconds.`, 'Check that the dev server is running and not stuck, then run this again.')
      break
  }
}

export async function checkProxyTargets(proxies: Proxy[], checks: Checks) {
  const origins = new Set(proxies.filter(({ target }) => URL.canParse(target)).map(({ target }) => new URL(target).origin))
  for (const origin of origins) {
    const found = await probe(origin, 5000)
    if (found.result === 'traced') checks.ok(`The API server at ${origin} is traced.`)
    else if (found.result === 'down' || found.result === 'slow') checks.note(`The API server at ${origin} is not running.`)
    else checks.note(`The API server at ${origin} is not traced. Start it with ${REGISTER} to see its database values.`)
  }
}
