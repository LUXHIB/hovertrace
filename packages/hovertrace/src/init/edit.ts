import { parseSync, traverse, types as t } from '@babel/core'

interface Insertion {
  at: number
  text: string
}

function parse(source: string, file: string): t.File {
  const plugins: ('jsx' | 'typescript')[] = /\.[cm]?ts$/.test(file) ? ['typescript'] : file.endsWith('.tsx') ? ['typescript', 'jsx'] : ['jsx']
  const ast = parseSync(source, { filename: file, babelrc: false, configFile: false, sourceType: 'unambiguous', parserOpts: { plugins } })
  if (!ast) throw new Error(`Could not read ${file}`)
  return ast
}

function insert(source: string, insertions: Insertion[]): string {
  return [...insertions]
    .sort((first, second) => second.at - first.at)
    .reduce((text, { at, text: added }) => text.slice(0, at) + added + text.slice(at), source)
}

function importLine(ast: t.File, source: string, name: string, module: string, commonJs = false): Insertion {
  const first = ast.program.body.find((node) => t.isImportDeclaration(node))
  const sample = first ? source.slice(first.start!, first.end!) : source
  const quote = sample.includes("'") && !(first && sample.includes('"')) ? "'" : '"'
  const semicolon = first ? sample.endsWith(';') : /;\s*$/m.test(source)
  const path = `${quote}${module}${quote}`
  const statement = commonJs ? `const { ${name} } = require(${path})` : `import { ${name} } from ${path}`
  const directive = ast.program.directives.at(-1)
  const at = first?.start ?? (directive ? directive.end! : (ast.program.interpreter?.end ?? 0))
  const separated = !first && at > 0
  return { at, text: `${separated ? '\n' : ''}${statement}${semicolon ? ';' : ''}${separated ? '' : '\n'}` }
}

export function editConfig(source: string, file: string): string | null {
  const ast = parse(source, file)
  let target: t.Node | undefined
  let commonJs = false
  for (const node of ast.program.body) {
    if (t.isExportDefaultDeclaration(node) && !t.isClassDeclaration(node.declaration)) target = node.declaration
    if (!t.isExpressionStatement(node) || !t.isAssignmentExpression(node.expression)) continue
    const { left, right } = node.expression
    if (t.isMemberExpression(left) && t.isIdentifier(left.object, { name: 'module' }) && t.isIdentifier(left.property, { name: 'exports' })) {
      target = right
      commonJs = true
    }
  }
  if (!target) return null
  return insert(source, [
    importLine(ast, source, 'withHovertrace', 'hovertrace/next', commonJs),
    { at: target.start!, text: 'withHovertrace(' },
    { at: target.end!, text: ')' },
  ])
}

export function editLayout(source: string, file: string): string | null {
  const ast = parse(source, file)
  const bodies: t.JSXElement[] = []
  traverse(ast, {
    JSXElement({ node }) {
      if (t.isJSXIdentifier(node.openingElement.name, { name: 'body' }) && node.closingElement) bodies.push(node)
    },
  })
  if (bodies.length === 0) return null
  const insertions = bodies.map(({ openingElement, closingElement }): Insertion => {
    const end = closingElement!.start!
    const lineStart = source.lastIndexOf('\n', end - 1) + 1
    const ownLine = source.slice(lineStart, end).trim() === ''
    const indent = /^[^\S\n]*\n([^\S\n]*)\S/.exec(source.slice(openingElement.end!, end))?.[1]
    return ownLine ? { at: lineStart, text: `${indent ?? `${source.slice(lineStart, end)}  `}<Inspector />\n` } : { at: end, text: '<Inspector />' }
  })
  return insert(source, [importLine(ast, source, 'Inspector', 'hovertrace/inspector'), ...insertions])
}
