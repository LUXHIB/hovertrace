import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { editConfig, editEntry, editLayout, editViteConfig } from './edit.ts'

export interface Change {
  file: string
  content: string
  created: boolean
}

export interface Plan {
  installed: boolean
  packageManager: 'pnpm' | 'npm' | 'yarn' | 'bun'
  changes: Change[]
  alreadyDone: string[]
  manual: string[]
  notes: string[]
}

export class SetupError extends Error {}

const LOCKFILES = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
] as const

function findPackageManager(folder: string): Plan['packageManager'] {
  const found = LOCKFILES.find(([file]) => existsSync(join(folder, file)))
  if (found) return found[1]
  const parent = dirname(folder)
  return parent === folder ? 'npm' : findPackageManager(parent)
}

const firstExisting = (root: string, files: string[]) => files.find((file) => existsSync(join(root, file)))

function findLayouts(root: string, app: string): string[] {
  return readdirSync(join(root, app), { recursive: true, encoding: 'utf8' })
    .filter((file) => /(^|[\\/])layout\.[jt]sx?$/.test(file))
    .map((file) => join(app, file))
    .filter((file) => readFileSync(join(root, file), 'utf8').includes('<body'))
    .sort()
}

function readPackage(root: string) {
  const file = join(root, 'package.json')
  if (!existsSync(file)) throw new SetupError('No package.json here. Run this inside your app folder.')
  const { dependencies = {}, devDependencies = {}, scripts = {} } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, string>>
  return { packages: { ...devDependencies, ...dependencies }, scripts }
}

const major = (range: string) => Number(/^\D*(\d+)/.exec(range)?.[1] ?? Infinity)

function startPlan(root: string, packages: Record<string, string>) {
  const plan: Plan = {
    installed: 'hovertrace' in packages,
    packageManager: findPackageManager(root),
    changes: [],
    alreadyDone: [],
    manual: [],
    notes: [],
  }

  function edit(file: string, module: string, change: (source: string, file: string) => string | null, manual: string) {
    const source = readFileSync(join(root, file), 'utf8')
    if (source.includes(module)) {
      plan.alreadyDone.push(file)
      return
    }
    const content = change(source, file)
    if (content === null) plan.manual.push(`${file}: ${manual}`)
    else plan.changes.push({ file, content, created: false })
  }

  return { plan, edit, typescript: existsSync(join(root, 'tsconfig.json')) }
}

export function planSetup(root: string): Plan {
  const { packages, scripts } = readPackage(root)
  if (packages.next) return planNext(root, packages)
  if (packages.vite) return planVite(root, packages)
  if (SERVERS.some((name) => packages[name]) || (scripts.dev && RUNNER.test(scripts.dev))) return planServer(root, packages, scripts)
  throw new SetupError('This folder has no Next.js app, Vite app or Node server. If you use a monorepo, run this inside the app folder.')
}

function planNext(root: string, packages: Record<string, string>): Plan {
  const next = packages.next!
  if (major(next) < 16) throw new SetupError(`Hovertrace needs Next.js 16 or later. This app uses ${next}.`)
  const app = firstExisting(root, ['app', 'src/app'])
  if (!app) throw new SetupError('No app folder found. Hovertrace supports the App Router only.')
  const { plan, edit, typescript } = startPlan(root, packages)

  const config = firstExisting(root, ['next.config.ts', 'next.config.mts', 'next.config.mjs', 'next.config.js'])
  if (config) {
    edit(config, 'hovertrace/next', editConfig, 'wrap your config with withHovertrace(...) from "hovertrace/next".')
  } else {
    const content = 'import { withHovertrace } from "hovertrace/next";\n\nexport default withHovertrace({});\n'
    plan.changes.push({ file: typescript ? 'next.config.ts' : 'next.config.mjs', content, created: true })
  }

  const route = join(app, 'api/hovertrace/[id]', typescript ? 'route.ts' : 'route.js')
  if (existsSync(join(root, route))) plan.alreadyDone.push(route)
  else plan.changes.push({ file: route, content: 'export { GET } from "hovertrace/route";\n', created: true })

  const layouts = findLayouts(root, app)
  const manual = 'put <Inspector /> from "hovertrace/inspector" at the end of <body>.'
  if (layouts.length === 0) plan.manual.push(`Root layout: ${manual}`)
  for (const layout of layouts) edit(layout, 'hovertrace/inspector', editLayout, manual)

  const source = app.startsWith('src') ? 'src/' : ''
  const middleware = firstExisting(root, [`${source}proxy.ts`, `${source}proxy.js`, `${source}middleware.ts`, `${source}middleware.js`])
  if (middleware) plan.notes.push(`If ${middleware} requires sign-in, let /api/hovertrace/* through during development.`)
  if (!typescript) plan.notes.push('This app has no tsconfig.json. Only values in .ts and .tsx files are followed so far.')
  if (!packages['@prisma/client'] && !packages['drizzle-orm']) plan.notes.push('Prisma and Drizzle were not found. Without one of them, only WebSocket and server-sent event messages show a source so far.')
  return plan
}

const VITE_CONFIGS = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs'].map((extension) => `vite.config.${extension}`)
const VITE_ROOTS = ['app/root.tsx', 'app/root.jsx', 'src/routes/__root.tsx', 'app/routes/__root.tsx']

function findViteEntry(root: string): string | undefined {
  const html = join(root, 'index.html')
  if (!existsSync(html)) return undefined
  for (const [tag] of readFileSync(html, 'utf8').matchAll(/<script\b[^>]*>/g)) {
    const src = /\bsrc=["']([^"']+)["']/.exec(tag)?.[1]
    if (/\btype=["']module["']/.test(tag) && src && !/^[a-z]+:|^\/\//i.test(src)) {
      const file = src.replace(/^\//, '')
      if (existsSync(join(root, file))) return file
    }
  }
  return undefined
}

function planVite(root: string, packages: Record<string, string>): Plan {
  const vite = packages.vite!
  if (major(vite) < 7) throw new SetupError(`Hovertrace needs Vite 7 or later. This app uses ${vite}.`)
  const { plan, edit, typescript } = startPlan(root, packages)

  const config = firstExisting(root, VITE_CONFIGS)
  if (config) {
    edit(config, 'hovertrace/vite', editViteConfig, 'add hovertrace() from "hovertrace/vite" to the start of plugins.')
  } else {
    const content = 'import { hovertrace } from "hovertrace/vite";\nimport { defineConfig } from "vite";\n\nexport default defineConfig({\n  plugins: [hovertrace()],\n});\n'
    plan.changes.push({ file: typescript ? 'vite.config.ts' : 'vite.config.mjs', content, created: true })
  }

  const manual = 'render <Inspector /> from "hovertrace/inspector" once, next to your app.'
  const entry = findViteEntry(root)
  const layout = entry ? undefined : firstExisting(root, VITE_ROOTS)
  if (entry) edit(entry, 'hovertrace/inspector', editEntry, manual)
  else if (layout && readFileSync(join(root, layout), 'utf8').includes('<body')) edit(layout, 'hovertrace/inspector', editLayout, manual)
  else plan.manual.push(`App entry: ${manual}`)

  if (!typescript) plan.notes.push('This app has no tsconfig.json. Only values in .ts and .tsx files are followed so far.')
  const databases = packages['@prisma/client'] || packages['drizzle-orm']
  if (packages['@react-router/dev'] || packages['@tanstack/react-start']) {
    plan.notes.push('Loader data read with useLoaderData() or the loaderData prop shows the database columns behind it.')
    if (!databases) plan.notes.push('Prisma and Drizzle were not found. Without one of them, loader values show no database source.')
  } else {
    plan.notes.push('Live messages, React state and Zustand are followed. For database values from your own API server, run npx hovertrace init in its folder too.')
  }
  return plan
}

const SERVERS = ['express', 'hono', '@hono/node-server', 'fastify', 'koa', 'h3', '@nestjs/core']
const RUNNER = /(?<=^|[\s;&|(])(?:tsx(?:\s+watch)?|node)(?=\s)/
const REGISTER = '--import hovertrace/register'

function planServer(root: string, packages: Record<string, string>, scripts: Record<string, string>): Plan {
  const { plan, typescript } = startPlan(root, packages)
  const dev = scripts.dev
  const manual = `add ${REGISTER} to the command that starts your server in development, for example: tsx watch ${REGISTER} src/index.ts`
  if (dev?.includes(REGISTER)) {
    plan.alreadyDone.push('package.json')
  } else if (dev && RUNNER.test(dev) && !/\bNODE_ENV=production\b/.test(dev)) {
    const source = readFileSync(join(root, 'package.json'), 'utf8')
    const updated = dev.replace(RUNNER, (runner) => `${runner} ${REGISTER}`)
    const quoted = JSON.stringify(dev)
    if (source.split(quoted).length === 2) plan.changes.push({ file: 'package.json', content: source.replace(quoted, JSON.stringify(updated)), created: false })
    else plan.manual.push(`package.json: ${manual}`)
  } else {
    plan.manual.push(`Dev script: ${manual}`)
  }
  if (!typescript) plan.notes.push('This server has no tsconfig.json. Only values in .ts files are followed so far.')
  if (!packages['@prisma/client'] && !packages['drizzle-orm']) plan.notes.push('Prisma and Drizzle were not found. Only their values show a database source so far.')
  plan.notes.push('Pages on localhost see these values when they call this server directly or through the Vite proxy. Keep the production start command unchanged.')
  return plan
}
