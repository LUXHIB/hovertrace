import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { withHovertrace } from '../next.ts'
import { editConfig, editLayout } from './edit.ts'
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
  assert.throws(() => planSetup(project({ 'package.json': '{}' })), /no Next\.js app/)
  assert.throws(() => planSetup(project({ 'package.json': '{"dependencies":{"next":"15.1.0"}}' })), /16 or later/)
  assert.throws(() => planSetup(project({ 'package.json': nextPackage, 'pages/index.tsx': '' })), /App Router/)
})

test('accepts a config object or function', async () => {
  assert.ok(withHovertrace({ reactStrictMode: true }).turbopack?.rules?.['*.tsx'])
  const result = await withHovertrace(async () => ({ reactStrictMode: true }))()
  assert.ok(result.reactStrictMode && result.turbopack?.rules?.['*.ts'])
})
