import { types as t, type NodePath } from '@babel/core'
import { canWrap, type Builder } from './builder.ts'

export type Guards = ReturnType<typeof createGuards>

/** Conditions of the if statements that directly guard an assignment, so the value set inside shows what was checked. */
export function createGuards({ call, location, thunk }: Builder) {
  const names = new Map<t.IfStatement, t.Identifier | null>()

  function nameOf(path: NodePath<t.IfStatement>): t.Identifier | null {
    if (names.has(path.node)) return names.get(path.node)!
    const scope = path.scope.getFunctionParent()
    const name = scope && canWrap(path.node.test) ? path.scope.generateUidIdentifier('test') : null
    if (name) scope!.push({ id: name, kind: 'let' })
    names.set(path.node, name)
    return name
  }

  function guarding(path: NodePath): NodePath<t.IfStatement> | null {
    let child = path
    for (let current = path.parentPath; current && !current.isFunction(); current = current.parentPath) {
      if (current.isIfStatement() && child.key !== 'test') return current
      child = current
    }
    return null
  }

  function reads(path: NodePath): t.Expression | null {
    const found: t.Identifier[] = []
    for (let branch = guarding(path); branch; ) {
      const name = nameOf(branch)
      if (name) found.push(name)
      const parent = branch.parentPath
      branch = branch.key === 'alternate' && parent?.isIfStatement() ? parent : null
    }
    if (found.length === 0) return null
    return call('merge', ...found.map((name) => t.memberExpression(t.cloneNode(name), t.identifier('reads'))))
  }

  function finish() {
    for (const [statement, name] of names) {
      if (!name) continue
      const { test } = statement
      const evaluated = t.assignmentExpression('=', t.cloneNode(name), call('guard', thunk(test), location(test)))
      statement.test = t.memberExpression(evaluated, t.identifier('value'))
    }
  }

  return { reads, finish }
}
