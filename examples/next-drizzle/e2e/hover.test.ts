import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { connect } from 'node:net'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium, type Browser, type Page } from 'playwright-core'

const root = resolve(import.meta.dirname, '..')
const PORT = 5112
let server: ChildProcess | undefined
let browser: Browser
let page: Page
const errors: string[] = []

const isOpen = (port: number) =>
  new Promise<boolean>((done) => {
    const socket = connect(port, '127.0.0.1')
    socket.once('connect', () => (socket.destroy(), done(true)))
    socket.once('error', () => done(false))
  })

before(async () => {
  if (!(await isOpen(PORT))) {
    const args = ['dev', '--hostname', '127.0.0.1', '--port', String(PORT)]
    server = spawn(resolve(root, 'node_modules/.bin/next'), args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
    for (let attempt = 0; attempt < 240 && !(await isOpen(PORT)); attempt++) {
      if (server.exitCode !== null) throw new Error('next dev exited')
      await new Promise((done) => setTimeout(done, 250))
    }
  }
  browser = await chromium.launch({ channel: 'chrome' })
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${PORT}/`, { timeout: 120_000 })
  await page.locator('.hovertrace').waitFor({ state: 'attached' })
  await page.waitForFunction(() => !document.body.innerText.includes('Loading'))
})

after(async () => {
  await browser?.close()
  server?.kill()
})

const section = (title: string) =>
  page.locator('.hovertrace section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })

async function hover(selector: string) {
  await page.mouse.move(2, 2)
  await page.locator('.hovertrace').waitFor({ state: 'hidden' })
  await page.locator(selector).hover()
  await page.locator('.hovertrace').waitFor({ timeout: 5_000 })
}

const SERVER_COMPONENT: Record<string, string[]> = {
  '#order-count': ['count(orders)'],
  '#revenue': ['order_items.quantity', 'order_items.unit_price_cents'],
  '#order-1 .customer': ['customers.name'],
  '#order-1 .status': ['orders.status'],
  '#order-1 .placed': ['orders.placed_at'],
  '#order-1 .total': ['order_items.quantity', 'order_items.unit_price_cents'],
}

const API_ROUTE: Record<string, string[]> = {
  '#product-1 .name': ['order_items.product'],
  '#product-1 .units': ['sum(order_items.quantity)'],
}

async function expectColumns(selector: string, columns: string[]) {
  await hover(selector)
  await section('Database').waitFor()
  const text = await section('Database').innerText()
  for (const column of columns) assert.ok(text.includes(column), `${column} in ${text}`)
}

test('values in the server component show their database columns', async (context) => {
  for (const [selector, columns] of Object.entries(SERVER_COMPONENT)) {
    await context.test(selector, () => expectColumns(selector, columns))
  }
})

test('the order total shows the line that added it up', async () => {
  await hover('#order-1 .total')
  assert.match(await section('Code').innerText(), /lib\/orders\.ts:\d+\s+for \(const item of order\.items\) totalCents \+=/)
})

test('values fetched from the API route show the request and columns', async (context) => {
  for (const [selector, columns] of Object.entries(API_ROUTE)) {
    await context.test(selector, async () => {
      await expectColumns(selector, columns)
      assert.match(await section('Arrived through').innerText(), /\/api\/top-products/)
    })
  }
  assert.deepEqual(errors, [])
})
