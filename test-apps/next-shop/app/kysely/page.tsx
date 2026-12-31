import { sql } from 'kysely'
import { Money } from '@/components/Money'
import { ShippingCard } from '@/components/ShippingCard'
import { db } from '@/lib/kysely'
import { orderTotal } from '@/lib/pricing'

export const dynamic = 'force-dynamic'

export default async function KyselyPage() {
  const order = await db
    .selectFrom('orders as o')
    .innerJoin('customers as c', 'c.id', 'o.customer_id')
    .select(['o.id', 'o.status', 'o.shipping_cents as shippingCents', 'c.full_name as customer', 'c.city'])
    .where('o.id', '=', 1042)
    .executeTakeFirstOrThrow()
  const items = await db
    .selectFrom('order_items')
    .select(['id', 'unit_price_cents as unitPriceCents', 'quantity'])
    .where('order_id', '=', 1042)
    .orderBy('id')
    .execute()
  const other = await db.selectFrom('customers').selectAll().where('id', '=', 8).executeTakeFirstOrThrow()
  const totals = await db
    .selectFrom('order_items')
    .select((eb) => [eb.fn.sum<string>('order_items.quantity').as('sold')])
    .executeTakeFirstOrThrow()
  const counted = await db.selectFrom('orders').select((eb) => eb.fn.countAll<string>().as('orders')).executeTakeFirstOrThrow()
  const raw = await sql<{ city: string }>`select city from customers where id = 7`.execute(db)
  const status = await db.transaction().execute(async (trx) => {
    const row = await trx.selectFrom('orders').select('status').where('id', '=', 1044).executeTakeFirst()
    return row?.status
  })

  return (
    <main>
      <h1>Read with Kysely</h1>
      <div className="split">
        <dl className="card rows">
          <dt>Order total</dt>
          <dd id="kysely-total">
            <Money cents={orderTotal({ items, shippingCents: order.shippingCents })} />
          </dd>
          <dt>Joined customer</dt>
          <dd id="kysely-joined">{order.customer}</dd>
          <dt>Every column</dt>
          <dd id="kysely-all">{other.full_name}</dd>
          <dt>Items sold</dt>
          <dd id="kysely-sum">{totals.sold}</dd>
          <dt>Order count</dt>
          <dd id="kysely-count">{counted.orders}</dd>
          <dt>Raw SQL</dt>
          <dd id="kysely-raw">{raw.rows[0]?.city}</dd>
          <dt>Read in a transaction</dt>
          <dd id="kysely-transaction">{status}</dd>
        </dl>
        <ShippingCard city={order.city} order={{ status: order.status, shippingCents: order.shippingCents }} />
      </div>
    </main>
  )
}
