import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '..')
const url = 'http://127.0.0.1:4479'

test('a production build contains no tracing', async () => {
  const files = await readdir(resolve(root, '.next/static'), { recursive: true })
  for (const file of files.filter((name) => name.endsWith('.js'))) {
    assert.doesNotMatch(await readFile(resolve(root, '.next/static', file), 'utf8'), /data-origin|data-untraced|x-hovertrace/, file)
  }

  const server = spawn(resolve(root, 'node_modules/.bin/next'), ['start', '--hostname', '127.0.0.1', '--port', '4479'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    await new Promise<void>((ready, fail) => {
      server.stdout.on('data', (chunk) => String(chunk).includes('Ready') && ready())
      server.once('exit', () => fail(new Error('The production server stopped before it was ready')))
    })
    const page = await fetch(`${url}/orders/1042`)
    assert.equal(page.status, 200)
    assert.doesNotMatch(await page.text(), /data-origin/)
    assert.equal((await fetch(`${url}/api/summary`)).headers.get('x-hovertrace'), null)
    assert.equal((await fetch(`${url}/api/hovertrace/any`)).status, 404)
  } finally {
    server.kill()
  }
})
