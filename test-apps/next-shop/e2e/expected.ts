export type Expected = Record<string, string[]>

const line = ['order_items.quantity', 'order_items.unit_price_cents']
const total = [...line, 'orders.shipping_cents']

export const pages: Record<string, Expected> = {
  '/orders/1042': {
    h1: ['orders.id'],
    '#placed': ['customers.full_name', 'orders.placed_on'],
    '#item-1 .name': ['order_items.product_name'],
    '#item-1 .quantity': ['order_items.quantity'],
    '#item-1 .money': line,
    '#item-2 .name': ['order_items.product_name'],
    '#item-2 .quantity': ['order_items.quantity'],
    '#item-2 .money': line,
    '#discount': ['orders.discount_percent'],
    '#total .money': total,
    '#ship-city': ['customers.city'],
    '#ship-cost': ['orders.shipping_cents'],
    '#ship-status': ['orders.status'],
  },
  '/': {
    '#order-count': ['count(orders)'],
    '#items-sold': ['sum(order_items.quantity)'],
    '#open-count': ['orders.status'],
    '#paid-count': ['orders.status'],
    '#open-value': [...total, 'orders.status'],
    '#order-rows': ['orders: number of rows returned'],
    '#largest': total,
    ...Object.fromEntries(
      [1042, 1043, 1044].flatMap((id) => [
        [`#row-${id} a`, ['orders.id']],
        [`#row-${id} .customer`, ['customers.city', 'customers.full_name']],
        [`#row-${id} .money`, total],
      ]),
    ),
  },
  '/limits': {
    '#async-number': total,
    '#raw-sql': ['raw SQL.city'],
    '#transaction': ['orders.status'],
    '#json-copy': ['orders.status'],
    '#state-number span': ['count(orders)'],
  },
  '/drizzle': {
    '#drizzle-total .money': total,
    '#drizzle-related': ['customers.full_name'],
    '#drizzle-joined': ['customers.full_name'],
    '#drizzle-sum': ['sum(order_items.quantity)'],
    '#drizzle-count': ['count(orders)'],
    '#drizzle-raw': ['raw SQL.city'],
    '#drizzle-transaction': ['orders.status'],
    '#ship-city': ['customers.city'],
    '#ship-cost': ['orders.shipping_cents'],
    '#ship-status': ['orders.status'],
  },
  '/live': {
    '#live-1 .name': ['order_items.product_name'],
    '#live-1 .quantity': ['order_items.quantity'],
    '#live-1 .price': [],
    '#live-1 .change': [],
    '#live-2 .name': ['order_items.product_name'],
    '#live-2 .quantity': ['order_items.quantity'],
    '#live-2 .price': [],
    '#live-2 .change': [],
    '#live-total': ['order_items.product_name', 'order_items.quantity'],
  },
}
