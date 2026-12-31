# Hovertrace

Hover over any value in a Next.js or Vite app to see where it came from: the live message or API response, the lines of code that changed it, and the database columns and rows behind it.

![Hovering over a live basket total. A panel lists the live price messages, the lines of code and the database columns behind it.](https://raw.githubusercontent.com/juliusmarkwei/hovertrace/main/docs/demo.gif)

```sh
npx hovertrace init
```

Run it inside your app's folder, restart the development server and hover over a value. Add `--dry-run` to see the changes first.

Early and experimental. Needs React 19, TypeScript, and either Next.js 16 or later with the App Router and Turbopack, or Vite 7 or later. For Vite, `init` isn't ready yet: add `hovertrace()` from `hovertrace/vite` to your plugins and render `<Inspector />` from `hovertrace/inspector`. Database columns appear for Prisma and Drizzle.

It only runs in development. **Keep the development server private:** anyone who can reach it can read traced database values.

[What it follows, known gaps and how to contribute](https://github.com/juliusmarkwei/hovertrace#readme)

MIT
