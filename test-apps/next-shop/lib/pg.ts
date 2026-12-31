import pg from 'pg'

if (!process.env.DATABASE_URL) process.loadEnvFile()

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
