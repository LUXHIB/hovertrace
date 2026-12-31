import { desc, sql } from 'drizzle-orm'
import { getDb } from './db'
import { orderItems, orders } from './schema'

export async function getSummary() {
  const db = await getDb()
  const orderCount = await db.$count(orders)
  const [totals] = await db
    .select({ revenueCents: sql<number>`sum(${orderItems.unitPriceCents} * ${orderItems.quantity})`.mapWith(Number) })
    .from(orderItems)
  return { orderCount, revenueCents: totals!.revenueCents }
}

export async function getOrders() {
  const db = await getDb()
  const rows = await db.query.orders.findMany({
    with: { customer: true, items: true },
    orderBy: desc(orders.placedAt),
  })
  return rows.map((order) => {
    let totalCents = 0
    for (const item of order.items) totalCents += item.unitPriceCents * item.quantity
    return {
      id: order.id,
      status: order.status,
      placedAt: order.placedAt,
      customer: order.customer.name,
      totalCents,
    }
  })
}
