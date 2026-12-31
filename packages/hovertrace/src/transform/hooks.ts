import { types as t, type NodePath } from '@babel/core'
import { hasHookCall, type Builder } from './builder.ts'

const CUSTOM = /^use[A-Z0-9]/
const REACT = new Set([
  'useState', 'useReducer', 'useMemo', 'useCallback', 'useRef', 'useContext', 'useEffect', 'useLayoutEffect', 'useInsertionEffect',
  'useId', 'useTransition', 'useDeferredValue', 'useSyncExternalStore', 'useOptimistic', 'useActionState', 'useImperativeHandle',
  'useDebugValue', 'useFormStatus',
])

const hookName = (callee: t.Node) => (t.isMemberExpression(callee) && !callee.computed ? callee.property : callee)

/** A call to a hook written in the app, such as `useOnline()`, whose own arguments call no hooks. */
export function isCustomHook(node: t.Node): node is t.CallExpression {
  if (!t.isCallExpression(node)) return false
  const name = hookName(node.callee)
  return t.isIdentifier(name) && CUSTOM.test(name.name) && !REACT.has(name.name) && !node.arguments.some(hasHookCall)
}

function functionName(path: NodePath<t.Function>): string | undefined {
  if ((path.isFunctionDeclaration() || path.isFunctionExpression()) && path.node.id) return path.node.id.name
  const { parent } = path
  return t.isVariableDeclarator(parent) && t.isIdentifier(parent.id) ? parent.id.name : undefined
}

function unwrap(node: t.Expression): t.Expression {
  return t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node) || t.isParenthesizedExpression(node) ? unwrap(node.expression) : node
}

export function rewriteHookResults(program: NodePath<t.Program>, { call, isCallTo, location, thunk }: Builder) {
  program.traverse({
    Function(path) {
      const { node } = path
      const name = functionName(path)
      if (!name || !CUSTOM.test(name) || node.async || node.generator || !t.isBlockStatement(node.body)) return
      const body = path.get('body') as NodePath<t.BlockStatement>
      const result = path.scope.generateUidIdentifier('result')
      let returns = 0
      body.traverse({
        Function: (inner) => inner.skip(),
        ReturnStatement(statement) {
          const { argument } = statement.node
          if (!argument) return
          const [evaluate, at] = isCallTo(argument, 'passthrough')
            ? (argument.arguments as [t.ArrowFunctionExpression, t.Expression])
            : hasHookCall(argument) ? [] : [thunk(argument), location(argument)]
          if (!evaluate) return
          const value = unwrap(evaluate.body as t.Expression)
          const items = t.isArrayExpression(value) ? value.elements : null
          const tuple = items?.every((item) => item !== null && t.isExpression(item))
          statement.node.argument = tuple
            ? call('hookTuple', t.cloneNode(result), t.arrayExpression((items as t.Expression[]).map((item) => thunk(item))), at!)
            : call('hookReturn', t.cloneNode(result), evaluate, at!)
          returns++
        },
      })
      if (returns > 0) {
        body.unshiftContainer('body', t.variableDeclaration('const', [t.variableDeclarator(result, call('hookEnter'))]))
      }
    },
  })
}
