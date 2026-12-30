'use client'

import { useEffect, useState } from 'react'
import { formatMoney } from '@/lib/format'
import { LIVE_URL, type Quote, type QuoteMessage } from '@/lib/live'

interface Props {
  items: { id: number; productName: string; quantity: number }[]
}

export function LiveBasket({ items }: Props) {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})

  useEffect(() => {
    const socket = new WebSocket(LIVE_URL)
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
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Quantity</th>
            <th>Live price</th>
            <th>Change</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const quote = quotes[item.productName]
            return (
              <tr key={item.id} id={`live-${item.id}`}>
                <td className="name">{item.productName}</td>
                <td className="quantity">{item.quantity}</td>
                <td className="price">{quote ? formatMoney(quote.priceCents) : 'Waiting'}</td>
                <td className="change">{quote ? formatMoney(quote.changeCents) : 'Waiting'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <dl>
        <dt>Basket at live prices</dt>
        <dd id="live-total">{formatMoney(total)}</dd>
      </dl>
    </>
  )
}
