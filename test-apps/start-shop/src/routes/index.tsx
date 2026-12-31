import { createFileRoute, Link } from '@tanstack/react-router'
import { listOrders } from '../server/orders.ts'

export const Route = createFileRoute('/')({
  loader: () => listOrders(),
  component: Home,
})

function Home() {
  const orders = Route.useLoaderData()
  return (
    <main>
      <h1>Orders</h1>
      <ul>
        {orders.map((order) => (
          <li key={order.id} id={`row-${order.id}`}>
            <Link to="/orders/$id" params={{ id: String(order.id) }}>
              Order {order.id}
            </Link>{' '}
            <span className="customer">{order.customer}</span> <span className="status">{order.status}</span>
          </li>
        ))}
      </ul>
    </main>
  )
}
