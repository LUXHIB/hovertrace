import type { CodeLocation, DatabaseRead, MessageRead } from './reads.ts'
import type { Origins } from './resolve.ts'

const STYLE = `
.hovertrace { position: fixed; z-index: 2147483647; width: min(27rem, calc(100vw - 20px)); max-height: calc(100vh - 20px); overflow: auto; padding: 4px 20px; color: #e8eeea; background: #18211d; border-radius: 8px; box-shadow: 0 12px 32px rgb(24 33 29 / .25); font: 14px/1.5 system-ui, sans-serif; text-align: left; }
.hovertrace[hidden] { display: none; }
.hovertrace section { margin: 0; padding: 14px 0; }
.hovertrace section + section { border-top: 1px solid #35423b; }
.hovertrace h2 { margin: 0 0 4px; color: #a3b3aa; font: 500 13px/1.5 system-ui, sans-serif; }
.hovertrace code, .hovertrace pre { font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.hovertrace pre { margin: 2px 0 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.hovertrace code, .hovertrace a { color: #7fdcb8; }
.hovertrace p { margin: 2px 0 6px; }
.hovertrace ul { display: flex; flex-wrap: wrap; gap: 4px 20px; margin: 2px 0 8px; padding: 0; list-style: none; }
.hovertrace small { margin-left: 6px; color: #a3b3aa; }
[data-hovertraced] { background: #dcf1e8 !important; box-shadow: 0 0 0 3px #dcf1e8 !important; border-radius: 2px; }`

function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, ...children: (Node | string)[]) {
  const node = document.createElement(tag)
  node.append(...children)
  return node
}

function describe({ table, column, operation }: DatabaseRead): string {
  if (operation === 'rows') return `${table}: number of rows returned`
  const field = column ? `${table}.${column}` : table
  return operation ? `${operation}(${field})` : field
}

function databaseList(reads: DatabaseRead[]): Node[] {
  const groups = Map.groupBy(reads, describe)
  return [...groups].map(([name, group]) => {
    const values = group
      .filter(({ value }) => value !== null)
      .map(({ value, rowId }) => element('li', value!, element('small', rowId === null ? '' : `row ${rowId}`)))
    return element('div', element('code', name), element('ul', ...values))
  })
}

function messageList(reads: MessageRead[]): Node[] {
  return [...Map.groupBy(reads, ({ source }) => source)].map(([source, group]) => {
    const lines = group.map(({ path, value, labels, receivedAt }) => {
      const field = value === null ? path : `${path} = ${value}`
      const detail = [...new Set(labels), new Date(receivedAt).toLocaleTimeString()].join(', ')
      return element('li', field, element('small', detail))
    })
    return element('div', element('code', source), element('ul', ...lines))
  })
}

function codeList(code: Origins['code']): Node[] {
  return code.map(({ file, line, label, source }) => {
    const link = element('a', label)
    link.href = `vscode://file${encodeURI(file)}:${line}`
    return element('div', link, element('pre', source))
  })
}

export function createPanel() {
  const style = element('style', STYLE)
  const panel = element('aside')
  panel.className = 'hovertrace'
  panel.hidden = true
  document.head.append(style)
  document.body.append(panel)
  let marked: HTMLElement | null = null

  function hide() {
    marked?.removeAttribute('data-hovertraced')
    marked = null
    panel.hidden = true
  }

  function place(target: HTMLElement) {
    const gap = 10
    const box = target.getBoundingClientRect()
    const fitsRight = box.right + panel.offsetWidth + gap * 2 <= innerWidth
    const fitsLeft = box.left - panel.offsetWidth - gap * 2 >= 0
    const beside = fitsRight || fitsLeft
    const left = fitsRight
      ? box.right + gap
      : fitsLeft
        ? box.left - panel.offsetWidth - gap
        : Math.min(box.left, innerWidth - panel.offsetWidth - gap)
    const below = box.bottom + gap + panel.offsetHeight <= innerHeight
    const top = beside ? box.top - gap : below ? box.bottom + gap : box.top - panel.offsetHeight - gap
    panel.style.left = `${Math.max(gap, left)}px`
    panel.style.top = `${Math.max(gap, Math.min(top, innerHeight - panel.offsetHeight - gap))}px`
  }

  function display(target: HTMLElement, steps: [string, Node[]][]) {
    hide()
    marked = target
    target.setAttribute('data-hovertraced', '')
    panel.replaceChildren(
      ...steps.filter(([, content]) => content.length > 0).map(([title, content]) => element('section', element('h2', title), ...content)),
    )
    panel.hidden = false
    place(target)
  }

  function show(target: HTMLElement, { messages, responses, code, database }: Origins) {
    const sources = Map.groupBy(responses, ({ source }) => source)
    display(target, [
      ['Live message', messageList(messages)],
      ['Arrived through', [...sources].map(([source, items]) =>
        element('div', element('code', source), element('pre', items.map(({ path }) => path).join('\n'))),
      )],
      ['Code', codeList(code)],
      ['Database', databaseList(database)],
    ])
  }

  function showUntraced(target: HTMLElement, location: CodeLocation) {
    const gaps = element('a', 'Known gaps')
    gaps.href = 'https://github.com/juliusmarkwei/hovertrace#known-gaps'
    gaps.target = '_blank'
    gaps.rel = 'noreferrer'
    display(target, [
      ['No source found', [
        element('p', 'Hovertrace follows Prisma and Drizzle queries and live messages. Values from another database or an outside API, and values written in your code, have no source to show yet.'),
        element('p', gaps),
      ]],
      ['Code', codeList([location])],
    ])
  }

  function showFailure(target: HTMLElement) {
    display(target, [
      ['Trace not loaded', [
        element('p', 'Reload the page to trace this value again.'),
        element('p', 'If that does not help, check that your sign-in lets ', element('code', '/api/hovertrace/*'), ' through.'),
      ]],
    ])
  }

  return { show, showUntraced, showFailure, hide, contains: (node: Node) => panel.contains(node), remove: () => (panel.remove(), style.remove()) }
}
