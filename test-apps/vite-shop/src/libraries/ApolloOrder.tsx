import { gql } from '@apollo/client'
import { useQuery } from '@apollo/client/react'
import { formatMoney } from '../format.ts'

interface OrderData {
  order: {
    id: string
    status: string
    totalCents: number
    customer: { id: string; fullName: string }
    items: { id: string; productName: string; quantity: number }[]
  }
}

interface CityData {
  order: { id: string; customer: { id: string; city: string } }
}

const ORDER = gql`
  query Order($id: Int!) {
    order(id: $id) {
      id
      status
      totalCents
      customer {
        id
        fullName
      }
      items {
        id
        productName
        quantity
      }
    }
  }
`

const CITY = gql`
  query OrderCity($id: Int!) {
    order(id: $id) {
      id
      customer {
        id
        city
      }
    }
  }
`

export function ApolloOrder() {
  const { data } = useQuery<OrderData>(ORDER, { variables: { id: 1042 } })
  const city = useQuery<CityData>(CITY, { variables: { id: 1042 } })
  if (!data || !city.data) return <p>Loading the Apollo order</p>
  const [item] = data.order.items

  return (
    <section>
      <h2>Apollo Client</h2>
      <p>
        Status <span id="apollo-status">{data.order.status}</span>, for <span id="apollo-customer">{data.order.customer.fullName}</span> in{' '}
        <span id="apollo-city">{city.data.order.customer.city}</span>
      </p>
      <p>
        First item <span id="apollo-item">{item?.productName}</span>, total <span id="apollo-total">{formatMoney(data.order.totalCents)}</span>
      </p>
    </section>
  )
}
