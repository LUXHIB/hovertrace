export const EDITORS = {
  vscode: 'VS Code',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
  zed: 'Zed',
  webstorm: 'WebStorm',
  intellij: 'IntelliJ IDEA',
} as const

export type Editor = keyof typeof EDITORS

export interface HovertraceOptions {
  /** Editor that code links open in. Falls back to the HOVERTRACE_EDITOR environment variable, then VS Code. */
  editor?: Editor
}

export const DEFAULT_EDITOR: Editor = 'vscode'

export function isEditor(value: unknown): value is Editor {
  return typeof value === 'string' && Object.hasOwn(EDITORS, value)
}

function normalize(file: string): string {
  const path = file.replaceAll('\\', '/')
  return path.startsWith('/') ? path : `/${path}`
}

export function editorUrl(editor: Editor, file: string, line: number): string {
  const path = normalize(file)
  switch (editor) {
    case 'webstorm':
    case 'intellij':
      return `${editor === 'intellij' ? 'idea' : 'webstorm'}://open?file=${encodeURIComponent(file)}&line=${line}`
    default:
      return `${editor}://file${encodeURI(path)}:${line}`
  }
}

export function configuredEditor(value: string | undefined, source: string): Editor | undefined {
  if (value === undefined || value === '') return undefined
  const name = value.trim().toLowerCase()
  if (isEditor(name)) return name
  console.warn(`[hovertrace] Unknown editor "${value}" in ${source}. Use one of: ${Object.keys(EDITORS).join(', ')}.`)
  return undefined
}
