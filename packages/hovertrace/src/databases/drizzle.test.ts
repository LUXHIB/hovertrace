import assert from 'node:assert/strict'
import test from 'node:test'
import { count, eq, relations, sql, sum } from 'drizzle-orm'
import { mysqlTable, int, varchar } from 'drizzle-orm/mysql-core'
import { drizzle as mysql } from 'drizzle-orm/mysql-proxy'
import { alias, integer, jsonb, pgTable, text, union } from 'drizzle-orm/pg-core'
import { drizzle as nodePostgres } from 'drizzle-orm/node-postgres'
import { drizzle as postgres } from 'drizzle-orm/pg-proxy'
import { sqliteTable, integer as sqliteInteger, text as sqliteText } from 'drizzle-orm/sqlite-core'
import { drizzle as sqlite } from 'drizzle-orm/sqlite-proxy'
import { drizzle } from './drizzle.ts'
import { pg } from './pg.ts'
import { settled } from '../tracing/promises.ts'
import { getArrayReads, getLookup, type Read } from '../tracing/reads.ts'

const customers = pgTable('customers', { id: integer().primaryKey(), fullName: text('full_name').notNull(), tags: jsonb() })
const orders = pgTable('orders', { id: integer().primaryKey(), customerId: integer('customer_id').notNull(), status: text().notNull() })
const orderRelations = relations(orders, ({ one }) => ({ customer: one(customers, { fields: [orders.customerId], references: [customers.id] }) }))
const customerRelations = relations(customers, ({ many }) => ({ orders: many(orders) }))
const schema = { customers, orders, orderRelations, customerRelations }

const describe = (reads: Read[] | undefined) =>
  (reads ?? []).map((read) => {
    assert.equal(read.kind, 'database')
    if (read.kind !== 'database') return ''
    const field = [read.table, read.column].filter(Boolean).join('.')
    return `${read.operation ? `${read.operation}(${field})` : field}#${read.rowId}=${read.value}`
  })
const reads = (row: unknown, key: string) => describe(getLookup(row)?.(key))
const connect = (rows: unknown[], options = {}) => drizzle(postgres(async () => ({ rows }) as { rows: any[] }, { schema, ...options }))

test('labels selected columns, rows and nested JSON', async () => {
  const rows = await connect([[7, 'Maya', { level: 'gold' }]]).select().from(customers)
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [{ id: 7, fullName: 'Maya', tags: { level: 'gold' } }])
  assert.deepEqual(reads(rows[0], 'fullName'), ['customers.full_name#7=Maya'])
  assert.deepEqual(reads(rows[0]!.tags, 'level'), ['customers.tags#7=gold'])
  assert.deepEqual(describe(getArrayReads(rows)), ['rows(customers)#null=1'])
})

test('keeps joined and aliased tables apart', async () => {
  const other = alias(orders, 'other')
  const db = connect([[1, 7, 'paid', 2, 9, 'open']])
  const [row] = await db.select().from(orders).leftJoin(other, eq(orders.customerId, other.customerId))
  assert.deepEqual(reads(row!.orders, 'status'), ['orders.status#1=paid'])
  assert.deepEqual(reads(row!.other, 'status'), ['orders.status#2=open'])
  const [empty] = await connect([[1, 7, 'paid', null, null, null]]).select().from(orders).leftJoin(other, eq(orders.id, other.id))
  assert.equal(empty!.other, null)
})

test('labels totals, counts and calculated columns', async () => {
  const [row] = await connect([['12', 3, 5]])
    .select({ total: sum(orders.id), amount: count(), mixed: sql<number>`${orders.id} * ${orders.customerId}`.as('mixed') })
    .from(orders)
  assert.deepEqual(reads(row, 'total'), ['sum(orders.id)#null=12'])
  assert.deepEqual(reads(row, 'amount'), ['count(orders)#null=3'])
  assert.deepEqual(reads(row, 'mixed'), ['orders.id#null=null', 'orders.customer_id#null=null'])
  assert.deepEqual(describe(settled(connect([]).$count(orders))), ['count(orders)#null=null'])
  assert.equal(await connect([{ count: '4' }]).$count(orders), 4)
})

test('does not guess the table of combined queries', async () => {
  const db = connect([['paid']])
  const rows = await union(db.select({ value: orders.status }).from(orders), db.select({ value: customers.fullName }).from(customers))
  assert.deepEqual(reads(rows[0], 'value'), ['raw SQL.value#null=paid'])
})

test('labels raw SQL, returned rows and prepared queries', async () => {
  const raw = (await connect([{ city: 'Lisbon' }]).execute(sql`select city from customers`)) as unknown as { city: string }[]
  assert.deepEqual(reads(raw[0], 'city'), ['raw SQL.city#null=Lisbon'])
  const db = connect([[1, 7, 'paid']])
  const [updated] = await db.update(orders).set({ status: 'paid' }).returning()
  assert.deepEqual(reads(updated, 'status'), ['orders.status#1=paid'])
  const prepared = db.select().from(orders).prepare('orders')
  await prepared.execute()
  assert.deepEqual(reads((await prepared.execute())[0], 'status'), ['orders.status#1=paid'])
})

test('labels relational queries at every level', async () => {
  const db = connect([[1, 7, 'paid', [7, 'Maya', null, [[1, 'paid']]]]])
  const order = await db.query.orders.findFirst({ with: { customer: { with: { orders: { columns: { id: true, status: true } } } } } })
  assert.equal(order!.customer.orders[0]!.status, 'paid')
  assert.deepEqual(reads(order, 'status'), ['orders.status#1=paid'])
  assert.deepEqual(reads(order!.customer, 'fullName'), ['customers.full_name#7=Maya'])
  assert.deepEqual(reads(order!.customer.orders[0], 'status'), ['orders.status#1=paid'])
  assert.equal(await connect([]).query.orders.findFirst(), undefined)
})

test('uses the database name when Drizzle converts column names', async () => {
  const people = pgTable('people', { id: integer().primaryKey(), firstName: text() })
  const db = drizzle(postgres(async () => ({ rows: [[1, 'Ana']] }), { casing: 'snake_case' }))
  assert.deepEqual(reads((await db.select().from(people))[0], 'firstName'), ['people.first_name#1=Ana'])
})

test('works with SQLite and MySQL', async () => {
  const notes = sqliteTable('notes', { id: sqliteInteger().primaryKey(), body: sqliteText() })
  const lite = drizzle(sqlite(async (_query, _params, method) => ({ rows: method === 'get' ? [1, 'Hi'] : [[1, 'Hi']] }), { schema: { notes } }))
  assert.deepEqual(reads((await lite.select().from(notes))[0], 'body'), ['notes.body#1=Hi'])
  assert.deepEqual(reads(await lite.select().from(notes).get(), 'body'), ['notes.body#1=Hi'])
  assert.deepEqual(reads((await lite.query.notes.findMany())[0], 'body'), ['notes.body#1=Hi'])

  const posts = mysqlTable('posts', { id: int().primaryKey(), title: varchar({ length: 9 }) })
  const my = drizzle(mysql(async () => ({ rows: [[1, 'Hi']] }), { schema: { posts } }))
  assert.deepEqual(reads((await my.select().from(posts))[0], 'title'), ['posts.title#1=Hi'])
  assert.deepEqual(reads((await my.query.posts.findMany())[0], 'title'), ['posts.title#1=Hi'])
})

test('leaves clients it does not recognise alone', () => {
  const client = { session: null, query: {} }
  assert.equal(drizzle(client), client)
  const findMany = () => 'rows'
  const newer = { session: { prepareQuery: () => ({ execute: () => [1] }) }, dialect: {}, query: { users: { schema: {}, tableConfig: {}, findMany } } }
  drizzle(newer)
  assert.equal(newer.query.users.findMany, findMany)
})

const queriesOf = (row: unknown, key: string) =>
  (getLookup(row)?.(key) ?? []).flatMap((read) => (read.kind === 'database' ? (read.queries ?? []) : []))

test('records the SQL and timing of each query, without parameter values', async () => {
  const db = connect([[1, 7, 'paid']])
  const [row] = await db.select().from(orders).where(eq(orders.status, 'secret-value'))
  const [query] = queriesOf(row, 'status')
  assert.equal(query!.sql, 'select "id", "customer_id", "status" from "orders" where "orders"."status" = $1')
  assert.ok(query!.durationMs >= 0)
  assert.doesNotMatch(JSON.stringify(getLookup(row)?.('status')), /secret-value/)
})

test('records SQL for relational, raw and prepared queries', async () => {
  const order = await connect([[1, 7, 'paid', [7, 'Maya', null]]]).query.orders.findFirst({ where: eq(orders.id, 1), with: { customer: true } })
  const [relational] = queriesOf(order!.customer, 'fullName')
  assert.match(relational!.sql, /^select .* from "orders" .*limit \$3$/)
  const raw = (await connect([{ city: 'Lisbon' }]).execute(sql`select city from customers where id = ${7}`)) as unknown as object[]
  assert.equal(queriesOf(raw[0], 'city')[0]!.sql, 'select city from customers where id = $1')
  const prepared = connect([[1, 7, 'paid']]).select().from(orders).prepare('orders')
  const [first, second] = [(await prepared.execute())[0], (await prepared.execute())[0]]
  assert.notEqual(queriesOf(first, 'status')[0], queriesOf(second, 'status')[0])
})

test('records no SQL for rows it cannot tie to a query', async () => {
  const lite = drizzle(sqlite(async () => ({ rows: [[1, 'Hi']] }), { schema: {} }))
  const notes = sqliteTable('notes', { id: sqliteInteger().primaryKey(), body: sqliteText() })
  assert.equal(queriesOf((await lite.select().from(notes))[0], 'body')[0]!.sql, 'select "id", "body" from "notes"')
  assert.deepEqual(queriesOf({}, 'body'), [])
})

test('labels raw SQL with the columns Postgres reports, through a node-postgres pool', async () => {
  const catalog = [{ table_id: 200, column_id: 3, column_name: 'city', table_name: 'customers', schema_name: 'public', is_primary: false }]
  const sent: string[] = []
  const query = async (text: string | { text: string; rowMode?: string }) => {
    const sql = typeof text === 'string' ? text : text.text
    sent.push(sql)
    if (sql.includes('pg_catalog')) return { rows: catalog, fields: [] }
    if (typeof text === 'object' && text.rowMode === 'array') return { rows: [['paid']], fields: [{ name: 'status', tableID: 100, columnID: 3 }] }
    return { rows: [{ town: 'Lisbon' }], fields: [{ name: 'town', tableID: 200, columnID: 3 }] }
  }
  for (const client of [{ query }, pg({ totalCount: 0, query, connect: async () => ({ query, release() {} }) })]) {
    sent.length = 0
    const db = drizzle(nodePostgres({ client: client as never }))
    const raw = (await db.execute(sql`select city as town from customers`)) as unknown as { rows: object[] }
    assert.deepEqual(reads(raw.rows[0], 'town'), ['customers.city#null=Lisbon'])
    const [row] = await db.select({ status: orders.status }).from(orders)
    assert.deepEqual(reads(row, 'status'), ['orders.status#null=paid'])
    assert.equal(sent.filter((text) => text.includes('pg_catalog')).length, 1)
  }
})
