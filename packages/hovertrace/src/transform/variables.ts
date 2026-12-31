import { types as t, type NodePath } from '@babel/core'
import { canWrap, type Builder } from './builder.ts'
import type { Guards } from './guards.ts'
import { isCustomHook } from './hooks.ts'

type Origin = { name: t.Identifier; reads: t.Expression }
type Plan = { before: t.VariableDeclaration[]; declarator: t.VariableDeclarator; origins: Origin[] }

const ASSIGNMENTS = new Set(['=', '+=', '-=', '*=', '/='])

const declare = (kind: 'const' | 'let' | 'var', id: t.LVal, init: t.Expression) =>
  t.variableDeclaration(kind, [t.variableDeclarator(id as t.Identifier, init)])

function patternNames(pattern: t.ObjectPattern, path: string[] = []): { name: t.Identifier; path: string[] }[] {
  return pattern.properties.flatMap((property) => {
    if (t.isRestElement(property) || property.computed || !t.isIdentifier(property.key)) return []
    const target = t.isAssignmentPattern(property.value) ? property.value.left : property.value
    const next = [...path, property.key.name]
    if (t.isIdentifier(target)) return [{ name: target, path: next }]
    return t.isObjectPattern(target) ? patternNames(target, next) : []
  })
}

function isMemo(node: t.Expression): node is t.CallExpression {
  if (!t.isCallExpression(node)) return false
  const callee = t.isMemberExpression(node.callee) ? node.callee.property : node.callee
  return t.isIdentifier(callee, { name: 'useMemo' }) && t.isFunction(node.arguments[0])
}

function isSelector(node: t.Expression): node is t.CallExpression & { callee: t.Identifier; arguments: [t.Expression] } {
  return (
    t.isCallExpression(node) &&
    t.isIdentifier(node.callee) &&
    /^use[A-Z]/.test(node.callee.name) &&
    node.arguments.length === 1 &&
    t.isArrowFunctionExpression(node.arguments[0]) &&
    node.arguments[0].params.length === 1
  )
}

function stateNames({ id, init }: t.VariableDeclarator): [t.Identifier, t.Identifier] | null {
  if (!t.isArrayPattern(id) || !t.isCallExpression(init)) return null
  const callee = t.isMemberExpression(init.callee) ? init.callee.property : init.callee
  const [value, setter] = id.elements
  return t.isIdentifier(callee, { name: 'useState' }) && t.isIdentifier(value) && t.isIdentifier(setter) ? [value, setter] : null
}

function isPromiseAll(node: t.Expression): node is t.CallExpression {
  return (
    t.isCallExpression(node) &&
    t.isMemberExpression(node.callee) &&
    t.isIdentifier(node.callee.object, { name: 'Promise' }) &&
    t.isIdentifier(node.callee.property, { name: 'all' })
  )
}

function createPlan(path: NodePath<t.VariableDeclaration>, node: t.VariableDeclarator, builder: Builder): Plan | null {
  const { id, init } = node
  if (!init) return null
  const { call, location, thunk } = builder
  const temporary = path.scope.generateUidIdentifier('value')
  const member = (key: string) => t.memberExpression(t.cloneNode(temporary), t.identifier(key))

  if (t.isObjectPattern(id)) {
    const origins = patternNames(id).map(({ name, path: keys }) => ({
      name,
      reads: call('from', t.cloneNode(temporary), ...keys.map((key) => t.stringLiteral(key))),
    }))
    return { before: [declare('const', temporary, init)], declarator: t.variableDeclarator(id, t.cloneNode(temporary)), origins }
  }

  if (t.isAwaitExpression(init)) {
    const names = t.isIdentifier(id) ? [id] : t.isArrayPattern(id) ? id.elements : []
    const promise = isPromiseAll(init.argument)
      ? call('all', ...(init.argument.arguments as t.Expression[]))
      : init.argument
    const origins = names.flatMap((name, index) => {
      if (!t.isIdentifier(name)) return []
      const position = t.isArrayPattern(id) ? [t.stringLiteral(String(index))] : []
      return [{ name, reads: call('settled', t.cloneNode(temporary), ...position) }]
    })
    return {
      before: [declare('const', temporary, promise)],
      declarator: t.variableDeclarator(id, t.awaitExpression(t.cloneNode(temporary))),
      origins,
    }
  }

  const state = stateNames(node)
  if (state) {
    const [value, setter] = state
    const reads = call('stateReads', t.identifier(setter.name), t.identifier(value.name))
    return { before: [], declarator: node, origins: [{ name: value, reads }] }
  }

  if (isCustomHook(init) && !isSelector(init) && (t.isIdentifier(id) || t.isArrayPattern(id))) {
    const result = path.scope.generateUidIdentifier('hook')
    const start = declare('const', result, call('hookCall'))
    if (t.isIdentifier(id)) {
      return { before: [start], declarator: node, origins: [{ name: id, reads: call('hooked', t.cloneNode(result), t.identifier(id.name)) }] }
    }
    const origins = id.elements.flatMap((name, index) =>
      t.isIdentifier(name) ? [{ name, reads: call('hooked', t.cloneNode(result), t.cloneNode(temporary), t.numericLiteral(index)) }] : [],
    )
    return { before: [start, declare('const', temporary, init)], declarator: t.variableDeclarator(id, t.cloneNode(temporary)), origins }
  }

  if (!t.isIdentifier(id)) return null
  if (isSelector(init)) {
    const select = init.arguments[0]
    init.arguments = [t.cloneNode(temporary)]
    const reads = call('selected', t.cloneNode(init.callee), t.cloneNode(temporary))
    return { before: [declare('const', temporary, select)], declarator: node, origins: [{ name: id, reads }] }
  }
  let boxed: t.Expression
  if (isMemo(init)) {
    const compute = init.arguments[0] as t.ArrowFunctionExpression
    init.arguments[0] = thunk(call('box', thunk(t.callExpression(compute, [])), location(init)))
    boxed = init
  } else if (canWrap(init)) {
    boxed = call('box', thunk(init), location(init))
  } else {
    return null
  }
  return {
    before: [declare('const', temporary, boxed)],
    declarator: t.variableDeclarator(id, member('value')),
    origins: [{ name: id, reads: member('reads') }],
  }
}

function rewriteReferences(path: NodePath, name: string, origin: t.Identifier, { call, location, thunk }: Builder) {
  const binding = path.scope.getBinding(name)
  if (!binding) return

  for (const reference of binding.referencePaths) {
    const parent = reference.parentPath
    if (!reference.isIdentifier() || !parent || parent.isUpdateExpression() || parent.isExportSpecifier()) continue
    if (reference.findParent((ancestor) => ancestor.isTSType() || ancestor.isStatement())?.isTSType()) continue
    if (parent.isAssignmentExpression() && reference.key === 'left') continue
    if (parent.isObjectProperty()) parent.node.shorthand = false
    const tracked = call('reference', t.identifier(name), t.cloneNode(origin))
    tracked.loc = reference.node.loc
    reference.replaceWith(tracked)
  }
}

function rewriteAssignments(path: NodePath, name: string, origin: t.Identifier, { call, location, thunk }: Builder, guards: Guards) {
  for (const violation of path.scope.getBinding(name)?.constantViolations ?? []) {
    if (violation.isUpdateExpression() && t.isIdentifier(violation.node.argument, { name })) {
      const guard = guards.reads(violation)
      if (!guard) continue
      const merged = t.assignmentExpression('=', t.cloneNode(origin), call('merge', t.cloneNode(origin), guard))
      violation.replaceWith(t.sequenceExpression([merged, violation.node]))
      continue
    }
    if (!violation.isAssignmentExpression() || !t.isIdentifier(violation.node.left, { name })) continue
    const { operator, right } = violation.node
    if (!ASSIGNMENTS.has(operator) || !canWrap(right)) continue
    const temporary = violation.scope.generateUidIdentifier('assigned')
    violation.scope.push({ id: temporary, kind: 'let' })
    const member = (key: string) => t.memberExpression(t.cloneNode(temporary), t.identifier(key))
    const previous: t.Expression[] = operator === '=' ? [] : [t.cloneNode(origin)]
    const guard = guards.reads(violation)
    if (guard) previous.push(guard)
    violation.replaceWith(
      t.sequenceExpression([
        t.assignmentExpression('=', t.cloneNode(temporary), call('box', thunk(right), location(right))),
        t.assignmentExpression('=', t.cloneNode(origin), call('merge', ...previous, member('reads'))),
        t.assignmentExpression(operator, t.identifier(name), member('value')),
      ]),
    )
  }
}

function rewriteSetter(path: NodePath, setter: string, { call, location, thunk }: Builder, guards: Guards) {
  for (const reference of path.scope.getBinding(setter)?.referencePaths ?? []) {
    const { parent } = reference
    if (!t.isCallExpression(parent) || parent.callee !== reference.node || parent.arguments.length !== 1) continue
    const [value] = parent.arguments
    if (!canWrap(value)) continue
    const guard = guards.reads(reference)
    parent.arguments[0] = call('state', t.identifier(setter), thunk(value), location(value), ...(guard ? [guard] : []))
  }
}

export function rewriteVariables(program: NodePath<t.Program>, builder: Builder, guards: Guards) {
  const declarations: NodePath<t.VariableDeclaration>[] = []
  program.traverse({
    VariableDeclaration(path) {
      if (path.getFunctionParent() && !path.parentPath.isLoop() && !path.node.declare) declarations.push(path)
    },
  })

  const origins = new Map<t.VariableDeclarator, Map<string, t.Identifier>>()
  const assignments: (() => void)[] = []
  for (const path of declarations) {
    for (const declarator of path.node.declarations) {
      const { id, init } = declarator
      const names = t.isObjectPattern(id)
        ? patternNames(id).map(({ name }) => name)
        : t.isArrayPattern(id)
          ? id.elements.filter((item): item is t.Identifier => t.isIdentifier(item))
          : t.isIdentifier(id) ? [id] : []
      const hook = init && isCustomHook(init) && (t.isIdentifier(id) || t.isArrayPattern(id))
      const tracked = init && (hook || t.isObjectPattern(id) || t.isAwaitExpression(init) || (t.isIdentifier(id) && (isMemo(init) || isSelector(init) || canWrap(init))))
      const state = stateNames(declarator)
      if (state) assignments.push(() => rewriteSetter(path, state[1].name, builder, guards))
      const literal = t.isIdentifier(id) && path.node.kind === 'let' && (!init || t.isLiteral(init))
      if (!tracked && !literal && !state) continue
      const own = new Map((state ? [state[0]] : names).map(({ name }) => [name, path.scope.generateUidIdentifier(`${name}Origin`)]))
      origins.set(declarator, own)
      for (const [name, origin] of own) rewriteReferences(path, name, origin, builder)
      assignments.push(...[...own].map(([name, origin]) => () => rewriteAssignments(path, name, origin, builder, guards)))
    }
  }
  for (const rewrite of assignments) rewrite()

  for (const path of declarations) {
    const kind = path.node.kind as 'const' | 'let' | 'var'
    const statements = path.node.declarations.flatMap((declarator): t.VariableDeclaration[] => {
      const own = origins.get(declarator)
      const plan = own && createPlan(path, declarator, builder)
      if (!own) return [t.variableDeclaration(kind, [declarator])]
      if (!plan) {
        const empty = [...own.values()].map((origin) => declare('let', origin, t.arrayExpression([])))
        return [t.variableDeclaration(kind, [declarator]), ...empty]
      }
      const declared = plan.origins.map(({ name, reads }) => declare('let', own.get(name.name)!, reads))
      return [...plan.before, t.variableDeclaration(kind, [plan.declarator]), ...declared]
    })
    if (path.node.declarations.some((declarator) => origins.has(declarator))) path.replaceWithMultiple(statements)
  }
}
