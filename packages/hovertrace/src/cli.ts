#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { planSetup, SetupError, type Plan } from './init/project.ts'

const USAGE = `Usage: hovertrace init [--dry-run]

Sets up Hovertrace in the Next.js app, Vite app or Node server in this folder.

  --dry-run  show what would change without changing anything`

function install({ packageManager }: Plan, root: string) {
  const args = [packageManager === 'npm' ? 'install' : 'add', 'hovertrace']
  console.log(`Installing: ${packageManager} ${args.join(' ')}`)
  const { status } = spawnSync(packageManager, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
  if (status !== 0) throw new SetupError('The install failed, so no files were changed.')
}

function list(title: string, lines: string[]) {
  if (lines.length > 0) console.log(`\n${title}\n${lines.map((line) => `  ${line}`).join('\n')}`)
}

function init(root: string, dryRun: boolean) {
  const plan = planSetup(root)
  if (!dryRun) {
    if (!plan.installed) install(plan, root)
    for (const { file, content } of plan.changes) {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      writeFileSync(join(root, file), content)
    }
  } else if (!plan.installed) {
    console.log(`Would install hovertrace with ${plan.packageManager}`)
  }

  list(dryRun ? 'Would create' : 'Created', plan.changes.filter(({ created }) => created).map(({ file }) => file))
  list(dryRun ? 'Would change' : 'Changed', plan.changes.filter(({ created }) => !created).map(({ file }) => file))
  list('Already set up', plan.alreadyDone)
  list('You need to do this by hand', plan.manual)
  list('Check', plan.notes)
  if (!dryRun && plan.manual.length === 0) {
    console.log('\nDone. Restart your dev server, open your app and hover over a value.')
    console.log('Keep the dev server private: traced database values can be read through it.')
  }
}

const [command, ...flags] = process.argv.slice(2)
if (command !== 'init' || flags.some((flag) => flag !== '--dry-run')) {
  console.log(USAGE)
  process.exitCode = command === undefined || command === '--help' || flags.includes('--help') ? 0 : 1
} else {
  try {
    init(process.cwd(), flags.includes('--dry-run'))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
