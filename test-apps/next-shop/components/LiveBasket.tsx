'use client'

import { useEffect, useState } from 'react'
import { formatMoney } from '@/lib/format'
import { LIVE_URL, type Quote, type QuoteMessage } from '@/lib/live'
import { PriceLine } from './PriceLine'
import { ProductArt } from './ProductArt'

interface Props {
  items: { id: number; productName: string; quantity: number }[]
}

function direction(quote: Quote | undefined): 'up' | 'down' | undefined {
  if (!quote || quote.changeCents === 0) return undefined
  return quote.changeCents > 0 ? 'up' : 'down'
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
      <dl className="total">
        <dt>Total at live prices</dt>
        <dd id="live-total">{formatMoney(total)}</dd>
      </dl>
      <div className="card live">
        <table>
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">Live price</th>
              <th scope="col">Change</th>
              <th scope="col" className="line-cell">Recent prices</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const quote = quotes[item.productName]
              return (
                <tr key={item.id} id={`live-${item.id}`}>
                  <td>
                    <div className="product">
                      <ProductArt product={item.productName} />
                      <div>
                        <span className="name">{item.productName}</span>
                        <small>
                          Quantity <span className="quantity">{item.quantity}</span>
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="price">{quote ? formatMoney(quote.priceCents) : 'Waiting'}</span>
                  </td>
                  <td>
                    <span className="change" data-direction={direction(quote)}>
                      {quote ? formatMoney(quote.changeCents) : 'Waiting'}
                    </span>
                  </td>
                  <td className="line-cell">
                    <PriceLine cents={quote?.priceCents} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
