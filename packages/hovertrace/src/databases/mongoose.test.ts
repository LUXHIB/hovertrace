import assert from 'node:assert/strict'
import { connect as connectSocket } from 'node:net'
import { after, before, test } from 'node:test'
import mongooseModule, { Schema, Types } from 'mongoose'
import { mongoose } from './mongoose.ts'
import { settled } from '../tracing/promises.ts'
import { box, getArrayReads, getLookup, type Read } from '../tracing/reads.ts'

const url = new URL(process.env.MONGODB_URL ?? 'mongodb://127.0.0.1:27017')
url.pathname = '/hovertrace-test'
const MONGODB_URL = url.href
const reachable = await new Promise<boolean>((done) => {
  const { hostname, port } = new URL(MONGODB_URL)
  const socket = connectSocket(Number(port || 27017), hostname)
  socket.once('connect', () => (socket.destroy(), done(true)))
  socket.once('error', () => done(false))
})
const skip = !reachable && !process.env.CI && 'MongoDB is not running'

const describe = (reads: Read[] | undefined) =>
  (reads ?? []).map((read) => {
    if (read.kind !== 'database') return ''
    const field = [read.table, read.column].filter(Boolean).join('.')
    return `${read.operation ? `${read.operation}(${field})` : field}#${read.rowId}=${read.value}`
  })
const reads = (row: unknown, key: string) => describe(getLookup(row)?.(key))
const readsOf = (evaluate: () => unknown) => describe(box(evaluate, undefined).reads)

const connection = mongooseModule.createConnection()
const customerId = new Types.ObjectId('64b000000000000000000007')
const orderId = new Types.ObjectId('64b000000000000000001042')

const Customer = mongoose(
  connection.model('Customer', new Schema({ fullName: { type: String, alias: 'name' }, city: String, address: { street: String } }), 'customers'),
)
const Order = mongoose(
  connection.model(
    'Order',
    new Schema({
      customer: { type: Schema.Types.ObjectId, ref: 'Customer' },
      status: String,
      items: [new Schema({ product: String, quantity: Number })],
    }),
    'orders',
  ),
)

before(async () => {
  if (skip) return
  await connection.openUri(MONGODB_URL, { serverSelectionTimeoutMS: 2000 })
  await connection.db!.dropDatabase()
  await Customer.create({ _id: customerId, fullName: 'Maya Chen', city: 'Lisbon', address: { street: 'Rua Augusta' } })
  await Order.create({ _id: orderId, customer: customerId, status: 'paid', items: [{ product: 'Desk lamp', quantity: 2 }, { product: 'Notebook', quantity: 3 }] })
  await Order.create({ customer: customerId, status: 'open', items: [{ product: 'Desk mat', quantity: 1 }] })
})

after(async () => {
  if (!skip) await connection.db!.dropDatabase()
  await connection.close()
})

test('labels lean documents with the collection, field and _id', { skip }, async () => {
  const rows = await Order.find().sort({ status: -1 }).lean()
  assert.equal(rows[0]!.status, 'paid')
  assert.deepEqual(reads(rows[0], 'status'), [`orders.status#${orderId}=paid`])
  assert.deepEqual(reads(rows[0]!.items[0], 'quantity'), [`orders.items.quantity#${orderId}=2`])
  assert.deepEqual(describe(getArrayReads(rows)), ['rows(orders)#null=2'])
  const customer = await Customer.findById(customerId).lean()
  assert.deepEqual(reads(customer!.address, 'street'), [`customers.address.street#${customerId}=Rua Augusta`])
  assert.deepEqual(reads(customer, '_id'), [`customers._id#${customerId}=${customerId}`])
})

test('labels hydrated documents, aliases and subdocuments', { skip }, async () => {
  const customer = await Customer.findOne({ city: 'Lisbon' })
  assert.deepEqual(readsOf(() => customer!.fullName), [`customers.fullName#${customerId}=Maya Chen`])
  assert.deepEqual(readsOf(() => (customer as unknown as { name: string }).name), [`customers.fullName#${customerId}=Maya Chen`])
  assert.deepEqual(readsOf(() => customer!.id), [`customers._id#${customerId}=${customerId}`])
  const order = await Order.findById(orderId)
  assert.deepEqual(readsOf(() => order!.items[1]!.product), [`orders.items.product#${orderId}=Notebook`])
  assert.ok(order instanceof Order)
  order!.status = 'shipped'
  assert.deepEqual(readsOf(() => order!.status), [])
  assert.equal(order!.isModified('status'), true)
})

test('follows populated documents into their own collection', { skip }, async () => {
  const lean = await Order.findById(orderId).populate('customer').lean()
  const customer = lean!.customer as unknown as { fullName: string }
  assert.deepEqual(reads(customer, 'fullName'), [`customers.fullName#${customerId}=Maya Chen`])
  const hydrated = await Order.findById(orderId).populate<{ customer: { fullName: string } }>('customer')
  assert.deepEqual(readsOf(() => hydrated!.customer.fullName), [`customers.fullName#${customerId}=Maya Chen`])
  const plain = await Order.findById(orderId).lean()
  assert.deepEqual(reads(plain, 'customer'), [`orders.customer#${orderId}=${customerId}`])
})

test('labels counts and $group totals with a known source field', { skip }, async () => {
  const count = Order.countDocuments({ status: 'open' })
  assert.deepEqual(describe(settled(count)), ['count(orders)#null=null'])
  assert.equal(await count, 1)
  const totals = await Order.aggregate<{ _id: string; quantity: number; orders: number; mixed: number }>([
    { $match: {} },
    { $group: { _id: '$status', quantity: { $sum: '$items.quantity' }, orders: { $sum: 1 }, mixed: { $sum: { $multiply: [1, 2] } } } },
    { $sort: { _id: 1 } },
  ])
  assert.deepEqual(reads(totals[0], '_id'), ['orders.status#null=open'])
  assert.deepEqual(reads(totals[0], 'quantity'), [`sum(orders.items.quantity)#null=${totals[0]!.quantity}`])
  assert.deepEqual(reads(totals[0], 'orders'), ['count(orders)#null=1'])
  assert.deepEqual(reads(totals[0], 'mixed'), [])
  const reshaped = await Order.aggregate([{ $unwind: '$items' }, { $group: { _id: null, quantity: { $sum: '$items.quantity' } } }])
  assert.deepEqual(reads(reshaped[0], 'quantity'), [])
})

test('leaves values that are not models alone', () => {
  const other = { find: () => 1 }
  assert.equal(mongoose(other), other)
  assert.equal(mongoose(null), null)
})
