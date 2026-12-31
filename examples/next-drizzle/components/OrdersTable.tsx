import { formatDay, formatMoney } from '@/lib/format'

interface Order {
  id: number
  status: string
  placedAt: Date
  customer: string
  totalCents: number
}

export function OrdersTable({ orders }: { orders: Order[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Order</th>
          <th>Customer</th>
          <th>Placed</th>
          <th>Status</th>
          <th className="number">Total</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr key={order.id} id={`order-${order.id}`}>
            <td className="muted">#{order.id}</td>
            <td className="customer">{order.customer}</td>
            <td className="placed">{formatDay(order.placedAt)}</td>
            <td>
              <span className={`status ${order.status}`}>{order.status}</span>
            </td>
            <td className="number total">{formatMoney(order.totalCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
