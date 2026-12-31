import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '..')
const PORT = Number(process.env.PORT ?? 4497)

async function scripts(folder: string): Promise<string[]> {
  const files = await readdir(resolve(root, folder), { recursive: true })
  return files.filter((name) => name.endsWith('.js')).map((name) => resolve(root, folder, name))
}

test('a production build contains no tracing', async () => {
  execFileSync(resolve(root, 'node_modules/.bin/react-router'), ['build'], { cwd: root, stdio: 'ignore' })
  const client = await scripts('build/client')
  assert.ok(client.length > 0)
  for (const file of client) assert.doesNotMatch(await readFile(file, 'utf8'), /data-origin|data-untraced|hovertrace/, file)
  for (const file of await scripts('build/server')) assert.doesNotMatch(await readFile(file, 'utf8'), /["']let totalCents = order\.shippingCents["']/, file)

  const server = spawn(resolve(root, 'node_modules/.bin/react-router-serve'), ['./build/server/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    await new Promise<void>((ready, fail) => {
      server.stdout.on('data', (chunk) => String(chunk).includes(String(PORT)) && ready())
      server.once('exit', () => fail(new Error('The production server stopped before it was ready')))
    })
    const page = await fetch(`http://127.0.0.1:${PORT}/orders/1042`)
    assert.equal(page.status, 200)
    const html = await page.text()
    assert.match(html, /Maya Chen/)
    assert.doesNotMatch(html, /data-origin/)
    assert.equal((await fetch(`http://127.0.0.1:${PORT}/api/hovertrace/any`)).status, 404)
  } finally {
    server.kill()
  }
})
