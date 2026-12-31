import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSchema, execute, GraphQLSchema, parse } from 'graphql'
import { graphqlSchema } from './graphql.ts'
import { collect } from './objects.ts'
import { track, type DatabaseRead, type Read } from './reads.ts'

const describe = (reads: Read[] | undefined) =>
  (reads ?? []).map((read) => (read.kind === 'database' ? `${read.table}.${read.column}` : read.kind)).sort()

function row<T extends Record<string, unknown>>(table: string, value: T): T {
  return track(value, (column): DatabaseRead[] => [
    { kind: 'database', table, column, operation: null, rowId: String(value.id), value: String(value[column]), code: [] },
  ])
}

const typeDefs = `
  enum Status { PAID OPEN }
  type Customer { id: ID! fullName: String! }
  type Item { id: ID! name: String! quantity: Int! }
  type Order { id: ID! status: Status! customer: Customer! items: [Item!]! count: Int! }
  type Query { order(id: Int!): Order }
`

function createSchema(): GraphQLSchema {
  const schema = buildSchema(typeDefs)
  const fields = schema.getQueryType()!.getFields()
  fields.order!.resolve = (_, { id }: { id: number }) =>
    row('orders', {
      id,
      status: 'PAID',
      customer: row('customers', { id: 7, fullName: 'Maya Chen' }),
      items: [row('order_items', { id: 1, name: 'Desk lamp', quantity: 2 }), row('order_items', { id: 2, name: 'Notebook', quantity: 3 })],
    })
  const order = schema.getType('Order') as unknown as { getFields(): Record<string, { resolve?: (source: never) => unknown }> }
  order.getFields().count!.resolve = (source: { items: { quantity: number }[] }) => source.items.reduce((sum, item) => sum + item.quantity, 0)
  return schema
}

const QUERY = parse(`query ($id: Int!) { order(id: $id) { id state: status customer { fullName } items { name } count } }`)

test('a GraphQL result carries the columns its resolvers read, under response names', async () => {
  const schema = graphqlSchema(createSchema())
  const result = await execute({ schema, document: QUERY, variableValues: { id: 1042 } })
  assert.equal(result.errors, undefined)
  const trace = collect(result)
  assert.deepEqual(describe(trace['data.order.id']), ['orders.id'])
  assert.deepEqual(describe(trace['data.order.state']), ['orders.status'])
  assert.deepEqual(describe(trace['data.order.customer.fullName']), ['customers.fullName'])
  assert.deepEqual(describe(trace['data.order.items[1].name']), ['order_items.name'])
  assert.deepEqual(describe(trace['data.order.count']), ['order_items.quantity', 'order_items.quantity'])
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    data: { order: { id: '1042', state: 'PAID', customer: { fullName: 'Maya Chen' }, items: [{ name: 'Desk lamp' }, { name: 'Notebook' }], count: 5 } },
  })
})

test('a result is only linked to the execution whose values it holds', async () => {
  const schema = graphqlSchema(createSchema())
  await execute({ schema, document: QUERY, variableValues: { id: 1042 } })
  const other = { data: { order: { id: '1042', state: 'OPEN', customer: { fullName: 'Maya Chen' }, items: [], count: 0 } } }
  assert.deepEqual(collect(other), {})
})

test('wrapping a schema twice leaves resolvers working', async () => {
  const schema = graphqlSchema(graphqlSchema(createSchema()))
  const result = await execute({ schema, document: parse('{ order(id: 1) { customer { fullName } } }') })
  assert.deepEqual(describe(collect(result)['data.order.customer.fullName']), ['customers.fullName'])
})
