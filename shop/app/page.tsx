import Link from 'next/link'
import { Summary } from '@/components/Summary'

export default function Home() {
  return (
    <main>
      <h1>Orders</h1>
      <Link href="/live">Live prices</Link>
      <Summary />
    </main>
  )
}
