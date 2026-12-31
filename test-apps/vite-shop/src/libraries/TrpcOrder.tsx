import { useQuery } from '@tanstack/react-query'
import { trpc, trpcSuperjson } from './clients.ts'

export function TrpcOrder() {
  const order = useQuery(trpc.order.queryOptions(1042))
  const customer = useQuery(trpc.customer.queryOptions(7))
  const other = useQuery(trpcSuperjson.order.queryOptions(1043))
  if (!order.data || !customer.data || !other.data) return <p>Loading the tRPC order</p>
  const [item] = order.data.items

  return (
    <section>
      <h2>tRPC</h2>
      <p>
        Status <span id="trpc-status">{order.data.status}</span>, first item <span id="trpc-item">{item?.productName}</span>
      </p>
      <p>
        Customer <span id="trpc-customer">{customer.data.fullName}</span> in <span id="trpc-city">{customer.data.city}</span>
      </p>
      <p>
        With superjson, order 1043 is <span id="trpc-superjson-status">{other.data.status}</span> for{' '}
        <span id="trpc-superjson-customer">{other.data.customer.fullName}</span>, loaded{' '}
        <span id="trpc-superjson-date">{other.data.loadedAt.getUTCFullYear()}</span>
      </p>
    </section>
  )
}
