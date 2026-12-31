import useSWR from 'swr'
import { fetchBasket } from './types.ts'

export function SwrBasket() {
  const { data, mutate } = useSWR('/api/basket/1042?client=swr', fetchBasket, { revalidateOnFocus: false })
  if (!data) return <p>Loading the SWR basket</p>
  const [item] = data.items

  return (
    <section>
      <h2>SWR</h2>
      <p>
        Status <span id="swr-status">{data.status}</span>, for <span id="swr-customer">{data.customer.fullName}</span> in{' '}
        <span id="swr-city">{data.customer.city}</span>
      </p>
      <p>
        First item <span id="swr-item">{item?.productName}</span>, fetched <span id="swr-requests">{data.requests}</span> times{' '}
        <button id="swr-refresh" onClick={() => mutate()}>
          Refresh
        </button>
      </p>
    </section>
  )
}
