# Hovertrace

Hover over any value in a Next.js, Vite, React Router or TanStack Start app to see where it came from: the live message or API response, the lines of code that changed it, and the database columns and rows behind it.

![Hovering over a live basket total. A panel lists the live price messages, the lines of code and the database columns behind it.](https://raw.githubusercontent.com/juliusmarkwei/hovertrace/main/docs/demo.gif)

```sh
npx hovertrace init
```

Run it inside your app's folder, and in your API server's folder if you have one. Restart the development servers and hover over a value. Add `--dry-run` to see the changes first.

Early and experimental. Needs React 19, TypeScript, and either Next.js 16 or later with the App Router, or Vite 7 or later. Database columns appear for Prisma, Drizzle, Kysely, pg and Mongoose, also when a separate Node API server read them, and through TanStack Query, SWR, tRPC and Apollo Client. Run `npx hovertrace doctor` if nothing shows up.

It only runs in development. **Keep the development server private:** anyone who can reach it can read traced database values.

[Examples, what it follows, known gaps and how to contribute](https://github.com/juliusmarkwei/hovertrace#readme)

MIT
