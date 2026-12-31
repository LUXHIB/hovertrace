import { join } from 'node:path'
import { findApp, findLayouts, findMiddleware, firstExisting, installedVersion, major, NEXT_CONFIGS, type Package } from '../detect.ts'
import { findInspector, read, rendersInspector, type Checks } from './checks.ts'

const INSPECTOR_FIX = 'Put <Inspector /> from "hovertrace/inspector" at the end of <body>, or run hovertrace init.'

function checkConfig(root: string, checks: Checks) {
  const config = firstExisting(root, NEXT_CONFIGS)
  if (!config) {
    checks.problem('No next.config file found.', 'Run hovertrace init, or create next.config.ts with: export default withHovertrace({})')
    return
  }
  const source = read(root, config)
  if (source.includes('hovertrace/next') && /\bwithHovertrace\s*\(/.test(source)) checks.ok(`${config} is wrapped with withHovertrace.`)
  else checks.problem(`${config} is not wrapped with withHovertrace.`, 'Wrap the exported config with withHovertrace(...) from "hovertrace/next", or run hovertrace init.')
}

function checkRoute(root: string, app: string, checks: Checks) {
  const folder = join(app, 'api/hovertrace/[id]')
  const route = firstExisting(root, ['ts', 'tsx', 'js', 'jsx', 'mjs'].map((extension) => join(folder, `route.${extension}`)))
  const fix = `Create ${join(folder, 'route.ts')} with: export { GET } from "hovertrace/route"`
  if (!route) checks.problem(`${join(folder, 'route.ts')} is missing, so the panel cannot load sources.`, fix)
  else if (!read(root, route).includes('hovertrace/route')) checks.problem(`${route} does not export GET from "hovertrace/route".`, fix)
  else checks.ok(`${route} exists.`)
}

function checkInspector(root: string, app: string, checks: Checks) {
  const layouts = findLayouts(root, app)
  if (layouts.length === 0) {
    checks.problem('No root layout with <body> found.', INSPECTOR_FIX)
    return
  }
  const missing = layouts.filter((layout) => !rendersInspector(read(root, layout)))
  const present = layouts.filter((layout) => !missing.includes(layout))
  if (present.length > 0) checks.ok(`<Inspector /> is in ${present.join(', ')}.`)
  if (missing.length === 0) return
  const elsewhere = findInspector(root, [app, 'components', 'src'])
  for (const layout of missing) {
    if (elsewhere) checks.note(`${layout} has no <Inspector />, but ${elsewhere} renders it. Make sure it is on every page.`)
    else checks.problem(`${layout} has no <Inspector />.`, INSPECTOR_FIX)
  }
}

export function checkNext(root: string, { packages, scripts }: Package, checks: Checks) {
  const version = installedVersion(root, 'next') ?? packages.next!
  if (major(version) >= 16) checks.ok(`Next.js ${version}.`)
  else checks.problem(`Next.js ${version} is too old. Hovertrace needs Next.js 16 or later.`, 'Upgrade Next.js to 16 or later.')

  checks.group = 'Setup'
  checkConfig(root, checks)
  const app = findApp(root)
  if (!app) checks.problem('No app folder found. Hovertrace supports the App Router only.', 'Move your pages to the app folder (App Router).')
  else {
    checkRoute(root, app, checks)
    checkInspector(root, app, checks)
  }

  const dev = scripts.dev
  if (dev?.includes('--webpack')) checks.problem('Your dev script uses --webpack. Hovertrace works with Turbopack only.', 'Remove --webpack from the dev script.')
  else if (dev && /\bnext\s+dev\b/.test(dev)) checks.ok('The dev script uses Turbopack.')
  else checks.note('No "next dev" dev script found. Start the app with next dev, which uses Turbopack.')

  const middleware = app && findMiddleware(root, app)
  if (middleware) checks.note(`If ${middleware} requires sign-in, let /api/hovertrace/* through during development. Use --url to check.`)
}
