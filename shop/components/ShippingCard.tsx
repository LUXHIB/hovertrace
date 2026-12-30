'use client'

import { useState } from 'react'
import { formatMoney } from '@/lib/format'

interface Props {
  city: string
  order: { status: string; shippingCents: number }
}

export function ShippingCard({ city, order }: Props) {
  const [open, setOpen] = useState(true)
  const { shippingCents, status } = order

  return (
    <section>
      <h2>Shipping</h2>
      <button type="button" onClick={() => setOpen(!open)}>
        {open ? 'Hide' : 'Show'}
      </button>
      {open && (
        <dl>
          <dt>City</dt>
          <dd id="ship-city">{city}</dd>
          <dt>Cost</dt>
          <dd id="ship-cost">{formatMoney(shippingCents)}</dd>
          <dt>Status</dt>
          <dd id="ship-status">{status === 'paid' ? 'Ready to ship' : 'Waiting for payment'}</dd>
        </dl>
      )}
    </section>
  )
}
