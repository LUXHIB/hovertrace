import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { findPackageManager, hasDatabase, installedVersion, type Kind, type Package } from '../detect.ts'
import { VERSION } from '../../version.ts'
import type { Checks } from './checks.ts'

function addCommand(root: string) {
  const manager = findPackageManager(root)
  return `${manager} ${manager === 'npm' ? 'install' : 'add'} hovertrace`
}

export function checkInstall(root: string, { packages }: Package, checks: Checks): string | undefined {
  const installed = installedVersion(root, 'hovertrace')
  const listed = 'hovertrace' in packages
  if (listed && installed) checks.ok(`hovertrace ${installed} is installed.`)
  else if (listed) checks.problem('hovertrace is in package.json but not installed.', `Run ${findPackageManager(root)} install.`)
  else if (installed) checks.note(`hovertrace ${installed} is found, but it is not in this package.json. Add it with ${addCommand(root)}.`)
  else checks.problem('hovertrace is not installed.', `Run hovertrace init, or ${addCommand(root)}.`)
  if (installed && installed !== VERSION) {
    checks.note(`This command is hovertrace ${VERSION}, but the app has ${installed}. Run the app's copy for exact results.`)
  }
  return installed
}

const parseVersion = (version: string) => version.replace(/^v/, '').split('.').map(Number) as [number, number, number]

export function checkNode(kind: Kind, { module }: Package, nodeVersion: string, checks: Checks) {
  const [majorPart, minorPart] = parseVersion(nodeVersion)
  const label = `Node ${nodeVersion.replace(/^v/, '')}`
  if (majorPart < 22) checks.problem(`${label} is too old. Hovertrace needs Node 22 or later.`, 'Install Node 22.12 or later.')
  else if (kind === 'server' && majorPart === 22 && minorPart < 12) {
    if (module) checks.note(`${label} can trace ES modules but not CommonJS files. Node 22.12 or later traces both.`)
    else checks.problem(`${label} cannot trace CommonJS files.`, 'Install Node 22.12 or later.')
  } else checks.ok(`${label}.`)
}

export function checkDatabase(root: string, { packages }: Package, kind: Kind, checks: Checks) {
  checks.group = 'Data sources'
  const found = [packages['@prisma/client'] && 'Prisma', packages['drizzle-orm'] && 'Drizzle'].filter(Boolean)
  if (hasDatabase(packages)) checks.ok(`${found.join(' and ')} found. Database values show their table, column and row.`)
  else if (kind === 'vite') checks.note('Prisma and Drizzle were not found here. Database values can still come from an API server traced with --import hovertrace/register.')
  else checks.note('Prisma and Drizzle were not found. Only their values show a database source so far.')
  if (!existsSync(join(root, 'tsconfig.json'))) checks.note('This project has no tsconfig.json. Only values in .ts and .tsx files are followed so far.')
}
