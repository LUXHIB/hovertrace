import { useEffect, useState } from 'react'
import { LIVE_ORDER_PATH, type OrderMessage } from './live.ts'

export function useLiveOrder() {
  const [status, setStatus] = useState<string>()
  const [items, setItems] = useState<number>()
  useEffect(() => {
    const socket = new WebSocket(`ws://${location.host}${LIVE_ORDER_PATH}`)
    socket.onmessage = (event: MessageEvent<string>) => {
      const { data } = JSON.parse(event.data) as OrderMessage
      setStatus(data.status)
      setItems(data.items)
    }
    return () => socket.close()
  }, [])
  return [status, items] as const
}
