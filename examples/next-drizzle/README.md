# Hovertrace example: Next.js + Drizzle

A small orders page in Next.js 16 (App Router, Turbopack). It reads an embedded Postgres ([PGlite](https://pglite.dev)) through Drizzle, in a server component and in an API route. No database server, Docker or accounts needed.

## Run it

Node 22 or later.

```sh
pnpm install   # or npm install
pnpm dev       # or npm run dev
```

Open http://127.0.0.1:5112. The first start creates the database in `./data` and fills it with sample orders. Delete that folder to start over.

## What to hover over

Hover over a value to open the panel. Option-click (Alt-click) keeps it open, Escape closes it.

| Value | Rendered by | The panel shows |
|---|---|---|
| Orders | Server component | `count(orders)` |
| Revenue | Server component | `order_items.unit_price_cents` and `order_items.quantity`, from a SQL `sum` |
| Customer | Server component | `customers.name` and the row, from a relational query (`with: { customer: true }`) |
| Status, Placed | Server component | `orders.status`, `orders.placed_at` |
| Total | Server component | The `order_items` rows it added up, and the line in `lib/orders.ts` that did it |
| Top products: name and units | Client component, fetched from `/api/top-products` | `order_items.product` and `sum(order_items.quantity)`, and the request it arrived through |

## What made it work

`npx hovertrace init` made all three changes:

- `next.config.ts`: `export default withHovertrace(nextConfig)`
- `app/api/hovertrace/[id]/route.ts`: `export { GET } from "hovertrace/route"`, which the panel reads traces from
- `app/layout.tsx`: `<Inspector />` at the end of `<body>`

Nothing in `lib/`, `components/` or the page mentions Hovertrace. It finds the `drizzle()` call in `lib/db.ts` and follows values from there. Production builds leave it out, and the trace route returns 404.

`serverExternalPackages: ['@electric-sql/pglite']` in `next.config.ts` is for PGlite, not Hovertrace.

## Check it

```sh
pnpm test         # starts next dev and hovers over each value in Chrome
pnpm test:build   # builds for production and checks no tracing reached the browser files
```

The tests use Chrome through `playwright-core`, so Chrome must be installed.
