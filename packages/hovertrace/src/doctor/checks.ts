import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type Mark = 'ok' | 'problem' | 'note'
export type Group = 'Install' | 'Setup' | 'Data sources' | 'Live'
export const GROUPS: Group[] = ['Install', 'Setup', 'Data sources', 'Live']

export interface Check {
  group: Group
  mark: Mark
  text: string
  fix?: string
}

export class Checks {
  readonly list: Check[] = []
  group: Group = 'Install'

  ok(text: string) {
    this.list.push({ group: this.group, mark: 'ok', text })
  }

  note(text: string) {
    this.list.push({ group: this.group, mark: 'note', text })
  }

  problem(text: string, fix: string) {
    this.list.push({ group: this.group, mark: 'problem', text, fix })
  }
}

export const read = (root: string, file: string) => readFileSync(join(root, file), 'utf8')

export const rendersInspector = (source: string) => source.includes('hovertrace/inspector') && /<Inspector\b/.test(source)

const SKIPPED = /(^|[\\/])(node_modules|\.next|dist|build|\.git)([\\/]|$)/

export function findInspector(root: string, folders: string[]): string | undefined {
  for (const folder of folders) {
    if (!existsSync(join(root, folder))) continue
    const files = readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.[jt]sx?$/.test(file) && !SKIPPED.test(file))
      .map((file) => join(folder, file))
      .sort()
    const found = files.find((file) => rendersInspector(read(root, file)))
    if (found) return found
  }
  return undefined
}
