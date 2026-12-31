import type { PGlite } from '@electric-sql/pglite'

const CUSTOMERS = [
  ['Ada Lovelace', 'London'],
  ['Grace Hopper', 'New York'],
  ['Katherine Johnson', 'Hampton'],
  ['Alan Turing', 'Manchester'],
]

const ORDERS: [customer: number, status: string, daysAgo: number, items: [string, number, number][]][] = [
  [1, 'shipped', 6, [['Desk lamp', 4500, 1], ['Dot grid notebook', 1200, 3]]],
  [2, 'paid', 4, [['Mechanical keyboard', 12900, 1]]],
  [3, 'packing', 2, [['Monitor arm', 8900, 1], ['Cable ties', 400, 5]]],
  [1, 'paid', 1, [['Fountain pen', 3800, 2]]],
  [4, 'pending', 0, [['Standing desk', 49900, 1], ['Desk mat', 2500, 1]]],
]

export async function seed(client: PGlite) {
  await client.exec(`
    create table if not exists customers (
      id serial primary key,
      name text not null,
      city text not null
    );
    create table if not exists orders (
      id serial primary key,
      customer_id integer not null references customers(id),
      status text not null,
      placed_at timestamp not null
    );
    create table if not exists order_items (
      id serial primary key,
      order_id integer not null references orders(id),
      product text not null,
      unit_price_cents integer not null,
      quantity integer not null
    );
  `)
  const { rows } = await client.query<{ count: number }>('select count(*)::int as count from customers')
  if (rows[0]!.count > 0) return

  await client.transaction(async (tx) => {
    for (const [name, city] of CUSTOMERS) {
      await tx.query('insert into customers (name, city) values ($1, $2)', [name, city])
    }
    for (const [customer, status, daysAgo, items] of ORDERS) {
      const placedAt = new Date(Date.now() - daysAgo * 86_400_000)
      const order = await tx.query<{ id: number }>(
        'insert into orders (customer_id, status, placed_at) values ($1, $2, $3) returning id',
        [customer, status, placedAt],
      )
      for (const [product, unitPriceCents, quantity] of items) {
        await tx.query(
          'insert into order_items (order_id, product, unit_price_cents, quantity) values ($1, $2, $3, $4)',
          [order.rows[0]!.id, product, unitPriceCents, quantity],
        )
      }
    }
  })
  console.log('Seeded the database in ./data')
}
