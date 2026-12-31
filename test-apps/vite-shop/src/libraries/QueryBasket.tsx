import { useQuery } from '@tanstack/react-query'
import { formatMoney } from '../format.ts'
import { fetchBasket } from './types.ts'

const URL = '/api/basket/1042'

export function QueryBasket() {
  const { data, refetch } = useQuery({ queryKey: ['basket'], queryFn: () => fetchBasket(URL) })
  const lines = useQuery({
    queryKey: ['basket'],
    queryFn: () => fetchBasket(URL),
    select: (basket) => basket.items.map((item) => ({ name: item.productName, lineCents: item.unitPriceCents * item.quantity })),
  })
  if (!data || !lines.data) return <p>Loading the TanStack Query basket</p>
  const [item] = data.items
  const [line] = lines.data

  return (
    <section>
      <h2>TanStack Query</h2>
      <p>
        Status <span id="query-status">{data.status}</span>, for <span id="query-customer">{data.customer.fullName}</span>
      </p>
      <p>
        First item <span id="query-item">{item?.productName}</span>, checked <span id="query-checked">{item?.checkedAt}</span>
      </p>
      <p>
        <span id="query-line-name">{line?.name}</span> costs <span id="query-line">{formatMoney(line?.lineCents ?? 0)}</span>
      </p>
      <p>
        Fetched <span id="query-requests">{data.requests}</span> times{' '}
        <button id="query-refresh" onClick={() => refetch()}>
          Refresh
        </button>
      </p>
    </section>
  )
}
