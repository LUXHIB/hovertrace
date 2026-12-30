'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { formatMoney } from '@/lib/format'
import type { SummaryResponse } from '@/lib/summary'
import { Money } from './Money'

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

  return (
    <>
      <dl>
        <dt>Orders</dt>
        <dd id="order-count">{data.orderCount}</dd>
        <dt>Items sold</dt>
        <dd id="items-sold">{data.itemsSold}</dd>
        <dt>Open orders</dt>
        <dd id="open-count">{open.length}</dd>
        <dt>Largest order</dt>
        <dd id="largest">{formatMoney(largest)}</dd>
      </dl>
      <table>
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Customer</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {data.orders.map(({ id, customer, total }) => (
            <tr key={id} id={`row-${id}`}>
              <td>
                <Link href={`/orders/${id}`}>#{id}</Link>
              </td>
              <td className="customer">{`${customer.name}, ${customer.city}`}</td>
              <td>
                <Money cents={total} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
