import { gql, useQuery } from 'urql'

interface OrderData {
  order: { id: string; status: string; customer: { id: string; fullName: string } }
}

const ORDER = gql`
  query UrqlOrder($id: Int!) {
    order(id: $id) {
      id
      status
      customer {
        id
        fullName
      }
    }
  }
`

export function UrqlOrder() {
  const [{ data }] = useQuery<OrderData>({ query: ORDER, variables: { id: 1043 } })
  if (!data) return <p>Loading the urql order</p>

  return (
    <section>
      <h2>urql</h2>
      <p>
        Order 1043 is <span id="urql-status">{data.order.status}</span>, for <span id="urql-customer">{data.order.customer.fullName}</span>
      </p>
    </section>
  )
}
