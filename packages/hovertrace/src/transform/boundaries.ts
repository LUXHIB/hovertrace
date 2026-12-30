import { types as t, type NodePath } from '@babel/core'
import type { Builder } from './builder.ts'
import { LIBRARIES, type Library } from './libraries.ts'

const isServerFile = (program: NodePath<t.Program>) =>
  program.node.directives.some(({ value }) => value.value === 'use server')

function importSource(path: NodePath, name: string): string | undefined {
  const binding = path.scope.getBinding(name)
  const declaration = binding?.kind === 'module' ? binding.path.parent : undefined
  return t.isImportDeclaration(declaration) ? declaration.source.value : undefined
}

function libraryOf(path: NodePath, callee: t.Node): Library | undefined {
  if (!t.isIdentifier(callee)) return undefined
  const binding = path.scope.getBinding(callee.name)?.path.node
  const imported = t.isImportSpecifier(binding)
    ? t.isIdentifier(binding.imported) ? binding.imported.name : binding.imported.value
    : callee.name
  const source = importSource(path, callee.name)
  return LIBRARIES.find(({ name, from }) => name === imported && (!from || (source !== undefined && from.test(source))))
}

function jsonMethod(path: NodePath, callee: t.Node): 'parse' | 'stringify' | undefined {
  if (!t.isMemberExpression(callee) || callee.computed || !t.isIdentifier(callee.object, { name: 'JSON' })) return undefined
  if (path.scope.hasBinding('JSON', true) || !t.isIdentifier(callee.property)) return undefined
  const { name } = callee.property
  return name === 'parse' || name === 'stringify' ? name : undefined
}

export function rewriteBoundaries(program: NodePath<t.Program>, { call }: Builder, actionModules: ReadonlySet<string>) {
  const done = new WeakSet<t.Node>()
  program.traverse({
    NewExpression(path) {
      if (done.has(path.node)) return
      done.add(path.node)
      const library = libraryOf(path, path.node.callee)
      if (library?.traces === 'instance') path.replaceWith(call(library.runtime, path.node))
    },
    CallExpression(path) {
      const { callee, arguments: args } = path.node
      if (done.has(path.node)) return
      done.add(path.node)
      const json = jsonMethod(path, callee)
      if (json) {
        path.node.callee = call(json).callee
        return
      }
      const curried = t.isCallExpression(callee) && callee.arguments.length === 0
      const library = libraryOf(path, curried ? callee.callee : callee)
      if (library?.traces === 'result' && !curried) {
        path.replaceWith(call(library.runtime, path.node))
      } else if (library?.traces === 'argument' && t.isExpression(args[0])) {
        args[0] = call(library.runtime, args[0])
      } else if (t.isIdentifier(callee) && actionModules.has(importSource(path, callee.name) ?? '')) {
        path.replaceWith(call('action', path.node))
      }
    },
  })
}

function ownReturns(path: NodePath<t.Function>): NodePath<t.ReturnStatement>[] {
  const returns: NodePath<t.ReturnStatement>[] = []
  path.get('body').traverse({
    Function: (inner) => inner.skip(),
    ReturnStatement: (statement) => void returns.push(statement),
  })
  return returns
}

export function rewriteAsyncResults(program: NodePath<t.Program>, { call, isCallTo }: Builder) {
  const server = isServerFile(program)
  program.traverse({
    Function: {
      exit(path) {
        const { node } = path
        if (!node.async || node.generator || path.isMethod() || !t.isBlockStatement(node.body)) return
        const returns = ownReturns(path as NodePath<t.Function>)

        if (server && (path.parentPath.isExportNamedDeclaration() || path.parentPath.isProgram())) {
          for (const { node: statement } of returns) {
            if (statement.argument) statement.argument = call('sent', statement.argument)
          }
          return
        }

        const wrapped = returns.filter(({ node: statement }) => isCallTo(statement.argument, 'passthrough'))
        if (wrapped.length === 0) return
        const result = path.scope.generateUidIdentifier('result')
        for (const { node: statement } of wrapped) {
          const { arguments: args } = statement.argument as t.CallExpression
          statement.argument = call('returned', t.cloneNode(result), ...(args as t.Expression[]))
        }
        const inner = t.arrowFunctionExpression([], node.body, true)
        node.async = false
        node.body = t.blockStatement([
          t.variableDeclaration('const', [
            t.variableDeclarator(result, t.objectExpression([t.objectProperty(t.identifier('reads'), t.arrayExpression([]))])),
          ]),
          t.returnStatement(call('resultOf', t.callExpression(inner, []), t.cloneNode(result))),
        ])
        path.skip()
      },
    },
  })
}
