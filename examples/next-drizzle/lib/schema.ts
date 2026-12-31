import { relations } from 'drizzle-orm'
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core'

export const customers = pgTable('customers', {
  id: serial().primaryKey(),
  name: text().notNull(),
  city: text().notNull(),
})

export const orders = pgTable('orders', {
  id: serial().primaryKey(),
  customerId: integer('customer_id').notNull().references(() => customers.id),
  status: text().notNull(),
  placedAt: timestamp('placed_at').notNull(),
})

export const orderItems = pgTable('order_items', {
  id: serial().primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id),
  product: text().notNull(),
  unitPriceCents: integer('unit_price_cents').notNull(),
  quantity: integer().notNull(),
})

export const customerRelations = relations(customers, ({ many }) => ({
  orders: many(orders),
}))

export const orderRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  items: many(orderItems),
}))

export const itemRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
}))
