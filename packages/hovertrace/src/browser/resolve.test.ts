import assert from 'node:assert/strict'
import test from 'node:test'
import { messageServer, parse, rememberMessage, stringify } from '../tracing/json.ts'
import { object, property } from '../tracing/objects.ts'
import { box, track, type DatabaseRead } from '../tracing/reads.ts'
import { save } from '../tracing/store.ts'
import { resolveOrigins } from './resolve.ts'

test('a live message links to the trace its server saved', async () => {
  const order = track({ id: 1042, status: 'paid' }, (column): DatabaseRead[] => [
    { kind: 'database', table: 'orders', column, operation: null, rowId: '1042', value: 'paid', code: [] },
  ])
  const origins = {}
  const data = object(origins, { status: property(origins, 'status', () => order.status, undefined) })
  const text = stringify({ type: 'order', data })

  const url = new URL('ws://127.0.0.1:5160/live')
  rememberMessage(text, url.href, 1, messageServer(url, 'http://127.0.0.1:5161'))
  const received = parse(text) as { data: { status: string } }
  const { reads } = box(() => received.data.status, undefined)
  assert.deepEqual(reads.map((read) => read.kind === 'message' && read.origin), ['http://127.0.0.1:5160'])

  const found = await resolveOrigins(save(reads))
  assert.deepEqual(found.messages.map(({ path }) => path), ['data.status'])
  assert.deepEqual(found.database.map(({ table, column }) => `${table}.${column}`), ['orders.status'])
})

test('a page only asks its own server or one on this machine for message traces', () => {
  const page = 'https://shop.example'
  assert.deepEqual(messageServer(new URL('wss://shop.example/live'), page), {})
  assert.deepEqual(messageServer(new URL('https://shop.example/events'), page), {})
  assert.deepEqual(messageServer(new URL('ws://localhost:4480/prices'), page), { origin: 'http://localhost:4480' })
  assert.equal(messageServer(new URL('wss://quotes.example/live'), page), undefined)
})
