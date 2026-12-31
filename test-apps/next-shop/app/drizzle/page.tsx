import { eq, sql, sum } from 'drizzle-orm'
import { notFound } from 'next/navigation'
import { Money } from '@/components/Money'
import { ShippingCard } from '@/components/ShippingCard'
import { customers, db, orderItems, orders } from '@/lib/drizzle'
import { orderTotal } from '@/lib/pricing'

export const dynamic = 'force-dynamic'

export default async function DrizzlePage() {
  const order = await db.query.orders.findFirst({ where: eq(orders.id, 1042), with: { customer: true, items: true } })
  if (!order) notFound()

  const [joined] = await db
    .select()
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .where(eq(orders.id, 1043))
  const [sold] = await db.select({ quantity: sum(orderItems.quantity) }).from(orderItems)
  const orderCount = await db.$count(orders)
  const raw = await db.execute<{ city: string }>(sql`select city from customers where id = 7`)
  const status = await db.transaction(async (tx) => {
    const [row] = await tx.select({ status: orders.status }).from(orders).where(eq(orders.id, 1044))
    return row?.status
  })

  return (
    <main>
      <h1>Read with Drizzle</h1>
      <div className="split">
        <dl className="card rows">
          <dt>Order total</dt>
          <dd id="drizzle-total">
            <Money cents={orderTotal(order)} />
          </dd>
          <dt>Related customer</dt>
          <dd id="drizzle-related">{order.customer.fullName}</dd>
          <dt>Joined customer</dt>
          <dd id="drizzle-joined">{joined?.customers.fullName}</dd>
          <dt>Items sold</dt>
          <dd id="drizzle-sum">{sold?.quantity}</dd>
          <dt>Order count</dt>
          <dd id="drizzle-count">{orderCount}</dd>
          <dt>Raw SQL</dt>
          <dd id="drizzle-raw">{raw.rows[0]?.city}</dd>
          <dt>Read in a transaction</dt>
          <dd id="drizzle-transaction">{status}</dd>
        </dl>
        <ShippingCard city={order.customer.city} order={{ status: order.status, shippingCents: order.shippingCents }} />
      </div>
    </main>
  )
}
