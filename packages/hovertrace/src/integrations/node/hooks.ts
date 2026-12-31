import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { compile, isAppFile, type Format } from './compile.ts'

interface LoadResult {
  format?: string | null
  source?: string | ArrayBuffer | Uint8Array | null
  shortCircuit?: boolean
}
type NextLoad = (url: string, context?: object) => Promise<LoadResult>

let root = process.cwd()

export function initialize(data: { root?: string } | undefined) {
  if (data?.root) root = data.root
}

export async function load(url: string, context: object, nextLoad: NextLoad): Promise<LoadResult> {
  const result = await nextLoad(url, context)
  const format = /^(module|commonjs)(-typescript)?$/.exec(result.format ?? '')?.[1] as Format | undefined
  if (!format || !url.startsWith('file:')) return result
  const file = fileURLToPath(url)
  if (!isAppFile(file)) return result
  if (format === 'commonjs') return { format, source: null, shortCircuit: true }
  try {
    return { format, source: compile(await readFile(file, 'utf8'), file, root, format), shortCircuit: true }
  } catch {
    return result
  }
}
