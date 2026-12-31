import { detectKind, NO_PROJECT, readPackage, SetupError, type Kind } from '../detect.ts'
import { Checks, GROUPS, type Check } from './checks.ts'
import { checkDatabase, checkInstall, checkNode } from './common.ts'
import { checkLive, checkProxyTargets, normalizeUrl } from './live.ts'
import { checkNext } from './next.ts'
import { checkServer } from './server.ts'
import { checkVite } from './vite.ts'
import type { Proxy } from './vite-config.ts'

export interface DoctorOptions {
  url?: string
  nodeVersion?: string
}

export interface DoctorResult {
  kind: Kind
  checks: Check[]
  problems: number
  live: boolean
}

const NAMES: Record<Kind, string> = { next: 'Next.js app', vite: 'Vite app', server: 'Node server' }
const EXAMPLE_URLS: Record<Kind, string> = { next: 'http://localhost:3000', vite: 'http://localhost:5173', server: 'http://localhost:3000' }

export async function doctor(root: string, { url, nodeVersion = process.version }: DoctorOptions = {}): Promise<DoctorResult> {
  const found = readPackage(root)
  const kind = detectKind(found)
  if (!kind) throw new SetupError(NO_PROJECT)
  const base = url === undefined ? undefined : normalizeUrl(url)

  const checks = new Checks()
  const installed = checkInstall(root, found, checks)
  checkNode(kind, found, nodeVersion, checks)
  let proxies: Proxy[] = []
  if (kind === 'next') checkNext(root, found, checks)
  else if (kind === 'vite') proxies = checkVite(root, found, checks)
  else checkServer(found, checks)
  checkDatabase(root, found, kind, checks)

  if (base) {
    await checkLive(base, kind, installed, checks)
    await checkProxyTargets(proxies, checks)
  }
  return { kind, checks: checks.list, problems: checks.list.filter(({ mark }) => mark === 'problem').length, live: base !== undefined }
}

export function formatReport({ kind, checks, problems, live }: DoctorResult, root: string): string {
  const lines = [`Checking the ${NAMES[kind]} in ${root}`]
  for (const group of GROUPS) {
    const inGroup = checks.filter((check) => check.group === group)
    if (inGroup.length === 0) continue
    lines.push('', group)
    for (const { mark, text, fix } of inGroup) {
      lines.push(`  ${mark.padEnd(9)}${text}`)
      if (fix) lines.push(`  ${' '.repeat(9)}Fix: ${fix}`)
    }
  }
  lines.push('', problems === 0 ? 'No problems found.' : `${problems} ${problems === 1 ? 'problem' : 'problems'} found.`)
  if (!live) lines.push(`To check the running dev server too, add --url, for example: hovertrace doctor --url ${EXAMPLE_URLS[kind]}`)
  return lines.join('\n')
}
