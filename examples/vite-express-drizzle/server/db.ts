import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import * as schema from './schema.ts'
import { seed } from './seed.ts'

const folder = resolve(import.meta.dirname, '../data')
mkdirSync(folder, { recursive: true })
const client = new PGlite(resolve(folder, 'pglite'))
await seed(client)

export const db = drizzle(client, { schema })
