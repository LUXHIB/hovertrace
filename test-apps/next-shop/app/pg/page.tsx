import { Money } from '@/components/Money'
import { ShippingCard } from '@/components/ShippingCard'
import { pool } from '@/lib/pg'
import { orderTotal } from '@/lib/pricing'

export const dynamic = 'force-dynamic'

interface OrderRow {
  id: number
  status: string
  shippingCents: number
  customer: string
  city: string
}

async function readInTransaction(id: number): Promise<string | undefined> {
  const client = await pool.connect()
  try {
    await client.query('begin read only')
    const { rows } = await client.query<{ status: string }>('select status from orders where id = $1', [id])
    await client.query('commit')
    return rows[0]?.status
  } finally {
    client.release()
  }
}

export default async function PgPage() {
  const { rows: orders } = await pool.query<OrderRow>(
    `select o.id, o.status, o.shipping_cents as "shippingCents", c.full_name as customer, c.city
     from orders o join customers c on c.id = o.customer_id where o.id = $1`,
    [1042],
  )
  const order = orders[0]!
  const { rows: items } = await pool.query<{ unitPriceCents: number; quantity: number }>(
    'select unit_price_cents as "unitPriceCents", quantity from order_items where order_id = $1 order by id',
    [1042],
  )
  const { rows: counts } = await pool.query<{ orders: number }>('select count(*)::int as orders from orders')
  const status = await readInTransaction(1044)

  return (
    <main>
      <h1>Read with pg</h1>
      <div className="split">
        <dl className="card rows">
          <dt>Order total</dt>
          <dd id="pg-total">
            <Money cents={orderTotal({ items, shippingCents: order.shippingCents })} />
          </dd>
          <dt>Joined customer</dt>
          <dd id="pg-customer">{order.customer}</dd>
          <dt>Order count</dt>
          <dd id="pg-count">{counts[0]?.orders}</dd>
          <dt>Read in a transaction</dt>
          <dd id="pg-transaction">{status}</dd>
        </dl>
        <ShippingCard city={order.city} order={{ status: order.status, shippingCents: order.shippingCents }} />
      </div>
    </main>
  )
}
