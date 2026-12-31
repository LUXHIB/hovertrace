import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import type { NextConfig } from 'next'
import { withHovertrace } from '../../integrations/next.ts'
import { editConfig, editEntry, editLayout, editViteConfig } from './edit.ts'
import { planSetup } from './project.ts'

function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'hovertrace-'))
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), content)
  }
  return root
}

const nextPackage = JSON.stringify({ dependencies: { next: '^16.2.0', '@prisma/client': '^7' } })
const layout = `import type { ReactNode } from 'react'

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  )
}
`

test('wraps the config and keeps its style', () => {
  assert.equal(
    editConfig('import type { NextConfig } from "next";\n\nconst nextConfig: NextConfig = {\n  /* options */\n};\n\nexport default nextConfig;\n', 'next.config.ts'),
    'import { withHovertrace } from "hovertrace/next";\nimport type { NextConfig } from "next";\n\nconst nextConfig: NextConfig = {\n  /* options */\n};\n\nexport default withHovertrace(nextConfig);\n',
  )
})

test('wraps plugin calls, functions and CommonJS configs', () => {
  assert.match(editConfig("import a from 'a'\nexport default a({ x: 1 })\n", 'next.config.mjs')!, /^import .*'hovertrace\/next'\n[^]*withHovertrace\(a\(\{ x: 1 \}\)\)\n$/)
  assert.match(editConfig('export default async function config(phase) {\n  return {}\n}\n', 'next.config.mjs')!, /withHovertrace\(async function config\(phase\) \{\n {2}return \{\}\n\}\)\n$/)
  assert.equal(
    editConfig("/** @type {import('next').NextConfig} */\nconst config = {};\nmodule.exports = config;\n", 'next.config.js'),
    "const { withHovertrace } = require('hovertrace/next');\n/** @type {import('next').NextConfig} */\nconst config = {};\nmodule.exports = withHovertrace(config);\n",
  )
  assert.equal(editConfig('const config = {}\n', 'next.config.mjs'), null)
})

test('adds the panel at the end of body', () => {
  assert.equal(
    editLayout(layout, 'app/layout.tsx'),
    `import { Inspector } from 'hovertrace/inspector'\n${layout.replace('{children}\n', '{children}\n        <Inspector />\n')}`,
  )
  assert.match(editLayout('export default ({ children }) => <html><body>{children}</body></html>\n', 'layout.jsx')!, /<body>\{children\}<Inspector \/><\/body>/)
  assert.equal(editLayout('export default ({ children }) => children\n', 'layout.jsx'), null)
})

test('plans a full setup, and nothing the second time', () => {
  const files = { 'package.json': nextPackage, 'tsconfig.json': '{}', 'pnpm-lock.yaml': '', 'src/app/[locale]/layout.tsx': layout, 'src/proxy.ts': '' }
  const plan = planSetup(project(files))
  assert.deepEqual(plan.changes.map(({ file, created }) => [file, created]), [
    ['next.config.ts', true],
    ['src/app/api/hovertrace/[id]/route.ts', true],
    ['src/app/[locale]/layout.tsx', false],
  ])
  assert.equal(plan.packageManager, 'pnpm')
  assert.equal(plan.notes.length, 1)

  const changed = Object.fromEntries(plan.changes.map(({ file, content }) => [file, content]))
  const again = planSetup(project({ ...files, ...changed }))
  assert.deepEqual(again.changes, [])
  assert.equal(again.alreadyDone.length, 3)
})

test('sets up a JavaScript app and says what is not followed', () => {
  const plan = planSetup(project({ 'package.json': nextPackage, 'app/layout.jsx': layout.replace(/: \{ children: ReactNode \}|import type.*\n/g, '') }))
  assert.deepEqual(plan.changes.map(({ file }) => file), ['next.config.mjs', 'app/api/hovertrace/[id]/route.js', 'app/layout.jsx'])
  assert.match(plan.notes.join(), /\.ts and \.tsx/)
})

test('explains why an app is not supported', () => {
  assert.throws(() => planSetup(project({})), /No package\.json/)
  assert.throws(() => planSetup(project({ 'package.json': '{}' })), /no Next\.js app, Vite app or Node server/)
  assert.throws(() => planSetup(project({ 'package.json': '{"dependencies":{"next":"15.1.0"}}' })), /16 or later/)
  assert.throws(() => planSetup(project({ 'package.json': nextPackage, 'pages/index.tsx': '' })), /App Router/)
})

const vitePackage = JSON.stringify({ devDependencies: { vite: '^8.4.0', '@vitejs/plugin-react': '^6' } })
const viteConfig = `import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
})
`
const main = `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
`

test('puts the Vite plugin first and keeps the config style', () => {
  assert.equal(
    editViteConfig(viteConfig, 'vite.config.ts'),
    `import { hovertrace } from 'hovertrace/vite'\n${viteConfig.replace('[react()]', '[hovertrace(), react()]')}`,
  )
  assert.match(editViteConfig('export default defineConfig(({ mode }) => ({ plugins: [] }))\n', 'vite.config.ts')!, /plugins: \[hovertrace\(\)\]/)
  assert.match(editViteConfig('const config = {\n  base: "/app/",\n}\nexport default config\n', 'vite.config.js')!, /\{\n {2}plugins: \[hovertrace\(\)\],\n {2}base/)
  assert.match(editViteConfig('module.exports = { plugins: [a()] }\n', 'vite.config.cjs')!, /^const \{ hovertrace \} = require\("hovertrace\/vite"\)\n.*\[hovertrace\(\), a\(\)\]/s)
  assert.match(editViteConfig('export default defineConfig({\n  plugins: [\n    devtools(),\n    react(),\n  ],\n})\n', 'vite.config.ts')!, /plugins: \[\n {4}hovertrace\(\),\n {4}devtools\(\),\n/)
  assert.equal(editViteConfig('export default defineConfig({ plugins: getPlugins() })\n', 'vite.config.ts'), null)
  assert.equal(editViteConfig('export default defineConfig(async () => load())\n', 'vite.config.ts'), null)
})

test('adds the panel next to the rendered app', () => {
  assert.equal(
    editEntry(main, 'src/main.tsx'),
    `import { Inspector } from 'hovertrace/inspector'\n${main.replace('<App />\n', '<App />\n    <Inspector />\n')}`,
  )
  assert.match(editEntry("import App from './App'\nReactDOM.createRoot(root).render(<App />)\n", 'src/main.jsx')!, /render\(<><App \/><Inspector \/><\/>\)/)
  assert.match(editEntry('hydrateRoot(document, <StrictMode><App /></StrictMode>)\n', 'src/main.tsx')!, /<App \/><Inspector \/><\/StrictMode>/)
  assert.equal(editEntry('createRoot(root).render(app)\n', 'src/main.tsx'), null)
})

test('plans a Vite setup from index.html, and nothing the second time', () => {
  const files = {
    'package.json': vitePackage,
    'tsconfig.json': '{}',
    'vite.config.ts': viteConfig,
    'index.html': '<div id="root"></div>\n<script src="https://cdn.example/x.js"></script>\n<script type="module" src="/src/main.tsx"></script>\n',
    'src/main.tsx': main,
  }
  const plan = planSetup(project(files))
  assert.deepEqual(plan.changes.map(({ file, created }) => [file, created]), [['vite.config.ts', false], ['src/main.tsx', false]])
  assert.deepEqual(plan.manual, [])
  const changed = Object.fromEntries(plan.changes.map(({ file, content }) => [file, content]))
  assert.deepEqual(planSetup(project({ ...files, ...changed })).changes, [])
})

test('sets up a Vite framework root and creates a missing config', () => {
  const plan = planSetup(project({ 'package.json': vitePackage, 'tsconfig.json': '{}', 'app/root.tsx': layout }))
  assert.deepEqual(plan.changes.map(({ file, created }) => [file, created]), [['vite.config.ts', true], ['app/root.tsx', false]])
  assert.match(plan.changes[0]!.content, /plugins: \[hovertrace\(\)\]/)
  assert.deepEqual(planSetup(project({ 'package.json': vitePackage })).manual, ['App entry: render <Inspector /> from "hovertrace/inspector" once, next to your app.'])
  assert.throws(() => planSetup(project({ 'package.json': '{"devDependencies":{"vite":"^6.0.0"}}' })), /Vite 7 or later/)
})

test('sets up React Router and TanStack Start apps in their root route', () => {
  const routerConfig = `import { reactRouter } from "@react-router/dev/vite";\nimport { defineConfig } from "vite";\n\nexport default defineConfig({\n  plugins: [reactRouter()],\n});\n`
  const router = planSetup(project({
    'package.json': JSON.stringify({ dependencies: { 'react-router': '^7', 'drizzle-orm': '^0.45' }, devDependencies: { vite: '^8', '@react-router/dev': '^7' } }),
    'tsconfig.json': '{}',
    'vite.config.ts': routerConfig,
    'app/root.tsx': layout.replace('RootLayout', 'Layout'),
  }))
  assert.deepEqual(router.changes.map(({ file }) => file), ['vite.config.ts', 'app/root.tsx'])
  assert.match(router.changes[0]!.content, /plugins: \[hovertrace\(\), reactRouter\(\)\]/)
  assert.match(router.changes[1]!.content, /<Inspector \/>\n {6}<\/body>/)
  assert.deepEqual(router.notes, ['Loader data read with useLoaderData() or the loaderData prop shows the database columns behind it.'])

  const start = planSetup(project({
    'package.json': JSON.stringify({ dependencies: { '@tanstack/react-start': '^1' }, devDependencies: { vite: '^8' } }),
    'tsconfig.json': '{}',
    'vite.config.ts': 'import { tanstackStart } from "@tanstack/react-start/plugin/vite"\nconst config = defineConfig({ plugins: [tanstackStart()] })\nexport default config\n',
    'src/routes/__root.tsx': layout.replace('export default function RootLayout', 'function RootDocument'),
  }))
  assert.deepEqual(start.changes.map(({ file }) => file), ['vite.config.ts', 'src/routes/__root.tsx'])
  assert.match(start.notes.join('\n'), /Prisma, Drizzle, Kysely, pg and Mongoose were not found/)
})

test('adds the register flag to a server dev script, once', () => {
  const pkg = (dev: string) => `{\n  "scripts": {\n    "dev": ${JSON.stringify(dev)},\n    "start": "node dist/index.js"\n  },\n  "dependencies": { "express": "^5", "drizzle-orm": "^0.45" }\n}\n`
  const changed = (dev: string) => JSON.parse(planSetup(project({ 'package.json': pkg(dev), 'tsconfig.json': '{}' })).changes[0]!.content).scripts
  assert.deepEqual(changed('tsx watch src/index.ts'), { dev: 'tsx watch --import hovertrace/register src/index.ts', start: 'node dist/index.js' })
  assert.equal(changed('node --watch src/main.ts').dev, 'node --import hovertrace/register --watch src/main.ts')
  assert.equal(changed('dotenv -- tsx src/index.ts').dev, 'dotenv -- tsx --import hovertrace/register src/index.ts')
  const plan = planSetup(project({ 'package.json': pkg('tsx watch src/index.ts'), 'tsconfig.json': '{}' }))
  assert.match(plan.changes[0]!.content, /^\{\n {2}"scripts": \{\n {4}"dev": "tsx watch --import/)
  assert.deepEqual(planSetup(project({ 'package.json': plan.changes[0]!.content, 'tsconfig.json': '{}' })).alreadyDone, ['package.json'])
  assert.match(planSetup(project({ 'package.json': pkg('nodemon src/index.ts') })).manual[0]!, /--import hovertrace\/register/)
})

test('adds the register flag to the API in a folder shared with Vite', () => {
  const pkg = (scripts: Record<string, string>, dependencies: Record<string, string> = { express: '^5' }) =>
    JSON.stringify({ scripts, dependencies, devDependencies: { vite: '^8.0.0' } }, null, 2)
  const files = (scripts: Record<string, string>) => ({ 'package.json': pkg(scripts), 'tsconfig.json': '{}', 'vite.config.ts': viteConfig, 'app/root.tsx': layout })
  const plan = (scripts: Record<string, string>) => planSetup(project(files(scripts)))
  const scripts = (scripts: Record<string, string>) => {
    const change = plan(scripts).changes.find(({ file }) => file === 'package.json')
    return change && (JSON.parse(change.content) as { scripts: Record<string, string> }).scripts
  }

  const quoted = { dev: 'concurrently "vite" "tsx watch server/index.ts"', build: 'vite build', start: 'node dist/server.js' }
  const full = plan(quoted)
  assert.deepEqual(full.changes.map(({ file }) => file), ['vite.config.ts', 'app/root.tsx', 'package.json'])
  assert.deepEqual(full.manual, [])
  assert.match(full.changes[2]!.content, /"dev": "concurrently \\"vite\\" \\"tsx watch --import hovertrace\/register server\/index\.ts\\"",\n/)
  assert.deepEqual(scripts(quoted), { ...quoted, dev: 'concurrently "vite" "tsx watch --import hovertrace/register server/index.ts"' })
  assert.ok(!full.notes.join().includes('init in its folder'))

  assert.equal(scripts({ dev: 'vite & tsx watch api/index.ts' })!.dev, 'vite & tsx watch --import hovertrace/register api/index.ts')
  assert.deepEqual(scripts({ dev: 'concurrently "pnpm:dev:*"', 'dev:web': 'vite', 'dev:api': 'tsx watch server/index.ts', 'test:api': 'node --test' }), {
    dev: 'concurrently "pnpm:dev:*"',
    'dev:web': 'vite',
    'dev:api': 'tsx watch --import hovertrace/register server/index.ts',
    'test:api': 'node --test',
  })
  assert.equal(scripts({ dev: 'run-p web backend', web: 'vite', backend: "node --watch server.ts" })!.backend, 'node --import hovertrace/register --watch server.ts')
  assert.equal(scripts({ dev: 'vite', api: 'node --watch server.ts' })!.api, 'node --import hovertrace/register --watch server.ts')

  const registered = plan({ dev: 'vite', 'dev:api': 'tsx watch --import hovertrace/register server.ts' })
  assert.ok(registered.alreadyDone.includes('package.json'))
  assert.ok(!registered.changes.some(({ file }) => file === 'package.json'))

  const production = plan({ dev: 'vite', start: 'node server.js', 'serve:api': 'NODE_ENV=production tsx server.ts' })
  assert.ok(!production.changes.some(({ file }) => file === 'package.json'))
  assert.match(production.manual.join(), /^API dev script: add --import hovertrace\/register/)

  const twice = plan({ dev: 'vite', api: 'tsx server.ts', 'dev:api': 'tsx server.ts' })
  assert.equal(twice.manual.length, 2)

  const pure = planSetup(project({ ...files({ dev: 'vite & node tools/watch.js' }), 'package.json': JSON.stringify({ scripts: { dev: 'vite & node tools/watch.js' }, devDependencies: { vite: '^8.0.0' } }) }))
  assert.deepEqual(pure.changes.map(({ file }) => file), ['vite.config.ts', 'app/root.tsx'])
  assert.match(pure.notes.join(), /init in its folder too/)
})

test('prefers Next.js when an app also has Vite', () => {
  const plan = planSetup(project({ 'package.json': JSON.stringify({ dependencies: { next: '16.0.0' }, devDependencies: { vite: '8.0.0' } }), 'app/layout.tsx': layout }))
  assert.ok(plan.changes.some(({ file }) => file.startsWith('next.config')))
})

test('accepts a config object or function', async () => {
  assert.ok(withHovertrace({ reactStrictMode: true }).turbopack?.rules?.['*.tsx'])
  const result = await withHovertrace(async () => ({ reactStrictMode: true }))()
  assert.ok(result.reactStrictMode && result.turbopack?.rules?.['*.ts'])
})

test('adds a webpack rule in development and keeps the app webpack function', () => {
  const context = (dev: boolean) => ({ dev }) as Parameters<NonNullable<NextConfig['webpack']>>[1]
  const seen: boolean[] = []
  const { webpack } = withHovertrace({
    webpack: (config: { module: { rules: unknown[] } }, { dev }) => {
      seen.push(dev)
      config.module.rules.push('app rule')
      return config
    },
  })
  const development = webpack!({ module: { rules: [] } }, context(true))
  assert.equal(development.module.rules[0], 'app rule')
  const rule = development.module.rules[1]
  assert.equal(rule.enforce, 'pre')
  assert.match(rule.use[0].loader, /loader\.(js|ts)$/)
  assert.ok(rule.test.test('/app/page.tsx') && !rule.test.test('/app/page.js'))
  assert.ok(rule.exclude.test('/app/node_modules/pkg/index.ts'))
  assert.deepEqual(webpack!({ module: { rules: [] } }, context(false)).module.rules, ['app rule'])
  assert.deepEqual(seen, [true, false])
})
