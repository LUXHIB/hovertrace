import type { NextConfig } from 'next'

export function withHovertrace(config: NextConfig): NextConfig {
  const rule = {
    condition: { all: [{ not: 'foreign' as const }, 'development' as const] },
    loaders: ['hovertrace/loader'],
  }
  return {
    ...config,
    turbopack: {
      ...config.turbopack,
      rules: { ...config.turbopack?.rules, '*.ts': rule, '*.tsx': rule },
    },
  }
}
