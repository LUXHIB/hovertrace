import { createServer } from 'node:http'
import { eq, sql } from 'drizzle-orm'
import express from 'express'
import { WebSocketServer } from 'ws'
import { db } from './db.ts'
import { customers, orderItems, orders } from './schema.ts'

const PORT = Number(process.env.API_PORT ?? 5111)
const app = express()

app.get('/api/orders', async (_request, response) => {
  const rows = await db
    .select({ id: orders.id, status: orders.status, placedAt: orders.placedAt, customer: customers.name })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .orderBy(orders.id)
  const items = await db.select().from(orderItems)

  const result = rows.map((order) => {
    let totalCents = 0
    for (const item of items.filter((item) => item.orderId === order.id)) {
      totalCents += item.unitPriceCents * item.quantity
    }
    return { ...order, totalCents }
  })
  response.json(result)
})

app.get('/api/summary', async (_request, response) => {
  const orderCount = await db.$count(orders)
  const [totals] = await db
    .select({
      revenueCents: sql<number>`sum(${orderItems.unitPriceCents} * ${orderItems.quantity})`.mapWith(Number),
      itemsSold: sql<number>`sum(${orderItems.quantity})`.mapWith(Number),
    })
    .from(orderItems)
  response.json({ orderCount, revenueCents: totals!.revenueCents, itemsSold: totals!.itemsSold })
})

const server = createServer(app)
const sockets = new WebSocketServer({ server, path: '/api/live' })
let shoppersOnline = 12

setInterval(() => {
  shoppersOnline = Math.max(3, shoppersOnline + Math.round((Math.random() - 0.5) * 4))
  const message = JSON.stringify({ type: 'shoppers', data: { online: shoppersOnline } })
  for (const socket of sockets.clients) socket.send(message)
}, 1500)

sockets.on('connection', (socket) => {
  socket.send(JSON.stringify({ type: 'shoppers', data: { online: shoppersOnline } }))
})

server.listen(PORT, '127.0.0.1', () => console.log(`API on http://127.0.0.1:${PORT}`))
