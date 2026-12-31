import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

type ConfigFunction = (...args: never[]) => NextConfig | Promise<NextConfig>
type WebpackFunction = NonNullable<NextConfig['webpack']>
type WebpackConfig = { module?: { rules?: unknown[] } }

const LOADER = fileURLToPath(new URL('./loader.js', import.meta.url))

function addWebpackRule(webpack: NextConfig['webpack']): WebpackFunction {
  return (webpackConfig: WebpackConfig, context) => {
    const result: WebpackConfig = webpack ? webpack(webpackConfig, context) : webpackConfig
    if (!context.dev || !result?.module) return result
    result.module.rules = [
      ...(result.module.rules ?? []),
      { test: /\.tsx?$/, exclude: /[\\/]node_modules[\\/]/, enforce: 'pre', use: [{ loader: LOADER }] },
    ]
    return result
  }
}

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
    webpack: addWebpackRule(config.webpack),
  }
}

export function withHovertrace(config: NextConfig): NextConfig
export function withHovertrace<Args extends unknown[]>(
  config: (...args: Args) => NextConfig | Promise<NextConfig>,
): (...args: Args) => Promise<NextConfig>
export function withHovertrace(config: NextConfig | ConfigFunction) {
  return typeof config === 'function' ? async (...args: never[]) => addRules(await config(...args)) : addRules(config)
}
