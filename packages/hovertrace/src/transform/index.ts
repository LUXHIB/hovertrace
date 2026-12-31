import { relative } from 'node:path'
import { transformSync, type NodePath, type types as t } from '@babel/core'
import { createBuilder } from './builder.ts'
import { findLoaders, rewriteAsyncResults, rewriteBoundaries, rewriteLoaders } from './boundaries.ts'
import { rewriteExpressions } from './expressions.ts'
import { normalizeFunctions } from './functions.ts'
import { createGuards } from './guards.ts'
import { rewriteHookResults } from './hooks.ts'
import { rewriteMembers } from './members.ts'
import { rewriteVariables } from './variables.ts'

export function instrument(
  source: string,
  file: string,
  root: string,
  actionModules: ReadonlySet<string> = new Set(),
  retainLines = false,
): string {
  if (/\/(node_modules|generated)\/|\.d\.ts$/.test(file)) return source
  const result = transformSync(source, {
    filename: file,
    babelrc: false,
    configFile: false,
    retainLines,
    parserOpts: { plugins: file.endsWith('x') ? ['typescript', 'jsx'] : ['typescript'] },
    plugins: [
      {
        visitor: {
          Program(program: NodePath<t.Program>) {
            const builder = createBuilder(program, source, file, relative(root, file))
            const loaders = findLoaders(program)
            normalizeFunctions(program, builder)
            program.scope.crawl()
            rewriteBoundaries(program, builder, actionModules)
            const guards = createGuards(builder)
            rewriteVariables(program, builder, guards)
            program.scope.crawl()
            rewriteMembers(program, builder, guards)
            guards.finish()
            program.scope.crawl()
            rewriteExpressions(program, builder)
            rewriteAsyncResults(program, builder)
            rewriteHookResults(program, builder)
            rewriteLoaders(program, builder, loaders)
            builder.finish()
          },
        },
      },
    ],
  })
  if (!result?.code) return source
  return result.code
}
