import { OrdersTable } from './components/OrdersTable.tsx'
import { StatCards } from './components/StatCards.tsx'
import type { Order, Summary } from './types.ts'
import { useJson } from './useJson.ts'
import { useShoppersOnline } from './useShoppersOnline.ts'

export function App() {
  const orders = useJson<Order[]>('/api/orders')
  const summary = useJson<Summary>('/api/summary')
  const shoppers = useShoppersOnline()

  return (
    <main>
      <header>
        <h1>Orders</h1>
        <p className="hint">Hover over any number or name. Option-click (Alt-click) keeps the panel open.</p>
      </header>
      <StatCards summary={summary} shoppers={shoppers} />
      {orders ? <OrdersTable orders={orders} /> : <p className="loading">Loading orders…</p>}
    </main>
  )
}
