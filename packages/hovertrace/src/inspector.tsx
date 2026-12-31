'use client'

import { useEffect } from 'react'

export function Inspector() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      let stop: (() => void) | undefined
      let active = true
      void import('./watch.ts').then(({ watch }) => {
        if (active) stop = watch()
      })
      return () => {
        active = false
        stop?.()
      }
    }
  }, [])

  return null
}
