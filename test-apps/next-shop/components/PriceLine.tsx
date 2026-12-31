'use client'

import { useEffect, useState } from 'react'

const POINTS = 40
const WIDTH = 360
const HEIGHT = 72
const SMALLEST_RANGE = 80

export function PriceLine({ cents }: { cents: number | undefined }) {
  const [history, setHistory] = useState<number[]>([])

  useEffect(() => {
    if (cents !== undefined) setHistory((previous) => [...previous.slice(1 - POINTS), cents])
  }, [cents])

  const low = Math.min(...history)
  const range = Math.max(SMALLEST_RANGE, Math.max(...history) - low)
  const points = history.map((value, index) => ({
    x: WIDTH - ((history.length - 1 - index) * WIDTH) / (POINTS - 1),
    y: HEIGHT - ((value - low) / range) * HEIGHT,
  }))
  const last = points.at(-1)

  return (
    <svg className="line" viewBox={`-6 -6 ${WIDTH + 12} ${HEIGHT + 12}`} aria-hidden="true">
      <polyline points={points.map(({ x, y }) => `${x},${y}`).join(' ')} />
      {last && <circle cx={last.x} cy={last.y} r="4.5" />}
    </svg>
  )
}
