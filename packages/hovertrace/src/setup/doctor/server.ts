import { apiScripts, PRODUCTION, PRODUCTION_SCRIPT, REGISTER, type Package } from '../detect.ts'
import type { Checks } from './checks.ts'

const EXAMPLE = `for example: tsx watch ${REGISTER} src/index.ts`

export function checkServer({ scripts }: Package, checks: Checks) {
  checks.group = 'Setup'
  const dev = scripts.dev
  if (!dev) checks.problem('package.json has no dev script.', `Add one that starts your server with ${REGISTER}, ${EXAMPLE}`)
  else if (dev.includes(REGISTER)) checks.ok(`The dev script starts the server with ${REGISTER}.`)
  else checks.problem('The dev script does not load Hovertrace.', `Add ${REGISTER} to it, ${EXAMPLE}. hovertrace init can do this.`)

  if (dev && PRODUCTION.test(dev)) {
    checks.problem('The dev script sets NODE_ENV=production, which turns Hovertrace off.', 'Remove NODE_ENV=production from the dev script.')
  }
  checkProduction(scripts, checks)
  checks.note('Pages see these values when they call this server directly or through the Vite proxy. Keep this server private.')
}

export function checkApi(scripts: Record<string, string>, checks: Checks): string[] {
  const names = apiScripts(scripts)
  if (names.length === 0) {
    checks.note(`No dev script starts the API server in this folder with tsx or node. Start it with ${REGISTER} to see its database values.`)
  }
  for (const name of names) {
    if (scripts[name]!.includes(REGISTER)) checks.ok(`The "${name}" script starts the API server with ${REGISTER}.`)
    else checks.problem(`The "${name}" script starts the API server without Hovertrace.`, `Add ${REGISTER} after tsx or node in it, ${EXAMPLE}. hovertrace init can do this.`)
  }
  checkProduction(scripts, checks)
  return names
}

function checkProduction(scripts: Record<string, string>, checks: Checks) {
  const production = Object.keys(scripts).filter((name) => name !== 'dev' && (PRODUCTION_SCRIPT.test(name) || PRODUCTION.test(scripts[name]!)))
  for (const name of production) {
    if (scripts[name]!.includes(REGISTER)) {
      checks.problem(`The "${name}" script loads Hovertrace. It must never run in production.`, `Remove ${REGISTER} from the "${name}" script.`)
    } else checks.ok(`The "${name}" script does not load Hovertrace.`)
  }
}
