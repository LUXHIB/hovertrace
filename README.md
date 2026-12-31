# Hovertrace

Hover over any value in a Next.js or Vite app to see where it came from: the live message or API response, the lines of code that changed it, and the database columns and rows behind it, even when they were read by a separate API server.

![Hovering over a live basket total. A panel lists the live price messages, the lines of code and the database columns behind it, and updates as prices change.](docs/demo.gif)

You don't label anything by hand. A build step follows values through your code while you develop, and production builds leave it out.

> Early and experimental. It has been tested with Next.js 16 (Turbopack), Vite 8, React 19, Prisma 6 and 7, and Drizzle 0.45 (Postgres).

## Try it

You need Node 22 or later, pnpm, Postgres (`initdb` and `postgres` on your PATH) and Chrome for the browser tests.

```sh
pnpm install
cp test-apps/next-shop/.env.example test-apps/next-shop/.env
pnpm db:init     # once: creates a private Postgres in test-apps/next-shop/.pgdata
pnpm db          # keep running in its own terminal
pnpm bootstrap   # builds Hovertrace, creates tables and sample data
pnpm dev         # http://localhost:4478
pnpm live        # optional, in its own terminal: prices for /live
```

For the Vite example: `pnpm --filter vite-shop dev` and open http://127.0.0.1:4490. Its live prices need nothing else. Its order comes from two API servers that use the same database; start them with `pnpm --filter vite-shop api` (Express) and `pnpm --filter vite-shop api:hono` (Hono), each in its own terminal.

Hover to inspect, Option-click (Alt-click) to keep the panel open, Escape to close.

## Add it to an app

Inside your app's folder:

```sh
npx hovertrace init   # add --dry-run to see the changes first
```

It installs Hovertrace with the package manager your app already uses. In a Next.js app, `init` wraps your config, creates one route and adds the panel to your root layout. In a Vite app, it adds the plugin to your config and the panel next to your app. It keeps your formatting, and tells you if something has to be done by hand. Running it twice is safe.

<details>
<summary>Set up Next.js by hand</summary>

1. Wrap your config in `next.config.ts`:

   ```ts
   import { withHovertrace } from 'hovertrace/next'

   export default withHovertrace({})
   ```

2. Create `app/api/hovertrace/[id]/route.ts`:

   ```ts
   export { GET } from 'hovertrace/route'
   ```

3. Put `<Inspector />` from `hovertrace/inspector` at the end of `<body>` in your root layout.

</details>

<details>
<summary>Set up Vite by hand</summary>

Add the plugin before your framework plugin in `vite.config.ts`:

```ts
import react from '@vitejs/plugin-react'
import { hovertrace } from 'hovertrace/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [hovertrace(), react()],
})
```

Then render `<Inspector />` from `hovertrace/inspector` once, next to your app. The plugin serves traces itself, so no route is needed, and it does nothing in `vite build`.

</details>

### Separate API server

If your app gets its data from your own Node server (Express, Hono, Fastify, Koa and others), run `npx hovertrace init` in the server's folder too. It adds `--import hovertrace/register` to your `dev` script:

```json
"dev": "tsx watch --import hovertrace/register src/index.ts"
```

It works with tsx and with Node's built-in TypeScript support, for ES modules and CommonJS, on Node 22.12 or later. It switches itself off when `NODE_ENV` is `production`, but keep it out of your production start command anyway.

The page sees the server's database columns when it calls the server through the Vite proxy (`server.proxy`), or directly on `localhost` or `127.0.0.1`. Responses from other hosts show which request they arrived through, without columns.

If you use middleware for sign-in, let `/api/hovertrace/*` through during development.

**Keep the development server private.** Anyone who can reach it can read traced database values through that route. The route returns 404 in production.

## What it follows

- Prisma queries, counts and totals, including nested records and JSON columns
- Drizzle queries: selects, joins, relational queries, totals, counts, returned rows and transactions
- Raw SQL, as the result column and the code (not the real table)
- Server components, client props, API routes and server actions
- React state, Zustand stores and values copied through JSON
- WebSocket and server-sent event messages read with `JSON.parse(event.data)`. Server-sent events are not covered by tests yet.
- JSON responses from your own Node server, with the columns it read and its lines of code
- Which request a fetched JSON value arrived through, for your own APIs on the same origin or `localhost`

## Known gaps

- Only `.ts` and `.tsx` files are followed. In Next.js, only the App Router and Turbopack are supported.
- A separate API server is only followed in `.ts`, `.mts` and `.cts` files run with Node. Bun, Deno, `.tsx` server files, files with decorators (such as NestJS) and Fastify routes with a response schema run normally but show no source.
- Values from other databases or outside APIs, and values written in your code, show "No source found" with the line of code
- Drizzle 1.0 (still a release candidate) runs normally but its values show no source. With Drizzle 0.45, `db.batch()` and relational `extras` show none either. SQLite and MySQL are only covered by code tests, not a real database.
- Batch `$transaction([...])` results show no trace
- Values assigned to an object after it is created, such as `totals[key] = price`, show no trace
- Values set or counted inside an `if` don't show what the condition checked, as in `if (order.status === 'open') count++`
- A live trace stops at the message and does not show where the sending server got the value
- Server action results, API responses and JSON copies are matched by content, so two identical results can share a trace

Fixing one of these is a good first contribution. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
