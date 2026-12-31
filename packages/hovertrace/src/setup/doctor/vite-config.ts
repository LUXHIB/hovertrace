import { types as t } from '@babel/core'
import { findProperty, parse, viteConfigObject } from '../init/edit.ts'

export interface Plugin {
  name: string
  source?: string
}

export interface Proxy {
  path: string
  target: string
}

export interface ViteConfig {
  imported: boolean
  plugins: Plugin[] | null
  proxies: Proxy[]
}

const FRAMEWORKS = [
  '@vitejs/plugin-react',
  '@vitejs/plugin-react-swc',
  '@vitejs/plugin-react-oxc',
  '@vitejs/plugin-vue',
  '@vitejs/plugin-vue-jsx',
  '@sveltejs/vite-plugin-svelte',
  '@sveltejs/kit/vite',
  'vite-plugin-solid',
  '@preact/preset-vite',
  '@react-router/dev/vite',
  '@tanstack/react-start/plugin/vite',
  '@tanstack/router-plugin/vite',
]

export const isFramework = ({ source }: Plugin) => source !== undefined && FRAMEWORKS.includes(source)
export const isHovertrace = ({ source }: Plugin) => source === 'hovertrace/vite'

function requireSource(node: t.Node | null | undefined): string | undefined {
  if (t.isCallExpression(node) && t.isIdentifier(node.callee, { name: 'require' }) && t.isStringLiteral(node.arguments[0])) return node.arguments[0].value
  return undefined
}

function importedNames(ast: t.File): Map<string, string> {
  const names = new Map<string, string>()
  for (const statement of ast.program.body) {
    if (t.isImportDeclaration(statement)) {
      for (const specifier of statement.specifiers) names.set(specifier.local.name, statement.source.value)
    }
    if (!t.isVariableDeclaration(statement)) continue
    for (const { id, init } of statement.declarations) {
      const source = requireSource(init)
      if (!source) continue
      if (t.isIdentifier(id)) names.set(id.name, source)
      if (t.isObjectPattern(id)) {
        for (const property of id.properties) {
          if (t.isObjectProperty(property) && t.isIdentifier(property.value)) names.set(property.value.name, source)
        }
      }
    }
  }
  return names
}

function resolve(ast: t.File, node: t.Node | null | undefined): t.Node | null | undefined {
  if (!t.isIdentifier(node)) return node
  for (const statement of ast.program.body) {
    if (!t.isVariableDeclaration(statement)) continue
    const found = statement.declarations.find(({ id }) => t.isIdentifier(id, { name: node.name }))
    if (found) return found.init
  }
  return node
}

function calleeName(node: t.Node): string | undefined {
  if (t.isIdentifier(node)) return node.name
  if (t.isMemberExpression(node)) return calleeName(node.object)
  return undefined
}

function pluginList(ast: t.File, node: t.Node | null | undefined, names: Map<string, string>): Plugin[] {
  const value = resolve(ast, node)
  if (t.isArrayExpression(value)) return value.elements.flatMap((element) => pluginList(ast, element, names))
  if (t.isSpreadElement(value)) return pluginList(ast, value.argument, names)
  if (t.isLogicalExpression(value)) return pluginList(ast, value.right, names)
  if (t.isConditionalExpression(value)) return pluginList(ast, value.consequent, names)
  if (t.isCallExpression(value)) {
    const name = calleeName(value.callee)
    if (name) return [{ name, source: names.get(name) }]
  }
  return [{ name: '(unknown)' }]
}

function text(node: t.Node | null | undefined): string | undefined {
  if (t.isStringLiteral(node)) return node.value
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) return node.quasis[0]?.value.cooked ?? undefined
  return undefined
}

function proxyList(ast: t.File, config: t.ObjectExpression): Proxy[] {
  const server = resolve(ast, findProperty(config, 'server')?.value)
  const proxy = t.isObjectExpression(server) ? resolve(ast, findProperty(server, 'proxy')?.value) : undefined
  if (!t.isObjectExpression(proxy)) return []
  return proxy.properties.flatMap((property) => {
    if (!t.isObjectProperty(property) || property.computed) return []
    const path = t.isIdentifier(property.key) ? property.key.name : text(property.key)
    const value = resolve(ast, property.value)
    const target = t.isObjectExpression(value) ? text(findProperty(value, 'target')?.value) : text(value)
    return path && target ? [{ path, target }] : []
  })
}

export function readViteConfig(source: string, file: string): ViteConfig {
  const ast = parse(source, file)
  const names = importedNames(ast)
  const imported = [...names.values()].includes('hovertrace/vite')
  const { config } = viteConfigObject(ast)
  if (!config) return { imported, plugins: null, proxies: [] }
  const plugins = findProperty(config, 'plugins')
  const list = plugins ? pluginList(ast, plugins.value, names) : []
  const readable = !plugins || t.isArrayExpression(resolve(ast, plugins.value))
  return { imported, plugins: readable ? list : null, proxies: proxyList(ast, config) }
}
