import assert from 'node:assert/strict'
import test from 'node:test'
import { CamelCasePlugin, Kysely, PostgresDialect, sql } from 'kysely'
import { kysely } from './kysely.ts'
import { pg } from './pg.ts'
import { settled } from '../tracing/promises.ts'
import { getArrayReads, getLookup, type Read } from '../tracing/reads.ts'

interface Database {
  orders: { id: number; customer_id: number; status: string; shipping_cents: number }
  customers: { id: number; full_name: string; city: string }
  order_items: { id: number; order_id: number; quantity: number }
}

const describe = (reads: Read[] | undefined) =>
  (reads ?? []).map((read) => {
    if (read.kind !== 'database') return ''
    const field = [read.table, read.column].filter(Boolean).join('.')
    return `${read.operation ? `${read.operation}(${field})` : field}#${read.rowId}=${read.value}`
  })
const reads = (row: unknown, key: string) => describe(getLookup(row)?.(key))
const queriesOf = (row: unknown, key: string) =>
  (getLookup(row)?.(key) ?? []).flatMap((read) => (read.kind === 'database' ? (read.queries ?? []) : []))

type Respond = (sql: string) => { rows: object[]; fields?: object[] }

function fakePool(respond: Respond) {
  const sent: string[] = []
  const client = {
    query: async (text: string) => (sent.push(text), { command: 'SELECT', rowCount: 1, ...respond(text) }),
    release() {},
  }
  return { sent, pool: { connect: async () => client, end: async () => {} } as never }
}

const connect = (respond: Respond, plugins = []) => {
  const { pool, sent } = fakePool(respond)
  return { db: kysely(new Kysely<Database>({ dialect: new PostgresDialect({ pool }), plugins })), sent }
}

test('labels selected columns, aliases and joined tables', async () => {
  const { db } = connect(() => ({ rows: [{ id: 1042, status: 'paid', name: 'Maya', customer: 7 }] }))
  const rows = await db
    .selectFrom('orders as o')
    .innerJoin('customers', 'customers.id', 'o.customer_id')
    .select(['o.id', 'o.status', 'customers.full_name as name', 'customers.id as customer'])
    .execute()
  const [row] = rows
  assert.deepEqual(reads(row, 'status'), ['orders.status#1042=paid'])
  assert.deepEqual(reads(row, 'name'), ['customers.full_name#7=Maya'])
  assert.deepEqual(reads(row, 'customer'), ['customers.id#7=7'])
  assert.deepEqual(describe(getArrayReads(rows)), ['rows(orders, customers)#null=1'])
})

test('labels every column of selectAll on one table, with the row id', async () => {
  const { db } = connect(() => ({ rows: [{ id: 7, full_name: 'Maya', city: 'Lisbon' }] }))
  const rows = await db.selectFrom('customers').selectAll().where('id', '=', 7).execute()
  assert.deepEqual(reads(rows[0], 'city'), ['customers.city#7=Lisbon'])
  assert.deepEqual(describe(getArrayReads(rows)), ['rows(customers)#null=1'])
})

test('labels counts and sums like Drizzle, and nothing for raw expressions', async () => {
  const { db } = connect(() => ({ rows: [{ orders: '3', quantity: '10', shipping: '1050', label: 'x', doubled: 2 }] }))
  const row = await db
    .selectFrom('orders')
    .innerJoin('order_items', 'order_items.order_id', 'orders.id')
    .select((eb) => [
      eb.fn.countAll().as('orders'),
      eb.fn.sum('order_items.quantity').as('quantity'),
      eb.fn.sum<number>('orders.shipping_cents').as('shipping'),
      sql<string>`'x'`.as('label'),
      eb('orders.id', '*', 2).as('doubled'),
    ])
    .executeTakeFirstOrThrow()
  assert.deepEqual(reads(row, 'orders'), ['count(orders, order_items)#null=3'])
  assert.deepEqual(reads(row, 'quantity'), ['sum(order_items.quantity)#null=10'])
  assert.deepEqual(reads(row, 'shipping'), ['sum(orders.shipping_cents)#null=1050'])
  assert.deepEqual(reads(row, 'label'), [])
  assert.deepEqual(reads(row, 'doubled'), ['orders.id#null=null'])
})

test('shows nothing for columns it cannot place', async () => {
  const { db } = connect(() => ({ rows: [{ status: 'paid', id: 1 }] }))
  const [joined] = await db.selectFrom('orders').innerJoin('customers', 'customers.id', 'orders.customer_id').select(['status', 'orders.id']).execute()
  assert.deepEqual(reads(joined, 'status'), [])
  assert.deepEqual(reads(joined, 'id'), ['orders.id#1=1'])
  const [cte] = await db.with('orders', (q) => q.selectFrom('customers').select('full_name as status')).selectFrom('orders').select('status').execute()
  assert.deepEqual(reads(cte, 'status'), [])
  const [nested] = await db.selectFrom((q) => q.selectFrom('orders').select('status').as('sub')).select('sub.status').execute()
  assert.deepEqual(reads(nested, 'status'), [])
})

test('labels returned rows of inserts and updates', async () => {
  const { db } = connect(() => ({ rows: [{ id: 1044, status: 'open' }] }))
  const updated = await db.updateTable('orders').set({ status: 'open' }).where('id', '=', 1044).returning(['id', 'status']).executeTakeFirst()
  assert.deepEqual(reads(updated, 'status'), ['orders.status#1044=open'])
  const inserted = await db.insertInto('orders').values({ id: 1044, customer_id: 7, status: 'open', shipping_cents: 0 }).returningAll().executeTakeFirst()
  assert.deepEqual(reads(inserted, 'status'), ['orders.status#1044=open'])
})

test('records compiled SQL and timing without parameter values', async () => {
  const { db } = connect(() => ({ rows: [{ status: 'paid' }] }))
  const [row] = await db.selectFrom('orders').select('status').where('status', '=', 'secret-value').execute()
  const [query] = queriesOf(row, 'status')
  assert.equal(query!.sql, 'select "status" from "orders" where "status" = $1')
  assert.ok(query!.durationMs >= 0)
  assert.doesNotMatch(JSON.stringify(getLookup(row)?.('status')), /secret-value/)
})

test('follows transactions and plugins that rename columns', async () => {
  const { db } = connect((text) => (text.startsWith('select') ? { rows: [{ full_name: 'Maya', id: 7 }] } : { rows: [] }))
  const result = db.transaction().execute(async (trx) => {
    const row = await trx.selectFrom('customers').select(['full_name', 'id']).executeTakeFirstOrThrow()
    assert.deepEqual(reads(row, 'full_name'), ['customers.full_name#7=Maya'])
    return row.full_name
  })
  assert.ok(Array.isArray(settled(result)))
  await result
  const camel = connect(() => ({ rows: [{ full_name: 'Maya', id: 7 }] }), [new CamelCasePlugin()] as never)
  const row = await camel.db.selectFrom('customers').select(['fullName', 'id'] as never).executeTakeFirstOrThrow()
  assert.deepEqual(reads(row, 'fullName'), ['customers.full_name#7=Maya'])
  const all = await camel.db.selectFrom('customers').selectAll().executeTakeFirstOrThrow()
  assert.deepEqual(reads(all, 'fullName'), [])
  const scoped = connect(() => ({ rows: [{ full_name: 'Maya' }] })).db.withSchema('shop')
  const [schemaRow] = await scoped.selectFrom('customers').select('full_name').execute()
  assert.deepEqual(reads(schemaRow, 'full_name'), ['shop.customers.full_name#null=Maya'])
})

test('labels raw SQL like the other libraries', async () => {
  const { db } = connect(() => ({ rows: [{ city: 'Lisbon' }] }))
  const { rows } = await sql<{ city: string }>`select city from customers where id = ${7}`.execute(db)
  assert.deepEqual(reads(rows[0], 'city'), ['raw SQL.city#null=Lisbon'])
  assert.equal(queriesOf(rows[0], 'city')[0]!.sql, 'select city from customers where id = $1')
})

test('keeps what Postgres reported when the pool is traced too', async () => {
  const catalog = [{ table_id: 200, column_id: 3, column_name: 'city', table_name: 'customers', schema_name: 'public', is_primary: false }]
  const client = {
    query: async (text: string) =>
      text.includes('pg_catalog')
        ? { rows: catalog }
        : { rows: [{ town: 'Lisbon', n: '2' }], fields: [{ name: 'town', tableID: 200, columnID: 3 }, { name: 'n', tableID: 0, columnID: 0 }] },
    release() {},
  }
  const traced = pg({ totalCount: 0, query: client.query, connect: async () => client })
  const db = kysely(new Kysely<Database>({ dialect: new PostgresDialect({ pool: traced as never }) }))
  const [row] = await db.selectFrom('customers').select((eb) => [sql<string>`city`.as('town'), eb.fn.countAll().as('n')]).groupBy('city').execute()
  assert.deepEqual(reads(row, 'town'), ['customers.city#null=Lisbon'])
  assert.deepEqual(reads(row, 'n'), ['count(customers)#null=2'])
  const raw = await sql<{ town: string }>`select city as town from customers`.execute(db)
  assert.deepEqual(reads(raw.rows[0], 'town'), ['customers.city#null=Lisbon'])
})

test('leaves objects that are not Kysely alone', () => {
  const other = { getExecutor: () => null, selectFrom: () => 1 }
  assert.equal(kysely(other), other)
  assert.equal(other.selectFrom(), 1)
  const plain = {}
  assert.equal(kysely(plain), plain)
})
