import { ApiOrder } from './ApiOrder.tsx'
import { DataLibraries } from './libraries/DataLibraries.tsx'
import { LiveBasket } from './LiveBasket.tsx'
import { LiveOrder } from './LiveOrder.tsx'

const ITEMS = [
  { id: 1, productName: 'Desk lamp', quantity: 2 },
  { id: 2, productName: 'Dot grid notebook', quantity: 3 },
]
const FREE_SHIPPING_CENTS = 5000

export function App() {
  return (
    <main>
      <h1>Live basket</h1>
      <LiveBasket items={ITEMS} />
      <ApiOrder />
      <DataLibraries />
      <LiveOrder />
      <p>
        Free shipping over <span id="no-source">{FREE_SHIPPING_CENTS / 100}</span> dollars
      </p>
    </main>
  )
}
