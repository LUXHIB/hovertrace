import { createSchema } from 'graphql-yoga'
import { findOrder } from './orders.ts'

interface Item {
  unitPriceCents: number
  quantity: number
}

export const schema = createSchema({
  typeDefs: /* GraphQL */ `
    type Customer {
      id: ID!
      fullName: String!
      city: String!
    }
    type Item {
      id: ID!
      productName: String!
      quantity: Int!
    }
    type Order {
      id: ID!
      status: String!
      totalCents: Int!
      customer: Customer!
      items: [Item!]!
    }
    type Query {
      order(id: Int!): Order
    }
  `,
  resolvers: {
    Query: {
      order: (_: unknown, { id }: { id: number }) => findOrder(id),
    },
    Order: {
      totalCents: ({ items }: { items: Item[] }) => {
        let total = 0
        for (const item of items) total += item.unitPriceCents * item.quantity
        return total
      },
    },
  },
})
