# Examples

Two small apps you can copy and run. Each needs only `pnpm install` and `pnpm dev`: the database is [PGlite](https://pglite.dev), an embedded Postgres that lives in a local folder.

| Example | Shows |
|---|---|
| [`vite-express-drizzle`](vite-express-drizzle) | Vite + React page, separate Express API, Drizzle, a live WebSocket value, React state |
| [`next-drizzle`](next-drizzle) | Next.js 16 App Router, Drizzle in a server component and an API route |

They install Hovertrace from npm, so they are not part of this repository's pnpm workspace. Inside the repository, install them with `pnpm install --ignore-workspace`.
