import { initTRPC } from '@trpc/server'
import superjson from 'superjson'
import { findCustomer, findOrder } from './orders.ts'

const id = (input: unknown) => {
  if (typeof input !== 'number') throw new Error('Expected a number')
  return input
}

const plain = initTRPC.create()

export const trpcRouter = plain.router({
  order: plain.procedure.input(id).query(({ input }) => findOrder(input)),
  customer: plain.procedure.input(id).query(({ input }) => findCustomer(input)),
})

const withSuperjson = initTRPC.create({ transformer: superjson })

export const superjsonRouter = withSuperjson.router({
  order: withSuperjson.procedure.input(id).query(async ({ input }) => {
    const order = await findOrder(input)
    return order && { ...order, loadedAt: new Date(0) }
  }),
})

export type TrpcRouter = typeof trpcRouter
export type SuperjsonRouter = typeof superjsonRouter
