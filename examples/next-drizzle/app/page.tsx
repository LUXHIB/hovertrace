import { connection } from 'next/server'
import { OrdersTable } from '@/components/OrdersTable'
import { TopProducts } from '@/components/TopProducts'
import { formatMoney } from '@/lib/format'
import { getOrders, getSummary } from '@/lib/orders'

export default async function Page() {
  await connection()
  const [summary, orders] = await Promise.all([getSummary(), getOrders()])

  return (
    <main>
      <header>
        <h1>Orders</h1>
        <p className="hint">Hover over any number or name. Option-click (Alt-click) keeps the panel open.</p>
      </header>
      <section className="stats">
        <article>
          <h2>Orders</h2>
          <p id="order-count">{summary.orderCount}</p>
        </article>
        <article>
          <h2>Revenue</h2>
          <p id="revenue">{formatMoney(summary.revenueCents)}</p>
        </article>
      </section>
      <div className="columns">
        <OrdersTable orders={orders} />
        <TopProducts />
      </div>
    </main>
  )
}
