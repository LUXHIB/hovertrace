import { serve } from '@hono/node-server'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { integer, pgTable, text } from 'drizzle-orm/pg-core'
import { Hono } from 'hono'
import { cors } from 'hono/cors'

const customers = pgTable('customers', {
  id: integer().primaryKey(),
  fullName: text('full_name').notNull(),
  city: text().notNull(),
})

const db = drizzle(process.env.DATABASE_URL ?? 'postgresql://shop@127.0.0.1:54329/shop')
const app = new Hono()

app.use('/customers/*', cors({ origin: (origin) => origin }))
app.get('/customers/:id', async (context) => {
  const [customer] = await db.select().from(customers).where(eq(customers.id, Number(context.req.param('id'))))
  if (!customer) return context.json({ error: 'Customer not found' }, 404)
  return context.json({ name: customer.fullName, shipsTo: customer.city.toUpperCase() })
})

serve({ fetch: app.fetch, hostname: '127.0.0.1', port: Number(process.env.HONO_PORT ?? 4493) }, ({ port }) => console.log(`Hono API on http://127.0.0.1:${port}`))
