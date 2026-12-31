import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

if (!process.env.DATABASE_URL) process.loadEnvFile()

interface Database {
  customers: { id: number; full_name: string; city: string }
  orders: { id: number; customer_id: number; placed_on: Date; status: string; discount_percent: number; shipping_cents: number }
  order_items: { id: number; order_id: number; product_name: string; unit_price_cents: number; quantity: number }
}

export const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) }),
})
