import { createExpressMiddleware } from '@trpc/server/adapters/express'
import express from 'express'
import { createYoga } from 'graphql-yoga'
import { schema } from './data/graphql.ts'
import { findOrder } from './data/orders.ts'
import { superjsonRouter, trpcRouter } from './data/trpc.ts'

export const DATA_PORT = Number(process.env.DATA_PORT ?? 4498)
const app = express()
let requests = 0

app.get('/api/basket/:id', async (request, response) => {
  const order = await findOrder(Number(request.params.id))
  if (!order) {
    response.status(404).json({ error: 'Order not found' })
    return
  }
  requests++
  response.json({ ...order, requests, items: order.items.map((item) => ({ ...item, checkedAt: requests })) })
})

app.use('/trpc', createExpressMiddleware({ router: trpcRouter }))
app.use('/trpc-superjson', createExpressMiddleware({ router: superjsonRouter }))
app.use('/graphql', createYoga({ schema, graphqlEndpoint: '/graphql', landingPage: false }))

app.listen(DATA_PORT, '127.0.0.1', () => console.log(`Data API on http://127.0.0.1:${DATA_PORT}`))
