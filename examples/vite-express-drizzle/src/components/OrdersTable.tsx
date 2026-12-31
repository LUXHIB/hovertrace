import { useState } from 'react'
import { formatDay, formatMoney } from '../format.ts'
import type { Order } from '../types.ts'
import { StatusTabs } from './StatusTabs.tsx'

export function OrdersTable({ orders }: { orders: Order[] }) {
  const [status, setStatus] = useState('all')
  const shown = status === 'all' ? orders : orders.filter((order) => order.status === status)

  let shownCents = 0
  for (const order of shown) shownCents += order.totalCents

  return (
    <section>
      <StatusTabs value={status} onChange={setStatus} />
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
          {shown.map((order) => (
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
        <tfoot>
          <tr>
            <td colSpan={4}>Total shown</td>
            <td className="number" id="shown-total">
              {formatMoney(shownCents)}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  )
}
