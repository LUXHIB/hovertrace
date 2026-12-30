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
| `packages/hovertrace/src/prisma.ts` | Labels database results with table, column and row |
| `packages/hovertrace/src/panel.ts` | The panel shown on hover |
| `packages/hovertrace/src/init/` | The `hovertrace init` setup command |
| `shop/` | A normal app used to test all of it. It has no Hovertrace labels. |

## Make a change

1. Reproduce the problem with a failing test. Use `packages/hovertrace/src/transform.test.ts` for code patterns, or add a value to a shop page and to `shop/e2e/expected.ts`.
2. Fix it in the package, not by changing how the shop is written.
3. Rebuild with `pnpm build:tracer`, delete `shop/.next` and restart `pnpm dev`. Next otherwise reuses pages built with the old version.

## Check it

```sh
pnpm test             # code patterns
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
