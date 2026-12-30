import type { NextConfig } from 'next'

type ConfigFunction = (...args: never[]) => NextConfig | Promise<NextConfig>

function addRules(config: NextConfig): NextConfig {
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

export function withHovertrace(config: NextConfig): NextConfig
export function withHovertrace<Args extends unknown[]>(
  config: (...args: Args) => NextConfig | Promise<NextConfig>,
): (...args: Args) => Promise<NextConfig>
export function withHovertrace(config: NextConfig | ConfigFunction) {
  return typeof config === 'function' ? async (...args: never[]) => addRules(await config(...args)) : addRules(config)
}
