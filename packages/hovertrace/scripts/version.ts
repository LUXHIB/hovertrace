import { readFileSync, writeFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
const file = new URL('../src/version.ts', import.meta.url)
const content = `export const VERSION = '${version}'\n`
if (readFileSync(file, 'utf8') !== content) writeFileSync(file, content)
