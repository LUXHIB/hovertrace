import { transformSync } from '@babel/core'
import { createRequire } from 'node:module'
import { instrument } from '../../transform/index.ts'

const { resolve } = createRequire(import.meta.url)
const typescript = resolve('@babel/plugin-transform-typescript')
const commonJs = resolve('@babel/plugin-transform-modules-commonjs')

export type Format = 'module' | 'commonjs'

export const isAppFile = (file: string) => /\.[cm]?ts$/.test(file) && !/\.d\.[cm]?ts$/.test(file) && !/[\\/]node_modules[\\/]/.test(file)

function traced(source: string, file: string, root: string): string {
  try {
    return instrument(source, file, root, new Set(), true)
  } catch {
    return source
  }
}

export function compile(source: string, file: string, root: string, format: Format): string {
  const result = transformSync(traced(source, file, root), {
    filename: file,
    babelrc: false,
    configFile: false,
    retainLines: true,
    sourceType: 'unambiguous',
    parserOpts: { plugins: ['typescript'] },
    plugins: [
      [typescript, { allowDeclareFields: true, onlyRemoveTypeImports: false }],
      ...(format === 'commonjs' ? [commonJs] : []),
    ],
  })
  if (result?.code == null) throw new Error(`Could not compile ${file}`)
  return result.code
}
