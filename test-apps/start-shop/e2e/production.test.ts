import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '..')

async function scripts(folder: string): Promise<string[]> {
  const files = await readdir(resolve(root, folder), { recursive: true })
  return files.filter((name) => name.endsWith('.js')).map((name) => resolve(root, folder, name))
}

test('a production build contains no tracing', async () => {
  execFileSync(resolve(root, 'node_modules/.bin/vite'), ['build'], { cwd: root, stdio: 'ignore' })
  const client = await scripts('dist/client')
  assert.ok(client.length > 0)
  for (const file of client) assert.doesNotMatch(await readFile(file, 'utf8'), /data-origin|data-untraced|hovertrace/, file)
  for (const file of await scripts('dist/server')) assert.doesNotMatch(await readFile(file, 'utf8'), /["']let totalCents = order\.shippingCents["']/, file)

  const { default: server } = (await import(pathToFileURL(resolve(root, 'dist/server/server.js')).href)) as {
    default: { fetch: (request: Request) => Promise<Response> }
  }
  const page = await server.fetch(new Request('http://127.0.0.1/orders/1042'))
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /Maya Chen/)
  assert.doesNotMatch(html, /data-origin/)
  assert.equal((await server.fetch(new Request('http://127.0.0.1/api/hovertrace/any'))).status, 404)
})
