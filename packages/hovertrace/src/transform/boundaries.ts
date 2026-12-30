import { types as t, type NodePath } from '@babel/core'
import type { Builder } from './builder.ts'

const isServerFile = (program: NodePath<t.Program>) =>
  program.node.directives.some(({ value }) => value.value === 'use server')

function importSource(path: NodePath, name: string): string | undefined {
  const binding = path.scope.getBinding(name)
  const declaration = binding?.kind === 'module' ? binding.path.parent : undefined
  return t.isImportDeclaration(declaration) ? declaration.source.value : undefined
}

function isZustandCreate(path: NodePath, callee: t.Node): boolean {
  if (t.isCallExpression(callee) && callee.arguments.length === 0) return isZustandCreate(path, callee.callee)
  return t.isIdentifier(callee, { name: 'create' }) && importSource(path, 'create') === 'zustand'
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
    CallExpression(path) {
      const { callee, arguments: args } = path.node
      if (done.has(path.node)) return
      done.add(path.node)
      const json = jsonMethod(path, callee)
      if (json) {
        path.node.callee = call(json).callee
      } else if (isZustandCreate(path, callee) && t.isExpression(args[0])) {
        args[0] = call('store', args[0])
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
