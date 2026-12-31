import type { CodeLocation, DatabaseRead, MessageRead } from '../tracing/reads.ts'

export interface Earlier {
  text: string
  at: number
}

export function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, ...children: (Node | string)[]) {
  const node = document.createElement(tag)
  node.append(...children)
  return node
}

const time = (at: number) => new Date(at).toLocaleTimeString()

function describe({ table, column, operation }: DatabaseRead): string {
  if (operation === 'rows') return `${table}: number of rows returned`
  const field = column ? `${table}.${column}` : table
  return operation ? `${operation}(${field})` : field
}

function formatDuration(durationMs: number): string {
  return durationMs < 1 ? `${durationMs.toFixed(2)} ms` : durationMs < 100 ? `${durationMs.toFixed(1)} ms` : `${Math.round(durationMs)} ms`
}

const TABLE = /\b(?:from|into|update|join)\s+((?:"[^"]+"|`[^`]+`|[\w$]+)(?:\.(?:"[^"]+"|`[^`]+`|[\w$]+))*)/i

function queryLabel(sql: string): string {
  const verb = /^\s*(\w+)/.exec(sql)?.[1]?.toUpperCase() ?? 'SQL'
  const table = TABLE.exec(sql)?.[1]?.replace(/["`]/g, '').split('.').at(-1)
  return table ? `${verb} ${table}` : verb
}

function queryList(reads: DatabaseRead[]): Node[] {
  const durations = new Map<string, Set<number>>()
  for (const { queries } of reads) {
    for (const { sql, durationMs } of queries ?? []) durations.set(sql, (durations.get(sql) ?? new Set()).add(durationMs))
  }
  return [...durations].map(([sql, times]) => {
    const timing = [...times].slice(-3).map(formatDuration).join(', ')
    const summary = element('summary', queryLabel(sql), element('small', times.size > 3 ? `${timing}, …` : timing))
    const details = element('details', summary, element('pre', sql))
    details.className = 'hovertrace-query'
    return details
  })
}

export function databaseList(reads: DatabaseRead[]): Node[] {
  const columns = [...Map.groupBy(reads, describe)].map(([name, group]) => {
    const values = group
      .filter(({ value }) => value !== null)
      .map(({ value, rowId }) => element('li', value!, element('small', rowId === null ? '' : `row ${rowId}`)))
    return element('div', element('code', name), element('ul', ...values))
  })
  return [...columns, ...queryList(reads)]
}

export function messageList(reads: MessageRead[]): Node[] {
  return [...Map.groupBy(reads, ({ source }) => source)].map(([source, group]) => {
    const lines = group.map(({ path, value, labels, receivedAt }) => {
      const field = value === null ? path : `${path} = ${value}`
      const detail = [...new Set(labels), time(receivedAt)].join(', ')
      return element('li', field, element('small', detail))
    })
    return element('div', element('code', source), element('ul', ...lines))
  })
}

export function codeList(code: CodeLocation[]): Node[] {
  return code.map(({ file, line, label, source }) => {
    const link = element('a', label)
    link.dataset.file = file
    link.dataset.line = String(line)
    return element('div', link, element('pre', source))
  })
}

export function earlierList(earlier: Earlier[]): Node[] {
  if (earlier.length === 0) return []
  const list = element('ul', ...earlier.map(({ text, at }) => element('li', text, element('small', time(at)))))
  list.className = 'hovertrace-earlier'
  return [list]
}
