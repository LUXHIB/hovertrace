import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import ts from 'typescript'
import { rememberMessage } from '../tracing/json.ts'
import { getLookup, track, type DatabaseRead } from '../tracing/reads.ts'
import * as element from '../tracing/element.ts'
import * as runtime from '../tracing/runtime.ts'
import { instrument } from './index.ts'

function row<T extends Record<string, unknown>>(table: string, value: T): T {
  return track(value, (column): DatabaseRead[] => [
    { kind: 'database', table, column, operation: null, rowId: String(value.id), value: String(value[column]), code: [] },
  ])
}

async function run(source: string, ...args: unknown[]): Promise<unknown> {
  return runWith({}, source, ...args)
}

async function runWith(modules: Record<string, unknown>, source: string, ...args: unknown[]): Promise<unknown> {
  const code = await instrument(source, '/app/example.ts', '/app')
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports: { main?: (...values: unknown[]) => unknown } = {}
  new Function('exports', 'require', outputText)(exports, (name: string) => modules[name] ?? (name === 'hovertrace/element' ? element : runtime))
  return exports.main?.(...args)
}

function columns(value: unknown, key: string): string[] {
  const reads = getLookup(value)?.(key) ?? []
  return reads.map((read) => (read.kind === 'database' ? `${read.table}.${read.column}#${read.rowId}` : read.kind === 'message' ? `${read.path}=${read.value}` : read.path)).sort()
}

const items = [row('items', { id: 1, price: 5, quantity: 2 }), row('items', { id: 2, price: 3, quantity: 1 })]

test('follows a running total through a loop, a helper and a variable', async () => {
  const source = `
    const line = ({ price, quantity }: { price: number; quantity: number }) => price * quantity
    export function main(items: any[]) {
      let sum = 0
      let plain = 0
      for (const item of items) {
        const amount = line(item)
        sum += amount
        plain += amount
      }
      let total: number
      if (items.length > 0) { total = sum } else { total = 0 }
      return { total: total + plain - plain, label: 'fixed' }
    }`
  const result = (await run(source, items)) as { total: number; label: string }
  assert.deepEqual({ ...result }, { total: 13, label: 'fixed' })
  assert.deepEqual(columns(result, 'total'), ['items.price#1', 'items.price#2', 'items.quantity#1', 'items.quantity#2'])
  assert.deepEqual(columns(result, 'label'), [])
})

test('keeps unrelated columns out of a value', async () => {
  const source = `
    export function main(order: any) {
      const status = order.status
      const name = order.name.toUpperCase()
      return { ...order, name, done: status === 'paid' }
    }`
  const result = await run(source, row('orders', { id: 9, name: 'maya', status: 'paid' }))
  assert.deepEqual(columns(result, 'name'), ['orders.name#9'])
  assert.deepEqual(columns(result, 'done'), ['orders.status#9'])
  assert.deepEqual(columns(result, 'id'), ['orders.id#9'])
})

test('preserves behaviour of awaits, defaults, reassignment and closures', async () => {
  const source = `
    export async function main(input: { a?: number }, { b = 2 }: { b?: number } = {}) {
      let count = 1
      const bump = () => { count += b; count++ }
      bump()
      const { a = 10 } = input
      const doubled = await Promise.resolve(a * 2)
      const [x, y] = await Promise.all([Promise.resolve(1), doubled])
      return [count, a, doubled, x, y, [1, 2, 3].length]
    }`
  assert.deepEqual(await run(source, {}), [4, 10, 20, 1, 20, 3])
})

test('follows a number returned by an async helper, alone or in Promise.all', async () => {
  const source = `
    const getTotal = async (item: any) => { await null; return item.price * 2 }
    export async function main(items: any[]) {
      const first = await getTotal(items[0])
      const [second] = await Promise.all([getTotal(items[1])])
      return { first, second }
    }`
  const result = await run(source, items)
  assert.deepEqual({ ...(result as object) }, { first: 10, second: 6 })
  assert.deepEqual(columns(result, 'first'), ['items.price#1'])
  assert.deepEqual(columns(result, 'second'), ['items.price#2'])
})

test('follows single values through React state and a Zustand store', async () => {
  const source = `
    import { useState } from 'react'
    import { create } from 'zustand'
    const useShop = create<any>()((set: any) => ({ price: 0, other: 'x', load: (item: any) => set({ price: item.price }) }))
    export function main(items: any[]) {
      const [quantity, setQuantity] = useState(0)
      setQuantity(items[1].quantity)
      useShop.getState().load(items[0])
      const price = useShop((s: any) => s.price)
      const other = useShop((s: any) => s.other)
      return { quantity, price, other }
    }`
  let stored: unknown = 0
  const setStored = (value: unknown) => void (stored = value)
  const create = () => (initialize: (set: unknown) => object) => {
    let state: object = {}
    state = initialize((partial: (previous: object) => object, replace?: boolean) => {
      const next = partial(state)
      state = replace ? next : Object.assign({}, state, next)
    })
    return Object.assign((select: (value: object) => unknown) => select(state), { getState: () => state })
  }
  const modules = { react: { useState: () => [stored, setStored] }, zustand: { create } }
  await runWith(modules, source, items)
  const result = await runWith(modules, source.replace('setQuantity(items[1].quantity)', ''), items)
  assert.deepEqual({ ...(result as object) }, { quantity: 1, price: 5, other: 'x' })
  assert.deepEqual(columns(result, 'quantity'), ['items.quantity#2'])
  assert.deepEqual(columns(result, 'price'), ['items.price#1'])
  assert.deepEqual(columns(result, 'other'), [])
})

test('follows values copied through JSON', async () => {
  const source = `
    export function main(order: any) {
      const copy = JSON.parse(JSON.stringify({ order }))
      return { status: copy.order.status, other: JSON.parse('{"status":"x"}').status }
    }`
  const result = await run(source, row('orders', { id: 3, status: 'paid' }))
  assert.deepEqual({ ...(result as object) }, { status: 'paid', other: 'x' })
  assert.deepEqual(columns(result, 'status'), ['orders.status#3'])
  assert.deepEqual(columns(result, 'other'), [])
})

test('mixes a live message with a database column', async () => {
  const text = '{"type":"quote","data":{"product":"lamp","price":7}}'
  rememberMessage(text, 'ws://shop.test/live')
  const source = `
    export function main(text: string, item: any) {
      const { data } = JSON.parse(text)
      const quotes = { ...{}, [data.product]: data }
      return { total: quotes['lamp'].price * item.quantity, product: data.product }
    }`
  const result = await run(source, text, items[0])
  assert.equal((result as { total: number }).total, 14)
  assert.deepEqual(columns(result, 'total'), ['data.price=7', 'items.quantity#1'])
  assert.deepEqual(columns(result, 'product'), ['data.product=lamp'])
})

test('marks shown text that has no source, and only then', () => {
  const [location] = runtime.locations('/app/page.tsx', 'page.tsx', [[3, '<p>{label}</p>']])
  const attributes = (type: string, ...values: unknown[]) => {
    const origins = {}
    for (const value of values) runtime.property(origins, 'children', () => value, location)
    return Object.keys(element.element(origins, createElement(type)).props as object)
  }
  assert.deepEqual(attributes('p', 'fixed'), ['data-untraced'])
  assert.deepEqual(attributes('p', ''), [])
  assert.deepEqual(attributes('p', null), [])
  const origins = {}
  runtime.property(origins, 'children', () => 'fixed', location)
  runtime.property(origins, 'children', () => items[0]!.price, location)
  assert.deepEqual(Object.keys(element.element(origins, createElement('p')).props as object), ['data-origin'])
})

test('traces a library only when it comes from the right package', async () => {
  const wrapped = async (source: string) =>
    /_inspect\.(drizzle|store|prisma|kysely|pg|mongoose)\(/.exec(await instrument(source, '/app/db.ts', '/app'))?.[1]
  assert.equal(await wrapped(`import { drizzle } from 'drizzle-orm/node-postgres'\nexport const db = drizzle(url, { schema })`), 'drizzle')
  assert.equal(await wrapped(`import { drizzle as connect } from 'drizzle-orm/libsql'\nexport const db = connect<Schema>(url)`), 'drizzle')
  assert.equal(await wrapped(`import { drizzle } from './my-helper'\nexport const db = drizzle(url)`), undefined)
  assert.equal(await wrapped(`import { create } from 'zustand'\nexport const useStore = create<State>()((set) => ({}))`), 'store')
  assert.equal(await wrapped(`import { create } from 'other'\nexport const useStore = create((set) => ({}))`), undefined)
  assert.equal(await wrapped(`import { PrismaClient } from './generated/client'\nexport const prisma = new PrismaClient()`), 'prisma')
  assert.equal(await wrapped(`import { Kysely } from 'kysely'\nexport const db = new Kysely<DB>({ dialect })`), 'kysely')
  assert.equal(await wrapped(`import { Pool } from 'pg'\nexport const pool = new Pool()`), 'pg')
  assert.equal(await wrapped(`import pg from 'pg'\nexport const client = new pg.Client(url)`), 'pg')
  assert.equal(await wrapped(`import * as pg from 'pg'\nexport const pool = new pg.Pool()`), 'pg')
  assert.equal(await wrapped(`import { Pool } from './pool'\nexport const pool = new Pool()`), undefined)
  assert.equal(await wrapped(`import { model } from 'mongoose'\nexport const User = model('User', schema)`), 'mongoose')
  assert.equal(await wrapped(`import mongoose from 'mongoose'\nexport const User = mongoose.models.User ?? mongoose.model('User', schema)`), 'mongoose')
  assert.equal(await wrapped(`const mongoose = { model: (name: string) => name }\nexport const User = mongoose.model('User')`), undefined)
})

test('hands data libraries what they need, from the package the app imports', async () => {
  const code = (source: string) => instrument(source, '/app/clients.ts', '/app')
  const query = await code(`import { QueryClient } from '@tanstack/react-query'\nexport const client = new QueryClient()`)
  assert.match(query, /import \{ replaceEqualDeep as (\w+) \} from ["']@tanstack\/react-query["']/)
  assert.match(query, /_inspect\.queryClient\(new QueryClient\(\), _replaceEqualDeep\)/)
  assert.match(await code(`import { InMemoryCache } from '@apollo/client'\nexport const cache = new InMemoryCache()`), /_inspect\.apolloCache\(new InMemoryCache\(\)\)/)
  assert.match(await code(`import { createSchema } from 'graphql-yoga'\nexport const schema = createSchema({ typeDefs, resolvers })`), /_inspect\.graphqlSchema\(createSchema\(/)
  const transformer = await code(`import json from 'superjson'\nexport const t = initTRPC.create({ transformer: json })\njson.registerCustom(a, 'b')`)
  assert.match(transformer, /transformer: _inspect\.superjson\(json\)/)
  assert.match(transformer, /^json\.registerCustom/m)
  assert.doesNotMatch(await code(`import { QueryClient } from './query'\nexport const client = new QueryClient()`), /_inspect\.queryClient/)
  assert.doesNotMatch(await code(`import superjson from './superjson'\nexport const t = { transformer: superjson }`), /_inspect\.superjson/)
})
