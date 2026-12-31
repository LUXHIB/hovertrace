import { asc } from 'drizzle-orm'
import { Link, useLoaderData } from 'react-router'
import { db, orders } from '../db.server.ts'

export async function loader() {
  const rows = await db.query.orders.findMany({ orderBy: asc(orders.id), with: { customer: true } })
  return { orders: rows.map((order) => ({ id: order.id, status: order.status, customer: order.customer.fullName })) }
}

export default function Home() {
  const { orders } = useLoaderData<typeof loader>()
  return (
    <main>
      <h1>Orders</h1>
      <ul>
        {orders.map((order) => (
          <li key={order.id} id={`row-${order.id}`}>
            <Link to={`/orders/${order.id}`}>Order {order.id}</Link> <span className="customer">{order.customer}</span>{' '}
            <span className="status">{order.status}</span>
          </li>
        ))}
      </ul>
    </main>
  )
}
