import { formatMoney } from './format.ts'
import { useJson } from './useJson.ts'

interface Order {
  status: string
  customer: string
  subtotalCents: number
}

interface Customer {
  name: string
  shipsTo: string
}

export function ApiOrder() {
  const order = useJson<Order>('/api/orders/1042')
  const customer = useJson<Customer>(`http://127.0.0.1:${import.meta.env.VITE_HONO_PORT ?? 4493}/customers/7`)
  if (!order || !customer) return <p>Loading the order</p>

  return (
    <section>
      <h2>Order 1042</h2>
      <p>
        Status <span id="api-status">{order.status}</span>, for <span id="api-customer">{order.customer}</span>
      </p>
      <p>
        Subtotal <span id="api-subtotal">{formatMoney(order.subtotalCents)}</span>
      </p>
      <p>
        Ships to <span id="hono-name">{customer.name}</span> in <span id="hono-city">{customer.shipsTo}</span>
      </p>
    </section>
  )
}
