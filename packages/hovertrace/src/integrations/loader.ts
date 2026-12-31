import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { instrument } from '../transform/index.ts'

interface LoaderContext {
  resourcePath: string
  rootContext: string
  getResolve: (options: object) => (context: string, request: string) => Promise<string>
  async: () => (error: Error | null, code?: string) => void
}

const IMPORT = /\bfrom\s*['"]([^'"]+)['"]/g
const SERVER_DIRECTIVE = /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/|\s)*['"]use server['"]/

async function findActionModules(context: LoaderContext, source: string): Promise<Set<string>> {
  const resolve = context.getResolve({})
  const local = [...new Set([...source.matchAll(IMPORT)].map((match) => match[1]!))].filter((name) => /^[.@~#]/.test(name))
  const checks = local.map(async (name) => {
    try {
      const file = await resolve(dirname(context.resourcePath), name)
      if (!/\.tsx?$/.test(file) || file.includes('/node_modules/')) return []
      return SERVER_DIRECTIVE.test(await readFile(file, 'utf8')) ? [name] : []
    } catch {
      return []
    }
  })
  return new Set((await Promise.all(checks)).flat())
}

export default function loader(this: LoaderContext, source: string) {
  const done = this.async()
  findActionModules(this, source)
    .then((modules) => instrument(source, this.resourcePath, this.rootContext, modules))
    .then(
    (code) => done(null, code),
    (error: Error) => done(error),
  )
}
