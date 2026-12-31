# Contributing

Thanks for helping. The most useful reports are small pieces of code where the panel shows the wrong source or nothing at all.

## Set up

Follow "Try it" in the [README](README.md).

## Layout

| Path | What it does |
|---|---|
| `packages/hovertrace/src/transform/` | Build step that rewrites app code so values can be followed |
| `packages/hovertrace/src/reads.ts` | Records which sources a calculation read |
| `packages/hovertrace/src/objects.ts` | Follows values through objects, props and responses |
| `packages/hovertrace/src/boundaries.ts` | React state, Zustand and server actions |
| `packages/hovertrace/src/json.ts` | JSON copies and live messages |
| `packages/hovertrace/src/transform/libraries.ts` | The list of supported libraries |
| `packages/hovertrace/src/prisma.ts`, `drizzle.ts` | Label database results with table, column and row |
| `packages/hovertrace/src/database.ts`, `promises.ts` | Shared helpers for database libraries |
| `packages/hovertrace/src/panel.ts` | The panel shown on hover |
| `packages/hovertrace/src/next.ts`, `vite.ts` | Hook the build step into Next.js and Vite |
| `packages/hovertrace/src/register.ts`, `node/` | Trace a separate Node API server: compile its files and serve its traces |
| `packages/hovertrace/src/element.ts` | The only part that needs React, so servers without it can be traced |
| `packages/hovertrace/src/init/` | The `hovertrace init` setup command |
| `shop/` | A normal Next.js app used to test all of it. It has no Hovertrace labels. |
| `vite-shop/` | A Vite app with live prices, and an order from Express and Hono API servers in `vite-shop/api/` |

## Make a change

1. Reproduce the problem with a failing test. Use `packages/hovertrace/src/transform.test.ts` for code patterns, or add a value to a shop page and to `shop/e2e/expected.ts`.
2. Fix it in the package, not by changing how the shop is written.
3. Rebuild with `pnpm build:tracer`, delete `shop/.next` and restart `pnpm dev`. Next otherwise reuses pages built with the old version.

## Add a library

Each supported library is one line in a list and one function. Drizzle is a good example to copy.

1. Add the library to `transform/libraries.ts`: the name it exports, the package it comes from, and whether to trace `new Name()`, the result of `name()` or its first argument.
2. Write that function in its own file and export it from `runtime.ts`. It receives the client and returns it with results labelled. For a database, use `track()` from `reads.ts` for rows and `databaseRead()` from `database.ts` for each column. For a query that returns one number, use `promises` from `promises.ts`.
3. If the client doesn't look the way you expect, return it unchanged. A new version of the library must never break someone's app.
4. Add code tests like `drizzle.test.ts`, then a shop page that uses the library and its values in `shop/e2e/expected.ts`.

## Check it

```sh
pnpm test             # code patterns, init, and Node servers under tsx and plain Node
pnpm typecheck
pnpm test:browser     # hovers over every shop value in Chrome; needs `pnpm db`
pnpm test:production  # confirms production builds contain no tracing; needs `pnpm db`
```

GitHub runs the same checks on every pull request.

## Ground rules

- Tracing must never change what the app does. If a pattern can't be followed safely, leave it alone.
- Showing nothing is better than showing the wrong source.
- Nothing may reach production builds.
- Everything is TypeScript.
- Update "Known gaps" in the README when you close or find one.
