import { createServerFn } from '@tanstack/react-start'
import { asc, eq } from 'drizzle-orm'
import { db, orders } from './db.ts'

export const listOrders = createServerFn({ method: 'GET' }).handler(async () => {
  const rows = await db.query.orders.findMany({ orderBy: asc(orders.id), with: { customer: true } })
  return rows.map((order) => ({ id: order.id, status: order.status, customer: order.customer.fullName }))
})

export const getOrder = createServerFn({ method: 'GET' })
  .validator((id: number) => id)
  .handler(async ({ data: id }) => {
    const order = await db.query.orders.findFirst({ where: eq(orders.id, id), with: { customer: true, items: true } })
    if (!order) throw new Error('Order not found')
    let totalCents = order.shippingCents
    for (const item of order.items) totalCents += item.unitPriceCents * item.quantity
    return { order, totalCents }
  })
