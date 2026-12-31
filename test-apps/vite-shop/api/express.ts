import { eq } from 'drizzle-orm'
import express from 'express'
import { WebSocketServer } from 'ws'
import { LIVE_ORDER_PATH } from '../src/live.ts'
import { db, orders } from './db.ts'

export const EXPRESS_PORT = Number(process.env.EXPRESS_PORT ?? 4492)
const app = express()

const findOrder = (id: number) => db.query.orders.findFirst({ where: eq(orders.id, id), with: { customer: true, items: true } })

app.get('/api/orders/:id', async (request, response) => {
  const order = await findOrder(Number(request.params.id))
  if (!order) {
    response.status(404).json({ error: 'Order not found' })
    return
  }
  let subtotalCents = 0
  for (const item of order.items) subtotalCents += item.unitPriceCents * item.quantity
  response.json({ status: order.status, customer: order.customer.fullName, subtotalCents })
})

const server = app.listen(EXPRESS_PORT, '127.0.0.1', () => console.log(`Express API on http://127.0.0.1:${EXPRESS_PORT}`))
const sockets = new WebSocketServer({ server, path: LIVE_ORDER_PATH })

async function sendOrder() {
  const order = await findOrder(1042)
  if (!order) return
  const message = JSON.stringify({ type: 'order', data: { status: order.status, items: order.items.length } })
  for (const socket of sockets.clients) socket.send(message)
}

sockets.on('connection', () => void sendOrder())
const timer = setInterval(() => void sendOrder(), 2000)
server.on('close', () => clearInterval(timer))
