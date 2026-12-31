import { formatMoney } from '../format.ts'
import type { Shoppers, Summary } from '../types.ts'

interface Props {
  summary: Summary | undefined
  shoppers: Shoppers | undefined
}

export function StatCards({ summary, shoppers }: Props) {
  return (
    <section className="stats">
      <article>
        <h2>Orders</h2>
        <p id="order-count">{summary ? summary.orderCount : '…'}</p>
      </article>
      <article>
        <h2>Revenue</h2>
        <p id="revenue">{summary ? formatMoney(summary.revenueCents) : '…'}</p>
      </article>
      <article>
        <h2>Items sold</h2>
        <p id="items-sold">{summary ? summary.itemsSold : '…'}</p>
      </article>
      <article>
        <h2>Shoppers online</h2>
        <p id="shoppers">
          <span className="live-dot" />
          {shoppers ? shoppers.online : '…'}
        </p>
      </article>
    </section>
  )
}
