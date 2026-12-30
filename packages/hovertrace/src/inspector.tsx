'use client'

import { useEffect } from 'react'
import { createPanel } from './panel.ts'
import { resolveOrigins } from './resolve.ts'

const TRACED = '[data-origin], [data-untraced]'

export function Inspector() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    const panel = createPanel()
    let current: Element | null = null
    let pinned = false
    const changes = new MutationObserver(() => current instanceof HTMLElement && !pinned && void render(current))

    function close() {
      changes.disconnect()
      current = null
      pinned = false
      panel.hide()
    }

    async function open(target: HTMLElement) {
      if (target === current) return
      changes.disconnect()
      current = target
      changes.observe(target, { attributes: true, attributeFilter: ['data-origin', 'data-untraced'] })
      await render(target)
    }

    async function render(target: HTMLElement) {
      const { origin, untraced } = target.dataset
      if (origin === undefined) {
        if (untraced === undefined) panel.hide()
        else panel.showUntraced(target, JSON.parse(untraced))
        return
      }
      const origins = await resolveOrigins(origin).catch(() => null)
      if (current !== target || origin !== target.dataset.origin) return
      if (origins) panel.show(target, origins)
      else panel.showFailure(target)
    }

    function onPointerOver(event: PointerEvent) {
      if (pinned || !(event.target instanceof Element)) return
      const target = event.target.closest<HTMLElement>(TRACED)
      if (target) void open(target)
      else if (!panel.contains(event.target)) close()
    }

    function onClick(event: MouseEvent) {
      if (!(event.target instanceof Element) || panel.contains(event.target)) return
      const target = event.target.closest<HTMLElement>(TRACED)
      if (event.altKey && target) {
        event.preventDefault()
        event.stopPropagation()
        void open(target)
        pinned = true
      } else {
        close()
      }
    }

    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && close()
    document.addEventListener('pointerover', onPointerOver)
    document.addEventListener('click', onClick, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      changes.disconnect()
      document.removeEventListener('pointerover', onPointerOver)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('keydown', onKeyDown)
      panel.remove()
    }
  }, [])

  return null
}
