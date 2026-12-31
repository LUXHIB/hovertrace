import { useEffect, useState } from 'react'
import type { Shoppers, ShoppersMessage } from './types.ts'

export function useShoppersOnline(): Shoppers | undefined {
  const [shoppers, setShoppers] = useState<Shoppers>()
  useEffect(() => {
    let socket: WebSocket
    let retry: ReturnType<typeof setTimeout>
    const connect = () => {
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
      socket = new WebSocket(`${protocol}://${location.host}/api/live`)
      socket.onmessage = (event: MessageEvent<string>) => {
        const { data } = JSON.parse(event.data) as ShoppersMessage
        setShoppers(data)
      }
      socket.onclose = () => {
        retry = setTimeout(connect, 1000)
      }
    }
    connect()
    return () => {
      clearTimeout(retry)
      socket.onclose = null
      socket.onmessage = null
      if (socket.readyState === WebSocket.CONNECTING) socket.onopen = () => socket.close()
      else socket.close()
    }
  }, [])
  return shoppers
}
