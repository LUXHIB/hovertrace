import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { connect } from 'node:net'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium, type Browser, type Page } from 'playwright-core'

const root = resolve(import.meta.dirname, '..')
const WEB = 5110
const API = 5111
const servers: ChildProcess[] = []
let browser: Browser
let page: Page
const errors: string[] = []

const isOpen = (port: number) =>
  new Promise<boolean>((done) => {
    const socket = connect(port, '127.0.0.1')
    socket.once('connect', () => (socket.destroy(), done(true)))
    socket.once('error', () => done(false))
  })

async function start(port: number, command: string, args: string[]) {
  if (await isOpen(port)) return
  const server = spawn(resolve(root, 'node_modules/.bin', command), args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
  servers.push(server)
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await isOpen(port)) return
    if (server.exitCode !== null) break
    await new Promise((done) => setTimeout(done, 250))
  }
  throw new Error(`${command} did not start on port ${port}`)
}

before(async () => {
  await Promise.all([start(WEB, 'vite', []), start(API, 'tsx', ['--import', 'hovertrace/register', 'server/index.ts'])])
  browser = await chromium.launch({ channel: 'chrome' })
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${WEB}/`, { timeout: 60_000 })
  await page.locator('.hovertrace').waitFor({ state: 'attached' })
  await page.waitForFunction(() => !document.body.innerText.includes('…'))
})

after(async () => {
  for (const server of servers) server.kill()
  await browser?.close()
})

const section = (title: string) =>
  page.locator('.hovertrace section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })

async function hover(selector: string) {
  await page.mouse.move(2, 2)
  await page.locator('.hovertrace').waitFor({ state: 'hidden' })
  await page.locator(selector).hover()
  await page.locator('.hovertrace').waitFor({ timeout: 5_000 })
}

const DATABASE: Record<string, { columns: string[]; through: string }> = {
  '#order-count': { columns: ['count(orders)'], through: '/api/summary' },
  '#revenue': { columns: ['order_items.quantity', 'order_items.unit_price_cents'], through: '/api/summary' },
  '#items-sold': { columns: ['sum(order_items.quantity)'], through: '/api/summary' },
  '#order-1 .customer': { columns: ['customers.name'], through: '/api/orders' },
  '#order-1 .status': { columns: ['orders.status'], through: '/api/orders' },
  '#order-1 .placed': { columns: ['orders.placed_at'], through: '/api/orders' },
  '#order-1 .total': { columns: ['order_items.quantity', 'order_items.unit_price_cents'], through: '/api/orders' },
  '#shown-total': { columns: ['order_items.quantity', 'order_items.unit_price_cents'], through: '/api/orders' },
}

test('values from the API show their database columns', async (context) => {
  for (const [selector, { columns, through }] of Object.entries(DATABASE)) {
    await context.test(selector, async () => {
      await hover(selector)
      await section('Database').waitFor()
      const text = await section('Database').innerText()
      for (const column of columns) assert.ok(text.includes(column), `${column} in ${text}`)
      assert.match(await section('Arrived through').innerText(), new RegExp(through))
    })
  }
})

test('the API total shows the line that added it up', async () => {
  await hover('#order-1 .total')
  assert.match(await section('Code').innerText(), /server\/index\.ts:\d+\s+totalCents \+= item\.unitPriceCents \* item\.quantity/)
})

test('the total shown follows the status filter in React state', async () => {
  await page.getByRole('button', { name: 'paid', exact: true }).click()
  await hover('#shown-total')
  assert.match(await section('Code').innerText(), /src\/components\/OrdersTable\.tsx:\d+\s+for \(const order of shown\)/)
  await page.getByRole('button', { name: 'all', exact: true }).click()
})

test('shoppers online comes from a live message', async () => {
  await hover('#shoppers')
  assert.match(await section('Live message').innerText(), /ws:\/\/127\.0\.0\.1:5110\/api\/live[\s\S]*data\.online = \d+/)
  assert.deepEqual(errors, [])
})
