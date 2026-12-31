import { useLiveOrder } from './useLiveOrder.ts'

export function LiveOrder() {
  const [status, items] = useLiveOrder()
  return (
    <p>
      Order 1042 live: <span id="live-order-status">{status ?? 'Waiting'}</span> with{' '}
      <span id="live-order-items">{items ?? 'Waiting'}</span> items
    </p>
  )
}
