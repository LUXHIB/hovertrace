import { createFileRoute, Link } from '@tanstack/react-router'
import { money } from '../money.ts'
import { getOrder } from '../server/orders.ts'

export const Route = createFileRoute('/orders/$id')({
  loader: ({ params }) => getOrder({ data: Number(params.id) }),
  component: Order,
})

function Order() {
  const { order, totalCents } = Route.useLoaderData()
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
