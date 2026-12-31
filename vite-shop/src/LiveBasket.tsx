import { useEffect, useState } from 'react'
import { formatMoney } from './format.ts'
import { LIVE_PATH, type Quote, type QuoteMessage } from './live.ts'

interface Props {
  items: { id: number; productName: string; quantity: number }[]
}

export function LiveBasket({ items }: Props) {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})

  useEffect(() => {
    const socket = new WebSocket(`ws://${location.host}${LIVE_PATH}`)
    socket.onmessage = (event: MessageEvent<string>) => {
      const { data } = JSON.parse(event.data) as QuoteMessage
      setQuotes((previous) => ({ ...previous, [data.product]: data }))
    }
    return () => socket.close()
  }, [])

  let total = 0
  for (const item of items) {
    total += (quotes[item.productName]?.priceCents ?? 0) * item.quantity
  }

  return (
    <>
      <p>
        Total at live prices <span id="live-total">{formatMoney(total)}</span>
      </p>
      <ul>
        {items.map((item) => {
          const quote = quotes[item.productName]
          return (
            <li key={item.id} id={`live-${item.id}`}>
              {item.productName} <span className="price">{quote ? formatMoney(quote.priceCents) : 'Waiting'}</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}
