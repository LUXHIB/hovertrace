import { orderTotal } from './pricing'
import { prisma } from './prisma'

export async function getSummary() {
  const [orderCount, sold, orders] = await Promise.all([
    prisma.order.count(),
    prisma.orderItem.aggregate({ _sum: { quantity: true } }),
    prisma.order.findMany({ include: { items: true, customer: true }, orderBy: { placedOn: 'desc' } }),
  ])

  return {
    orderCount,
    itemsSold: sold._sum.quantity ?? 0,
    orders: orders.map((order) => ({
      id: order.id,
      status: order.status,
      customer: { name: order.customer.fullName, city: order.customer.city },
      products: order.items.map((item) => item.productName),
      total: orderTotal(order),
    })),
  }
}

export type SummaryResponse = Awaited<ReturnType<typeof getSummary>>
