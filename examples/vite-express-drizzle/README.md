# Hovertrace example: Vite + Express + Drizzle

A small orders dashboard. The page is Vite and React, the data comes from a separate Express API that reads an embedded Postgres ([PGlite](https://pglite.dev)) through Drizzle. No database server, Docker or accounts needed.

## Run it

Node 22.12 or later.

```sh
pnpm install   # or npm install
pnpm dev       # or npm run dev
```

Open http://127.0.0.1:5110. The first start creates the database in `./data` and fills it with sample orders. Delete that folder to start over.

`pnpm dev` starts two processes: Vite on port 5110 and the API on port 5111. Vite forwards `/api` (and the WebSocket at `/api/live`) to the API.

## What to hover over

Hover over a value to open the panel. Option-click (Alt-click) keeps it open, Escape closes it.

| Value | The panel shows |
|---|---|
| Orders | `count(orders)`, read by `db.$count(orders)` in `server/index.ts` |
| Revenue | `order_items.unit_price_cents` and `order_items.quantity`, from a SQL `sum` |
| Items sold | `sum(order_items.quantity)` |
| Shoppers online | The live WebSocket message it came from (`data.online`), updating as you hover |
| Customer | `customers.name`, from the join in `/api/orders` |
| Status, Placed | `orders.status`, `orders.placed_at` and the row |
| Total (each row) | The `order_items` rows it added up, and the line `totalCents += item.unitPriceCents * item.quantity` in the API |
| Total shown | Computed in React from the orders shown by the status filter: every order total it added, back to the database rows |

Each value also shows which request it arrived through (`/api/orders`, `/api/summary`) and the lines of code that changed it.

## What made it work

Three lines. `npx hovertrace init` added the first two; the third was added by hand.

- `vite.config.ts`: the plugin, `plugins: [hovertrace(), react()]`
- `src/main.tsx`: the panel, `<Inspector />` next to `<App />`
- `package.json`: `--import hovertrace/register` in the command that starts the API, `tsx watch --import hovertrace/register server/index.ts`

The API and the page live in one folder here, so `init` sets up the Vite side only. In a project with a separate server folder, running `npx hovertrace init` there adds the `--import` flag for you.

Nothing in `server/` or `src/` mentions Hovertrace. The plugin and the register flag find the `drizzle()` call in `server/db.ts` and follow values from there. `pnpm build` leaves all of it out.

## Check it

```sh
pnpm test   # starts both servers, hovers in Chrome, and checks the production build
```

The test uses Chrome through `playwright-core`, so Chrome must be installed.
