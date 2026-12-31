import { desc, sql } from 'drizzle-orm'
import { getDb } from '@/lib/db'
import { orderItems } from '@/lib/schema'

export async function GET() {
  const db = await getDb()
  const unitsSold = sql<number>`sum(${orderItems.quantity})`.mapWith(Number)
  const products = await db
    .select({ product: orderItems.product, unitsSold })
    .from(orderItems)
    .groupBy(orderItems.product)
    .orderBy(desc(unitsSold), orderItems.product)
    .limit(5)
  return Response.json(products)
}
