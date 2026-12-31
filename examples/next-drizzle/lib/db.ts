import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import * as schema from './schema'
import { seed } from './seed'

async function open() {
  const folder = join(process.cwd(), 'data')
  mkdirSync(folder, { recursive: true })
  const client = new PGlite(join(folder, 'pglite'))
  await seed(client)
  return drizzle(client, { schema })
}

const cache = globalThis as typeof globalThis & { database?: ReturnType<typeof open> }

export function getDb() {
  cache.database ??= open()
  return cache.database
}
