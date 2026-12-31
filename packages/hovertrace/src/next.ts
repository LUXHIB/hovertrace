import type { NextConfig } from 'next'
import { configuredEditor, type HovertraceOptions } from './editors.ts'

export type { Editor, HovertraceOptions } from './editors.ts'

type ConfigFunction = (...args: never[]) => NextConfig | Promise<NextConfig>

function addRules(config: NextConfig, options: HovertraceOptions): NextConfig {
  const rule = {
    condition: { all: [{ not: 'foreign' as const }, 'development' as const] },
    loaders: ['hovertrace/loader'],
  }
  const editor = configuredEditor(options.editor, 'withHovertrace()') ?? configuredEditor(process.env.HOVERTRACE_EDITOR, 'HOVERTRACE_EDITOR')
  return {
    ...config,
    ...(editor && { env: { ...config.env, HOVERTRACE_EDITOR: editor } }),
    turbopack: {
      ...config.turbopack,
      rules: { ...config.turbopack?.rules, '*.ts': rule, '*.tsx': rule },
    },
  }
}

export function withHovertrace(config: NextConfig, options?: HovertraceOptions): NextConfig
export function withHovertrace<Args extends unknown[]>(
  config: (...args: Args) => NextConfig | Promise<NextConfig>,
  options?: HovertraceOptions,
): (...args: Args) => Promise<NextConfig>
export function withHovertrace(config: NextConfig | ConfigFunction, options: HovertraceOptions = {}) {
  return typeof config === 'function'
    ? async (...args: never[]) => addRules(await config(...args), options)
    : addRules(config, options)
}
