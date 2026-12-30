import { types as t, type NodePath } from '@babel/core'
import type { Builder } from './builder.ts'

export function normalizeFunctions(program: NodePath<t.Program>, { call }: Builder) {
  program.traverse({
    Function(path: NodePath<t.Function>) {
      if (path.isArrowFunctionExpression()) path.ensureBlock()
      const body = path.get('body')
      if (Array.isArray(body) || !body.isBlockStatement()) return

      const prologue = path.node.params.flatMap((parameter, index): t.Statement[] => {
        const target = t.isAssignmentPattern(parameter) ? parameter.left : parameter
        if (t.isObjectPattern(target)) {
          const name = path.scope.generateUidIdentifier('argument')
          target.typeAnnotation = null
          if (t.isAssignmentPattern(parameter)) parameter.left = name
          else path.node.params[index] = name
          return [t.variableDeclaration('let', [t.variableDeclarator(target, call('argument', t.cloneNode(name)))])]
        }
        if (t.isIdentifier(target, { name: 'props' })) {
          const assignment = t.assignmentExpression('=', t.identifier('props'), call('argument', t.identifier('props')))
          return [t.expressionStatement(assignment)]
        }
        return []
      })
      body.unshiftContainer('body', prologue)
    },
  })
}
