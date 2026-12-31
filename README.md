# Hovertrace

Hover over any value in a Next.js or Vite app to see where it came from: the live message or API response, the lines of code that changed it, and the database columns and rows behind it.

![Hovering over a live basket total. A panel lists the live price messages, the lines of code and the database columns behind it, and updates as prices change.](docs/demo.gif)

You don't label anything by hand. A build step follows values through your code while you develop, and production builds leave it out.

> Early and experimental. It has been tested with Next.js 16 (Turbopack), Vite 8, React 19, Prisma 6 and 7, and Drizzle 0.45 (Postgres).

## Try it

You need Node 22 or later, pnpm, Postgres (`initdb` and `postgres` on your PATH) and Chrome for the browser tests.

```sh
pnpm install
cp shop/.env.example shop/.env
pnpm db:init     # once: creates a private Postgres in shop/.pgdata
pnpm db          # keep running in its own terminal
pnpm bootstrap   # builds Hovertrace, creates tables and sample data
pnpm dev         # http://localhost:4478
pnpm live        # optional, in its own terminal: prices for /live
```

For the Vite example, which needs no database: `pnpm --filter vite-shop dev` and open http://127.0.0.1:4490.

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

If you use middleware for sign-in, let `/api/hovertrace/*` through during development.

**Keep the development server private.** Anyone who can reach it can read traced database values through that route. The route returns 404 in production.

## What it follows

- Prisma queries, counts and totals, including nested records and JSON columns
- Drizzle queries: selects, joins, relational queries, totals, counts, returned rows and transactions
- Raw SQL, as the result column and the code (not the real table)
- Server components, client props, API routes and server actions
- React state, Zustand stores and values copied through JSON
- WebSocket and server-sent event messages read with `JSON.parse(event.data)`. Server-sent events are not covered by tests yet.

## Known gaps

- Only `.ts` and `.tsx` files are followed. In Next.js, only the App Router and Turbopack are supported.
- In a Vite app, values from a separate API server show no database source yet. Live messages, React state and Zustand are followed.
- Values from other databases or outside APIs, and values written in your code, show "No source found" with the line of code
- Drizzle 1.0 (still a release candidate) runs normally but its values show no source. With Drizzle 0.45, `db.batch()` and relational `extras` show none either. SQLite and MySQL are only covered by code tests, not a real database.
- Batch `$transaction([...])` results show no trace
- Values assigned to an object after it is created, such as `totals[key] = price`, show no trace
- Values set or counted inside an `if` don't show what the condition checked, as in `if (order.status === 'open') count++`
- A live trace stops at the message and does not show where the sending server got the value
- Server action results and JSON copies are matched by content, so two identical results can share a trace

Fixing one of these is a good first contribution. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
