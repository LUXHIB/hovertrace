import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '..')

test('the production build sends no tracing to the browser', async () => {
  const folder = resolve(root, '.next/static')
  const files = (await readdir(folder, { recursive: true })).filter((name) => name.endsWith('.js'))
  assert.ok(files.length > 0, 'Run `pnpm build` first.')
  for (const file of files) {
    assert.doesNotMatch(await readFile(resolve(folder, file), 'utf8'), /data-origin|data-untraced|hovertrace/, file)
  }
})
