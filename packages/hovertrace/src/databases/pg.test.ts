import assert from 'node:assert/strict'
import { connect } from 'node:net'
import test from 'node:test'
import pgModule from 'pg'
import { pg } from './pg.ts'
import { getArrayReads, getLookup, type Read } from '../tracing/reads.ts'

const describe = (reads: Read[] | undefined) =>
  (reads ?? []).map((read) => {
    if (read.kind !== 'database') return ''
    const field = [read.table, read.column].filter(Boolean).join('.')
    return `${read.operation ? `${read.operation}(${field})` : field}#${read.rowId}=${read.value}`
  })
const reads = (row: unknown, key: string) => describe(getLookup(row)?.(key))
const queriesOf = (row: unknown, key: string) =>
  (getLookup(row)?.(key) ?? []).flatMap((read) => (read.kind === 'database' ? (read.queries ?? []) : []))

const CATALOG = [
  { table_id: 100, column_id: 1, column_name: 'id', table_name: 'orders', schema_name: 'public', is_primary: true },
  { table_id: 100, column_id: 3, column_name: 'status', table_name: 'orders', schema_name: 'public', is_primary: false },
  { table_id: 200, column_id: 1, column_name: 'id', table_name: 'customers', schema_name: 'public', is_primary: true },
  { table_id: 200, column_id: 2, column_name: 'full_name', table_name: 'customers', schema_name: 'shop', is_primary: false },
]

const field = (name: string, tableID: number, columnID: number) => ({ name, tableID, columnID, dataTypeID: 25 })

function fakeClient(result: { rows: unknown[]; fields: unknown[] }) {
  const sent: string[] = []
  const client = {
    sent,
    query(text: unknown, values?: unknown) {
      const sql = typeof text === 'string' ? text : (text as { text: string }).text
      sent.push(sql)
      if (sql.includes('pg_catalog.pg_attribute')) {
        const ids = (values as number[][])[0]!
        return Promise.resolve({ rows: CATALOG.filter((row) => ids.includes(row.table_id)), fields: [] })
      }
      return Promise.resolve({ ...result, rows: result.rows.map((row) => ({ ...(row as object) })) })
    },
  }
  return client
}

test('labels raw rows with the table and column Postgres reports, and the row id from the primary key', async () => {
  const client = pg(
    fakeClient({
      rows: [{ id: 1042, status: 'paid', customer: 'Maya', total: 12 }],
      fields: [field('id', 100, 1), field('status', 100, 3), field('customer', 200, 2), field('total', 0, 0)],
    }),
  )
  const sql = 'select o.id, o.status, c.full_name as customer, 12 as total from orders o join customers c on true where o.status = $1'
  const { rows } = (await client.query(sql, ['secret-value'])) as { rows: object[] }
  assert.deepEqual(reads(rows[0], 'status'), ['orders.status#1042=paid'])
  assert.deepEqual(reads(rows[0], 'customer'), ['shop.customers.full_name#null=Maya'])
  assert.deepEqual(reads(rows[0], 'total'), ['raw SQL.total#null=12'])
  assert.deepEqual(describe(getArrayReads(rows)), ['rows(orders, shop.customers)#null=1'])
  const [query] = queriesOf(rows[0], 'status')
  assert.match(query!.sql, /where o\.status = \$1$/)
  assert.ok(query!.durationMs >= 0)
  assert.doesNotMatch(JSON.stringify(getLookup(rows[0])?.('status')), /secret-value/)
})

test('looks each table up once and never traces the lookup', async () => {
  const fake = fakeClient({ rows: [{ status: 'paid' }], fields: [field('status', 100, 3)] })
  const client = pg(fake)
  await client.query('select status from orders')
  await client.query({ text: 'select status from orders' })
  assert.equal(fake.sent.filter((sql) => sql.includes('pg_catalog')).length, 1)
  assert.equal(fake.sent.length, 3)
})

test('leaves callbacks, array rows, streams and unknown clients alone', async () => {
  const fake = fakeClient({ rows: [[1]], fields: [field('id', 100, 1)] })
  const client = pg(fake)
  const arrays = (await client.query({ text: 'select id from orders', rowMode: 'array' })) as { rows: unknown[] }
  assert.equal(getLookup(arrays.rows[0]), undefined)
  const marker = { passed: true }
  const plain = pg({ query: (..._args: unknown[]) => marker })
  assert.equal(plain.query('select 1', () => {}), marker)
  assert.equal(plain.query({ text: 'select 1', submit() {} }), marker)
  assert.equal(plain.query('select 1'), marker)
  assert.equal(fake.sent.length, 1)
  const other = { execute: () => 1 }
  assert.equal(pg(other), other)
})

test('returns the result unchanged when the lookup fails', async () => {
  const client = pg({
    query(text: string) {
      if (text.includes('pg_catalog')) return Promise.reject(new Error('no access'))
      return Promise.resolve({ rows: [{ city: 'Lisbon' }], fields: [field('city', 300, 4)] })
    },
  })
  const { rows } = (await client.query('select city from customers')) as { rows: object[] }
  assert.deepEqual(rows, [{ city: 'Lisbon' }])
  assert.deepEqual(reads(rows[0], 'city'), ['raw SQL.city#null=Lisbon'])
})

test('traces clients checked out of a pool', async () => {
  const fake = fakeClient({ rows: [{ status: 'open' }], fields: [field('status', 100, 3)] })
  const pool = pg({ totalCount: 0, query: fake.query, connect: async () => fakeClient({ rows: [{ id: 1, status: 'open' }], fields: [field('id', 100, 1), field('status', 100, 3)] }) })
  const client = (await pool.connect()) as ReturnType<typeof fakeClient>
  const { rows } = (await client.query('select id, status from orders')) as { rows: object[] }
  assert.deepEqual(reads(rows[0], 'status'), ['orders.status#1=open'])
  assert.equal(client.sent.filter((sql) => sql.includes('pg_catalog')).length, 1)
})

const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://shop@127.0.0.1:54329/shop'
const reachable = await new Promise<boolean>((done) => {
  const { hostname, port } = new URL(DATABASE_URL)
  const socket = connect(Number(port || 5432), hostname)
  socket.once('connect', () => (socket.destroy(), done(true)))
  socket.once('error', () => done(false))
})

test('reads the real catalog of the test database', { skip: !reachable && !process.env.CI && 'Postgres is not running' }, async () => {
  const pool = pg(new pgModule.Pool({ connectionString: DATABASE_URL, max: 2 }))
  try {
    const sql = `select o.id, o.status, c.full_name as customer, count(i.id)::int as lines
      from orders o join customers c on c.id = o.customer_id left join order_items i on i.order_id = o.id
      where o.id = $1 group by o.id, c.full_name`
    const { rows } = await pool.query(sql, [1042])
    assert.equal(rows[0].status, 'paid')
    assert.deepEqual(reads(rows[0], 'status'), ['orders.status#1042=paid'])
    assert.deepEqual(reads(rows[0], 'customer'), ['customers.full_name#null=Maya Chen'])
    assert.deepEqual(reads(rows[0], 'lines'), ['raw SQL.lines#null=2'])
    const client = await pool.connect()
    try {
      await client.query('begin')
      const { rows: inside } = await client.query('select id, city from customers where id = $1', [7])
      await client.query('rollback')
      assert.deepEqual(reads(inside[0], 'city'), ['customers.city#7=Lisbon'])
    } finally {
      client.release()
    }
  } finally {
    await pool.end()
  }
})
