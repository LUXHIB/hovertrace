import { eq } from 'drizzle-orm'
import { data, Link } from 'react-router'
import { db, orders } from '../db.server.ts'
import { money } from '../money.ts'
import type { Route } from './+types/order'

export async function loader({ params }: Route.LoaderArgs) {
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, Number(params.id)),
    with: { customer: true, items: true },
  })
  if (!order) throw data('Order not found', { status: 404 })
  let totalCents = order.shippingCents
  for (const item of order.items) totalCents += item.unitPriceCents * item.quantity
  return { order, totalCents }
}

export default function Order({ loaderData }: Route.ComponentProps) {
  const { order, totalCents } = loaderData
  return (
    <main>
      <Link to="/">All orders</Link>
      <h1>Order {order.id}</h1>
      <p id="customer">{order.customer.fullName}</p>
      <p id="city">{order.customer.city}</p>
      <p id="status">{order.status}</p>
      <ul>
        {order.items.map((item, index) => (
          <li key={item.id} id={`item-${index + 1}`}>
            <span className="name">{item.productName}</span> <span className="quantity">{item.quantity}</span>{' '}
            <span className="money">{money(item.unitPriceCents * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <p id="shipping">{money(order.shippingCents)}</p>
      <p id="total">{money(totalCents)}</p>
    </main>
  )
}
