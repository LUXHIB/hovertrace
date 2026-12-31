'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { formatMoney } from '@/lib/format'
import type { SummaryResponse } from '@/lib/summary'
import { Money } from './Money'
import { ProductArt } from './ProductArt'

export function Summary() {
  const [data, setData] = useState<SummaryResponse | null>(null)

  useEffect(() => {
    fetch('/api/summary')
      .then((response) => response.json())
      .then(setData)
  }, [])

  const largest = useMemo(() => Math.max(...(data?.orders ?? []).map((order) => order.total)), [data])

  if (!data) return <p>Loading orders…</p>

  const open = data.orders.filter((order) => order.status === 'open')
  let paid = 0
  const byStatus: Record<string, number> = {}
  for (const order of data.orders) {
    if (order.status === 'paid') paid++
    byStatus[order.status] = (byStatus[order.status] ?? 0) + order.total
  }

  return (
    <>
      <dl className="stats">
        <div>
          <dt>Orders</dt>
          <dd id="order-count">{data.orderCount}</dd>
        </div>
        <div>
          <dt>Items sold</dt>
          <dd id="items-sold">{data.itemsSold}</dd>
        </div>
        <div>
          <dt>Open orders</dt>
          <dd id="open-count">{open.length}</dd>
        </div>
        <div>
          <dt>Paid orders</dt>
          <dd id="paid-count">{paid}</dd>
        </div>
        <div>
          <dt>Open order value</dt>
          <dd id="open-value">{formatMoney(byStatus.open ?? 0)}</dd>
        </div>
        <div>
          <dt>Orders listed</dt>
          <dd id="order-rows">{data.orders.length}</dd>
        </div>
        <div>
          <dt>Largest order</dt>
          <dd id="largest">{formatMoney(largest)}</dd>
        </div>
      </dl>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Customer</th>
              <th scope="col" className="thumbs-cell">Items</th>
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.orders.map(({ id, customer, products, total }) => (
              <tr key={id} id={`row-${id}`}>
                <td>
                  <Link href={`/orders/${id}`}>#{id}</Link>
                </td>
                <td>
                  <span className="customer">{`${customer.name}, ${customer.city}`}</span>
                </td>
                <td className="thumbs-cell">
                  <div className="thumbs">
                    {products.map((product) => (
                      <ProductArt key={product} product={product} />
                    ))}
                  </div>
                </td>
                <td>
                  <Money cents={total} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
