import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { connect } from 'node:net'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium, type Browser, type Page } from 'playwright-core'

const root = resolve(import.meta.dirname, '..')
const PORT = Number(process.env.PORT ?? 4495)
let browser: Browser
let server: ChildProcess | undefined

const isOpen = (port: number) =>
  new Promise<boolean>((done) => {
    const socket = connect(port, '127.0.0.1')
    socket.once('connect', () => (socket.destroy(), done(true)))
    socket.once('error', () => done(false))
  })

before(async () => {
  if (!(await isOpen(54329))) throw new Error('The database is not running. Start it with `pnpm db`.')
  if (!(await isOpen(PORT))) {
    const bin = resolve(root, 'node_modules/.bin/react-router')
    server = spawn(bin, ['dev', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort', '--force'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
    for (let attempt = 0; attempt < 120 && !(await isOpen(PORT)); attempt++) {
      if (server.exitCode !== null) throw new Error(`react-router dev did not start on port ${PORT}`)
      await new Promise((done) => setTimeout(done, 250))
    }
  }
  browser = await chromium.launch({ channel: 'chrome' })
  const warmUp = await browser.newPage()
  for (const path of ['/', '/orders/1042']) {
    await warmUp.goto(`http://127.0.0.1:${PORT}${path}`, { timeout: 60_000 })
    await warmUp.waitForLoadState('networkidle')
  }
  await warmUp.close()
})

after(async () => {
  await browser?.close()
  server?.kill()
})

const line = ['order_items.quantity', 'order_items.unit_price_cents']
const ORDER: Record<string, string[]> = {
  '#customer': ['customers.full_name'],
  '#city': ['customers.city'],
  '#status': ['orders.status'],
  '#item-1 .name': ['order_items.product_name'],
  '#item-1 .quantity': ['order_items.quantity'],
  '#item-1 .money': line,
  '#item-2 .money': line,
  '#shipping': ['orders.shipping_cents'],
  '#total': [...line, 'orders.shipping_cents'],
}
const LIST: Record<string, string[]> = {
  '#row-1042 .customer': ['customers.full_name'],
  '#row-1043 .status': ['orders.status'],
}

async function open(path: string): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && /hydrat/i.test(message.text()) && errors.push(message.text()))
  await page.goto(`http://127.0.0.1:${PORT}${path}`, { timeout: 60_000 })
  await page.locator('h1').waitFor()
  await page.waitForLoadState('networkidle')
  return { page, errors }
}

async function hover(page: Page, selector: string) {
  await page.mouse.move(2, 2)
  await page.locator('.hovertrace').waitFor({ state: 'hidden' }).catch(() => undefined)
  await page.locator(selector).hover()
  await page.locator('.hovertrace').waitFor({ timeout: 5_000 })
}

const section = (page: Page, title: string) =>
  page.locator('.hovertrace section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })

async function expectColumns(page: Page, values: Record<string, string[]>, context: { test: (name: string, run: () => Promise<void>) => Promise<void> }) {
  for (const [selector, columns] of Object.entries(values)) {
    await context.test(selector, async () => {
      await hover(page, selector)
      await section(page, 'Database').waitFor()
      assert.deepEqual((await section(page, 'Database').locator('code').allTextContents()).sort(), [...columns].sort())
      assert.match((await section(page, 'Arrived through').textContent())!, /Loader data/)
    })
  }
}

test('loader values show their database columns after a full page load', async (context) => {
  const { page, errors } = await open('/orders/1042')
  await expectColumns(page, ORDER, context)
  assert.match((await section(page, 'Code').textContent())!, /app\/routes\/order\.tsx:\d+.*totalCents \+=/)
  assert.deepEqual(errors, [])
  await page.close()
})

test('useLoaderData values show their database columns', async (context) => {
  const { page, errors } = await open('/')
  await expectColumns(page, LIST, context)
  assert.deepEqual(errors, [])
  await page.close()
})

test('loader values show their database columns after navigating in the browser', async (context) => {
  const { page, errors } = await open('/')
  await page.click('#row-1042 a')
  await page.getByRole('heading', { name: 'Order 1042' }).waitFor()
  await expectColumns(page, ORDER, context)
  assert.deepEqual(errors, [])
  await page.close()
})
