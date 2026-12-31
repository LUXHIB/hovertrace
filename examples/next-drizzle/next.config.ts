import { withHovertrace } from 'hovertrace/next'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite'],
}

export default withHovertrace(nextConfig)
