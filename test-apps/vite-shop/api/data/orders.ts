import { eq } from 'drizzle-orm'
import { customers, db, orders } from '../db.ts'

export const findOrder = (id: number) =>
  db.query.orders.findFirst({ where: eq(orders.id, id), with: { customer: true, items: true } })

export const findCustomer = (id: number) => db.query.customers.findFirst({ where: eq(customers.id, id) })
