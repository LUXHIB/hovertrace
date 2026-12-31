import type { Earlier } from './sections.ts'

const MAX_EARLIER = 5
const MAX_TEXT = 80

interface Values {
  current: Earlier
  earlier: Earlier[]
}

function textOf(target: Element): string {
  const text = (target.textContent ?? '').replace(/\s+/g, ' ').trim()
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text
}

export function createHistory(selector: string, onChange: (target: Element) => void) {
  const values = new WeakMap<Element, Values>()

  const observer = new MutationObserver((records) => {
    const changed = new Set<Element>()
    for (const { target } of records) {
      const traced = (target instanceof Element ? target : target.parentElement)?.closest(selector)
      if (traced) changed.add(traced)
    }
    const at = Date.now()
    for (const target of changed) {
      const text = textOf(target)
      const known = values.get(target)
      if (known?.current.text === text) continue
      const earlier = known ? [known.current, ...known.earlier].slice(0, MAX_EARLIER) : []
      values.set(target, { current: { text, at }, earlier })
      if (known) onChange(target)
    }
  })

  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-origin', 'data-untraced'],
  })

  return {
    earlier: (target: Element): Earlier[] => values.get(target)?.earlier ?? [],
    stop: () => observer.disconnect(),
  }
}
