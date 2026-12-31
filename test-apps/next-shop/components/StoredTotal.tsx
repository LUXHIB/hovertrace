'use client'

import { useEffect, useState } from 'react'
import type { SummaryResponse } from '@/lib/summary'

export function StoredTotal() {
  const [count, setCount] = useState(0)

  useEffect(() => {
    fetch('/api/summary')
      .then((response) => response.json())
      .then((summary: SummaryResponse) => setCount(summary.orderCount))
  }, [])

  return <span>{count}</span>
}
