import Link from 'next/link'
import { LiveBasket } from '@/components/LiveBasket'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export default async function LivePage() {
  const items = await prisma.orderItem.findMany({ where: { orderId: 1042 }, orderBy: { id: 'asc' } })

  return (
    <main>
      <Link href="/">All orders</Link>
      <h1>Live prices</h1>
      <LiveBasket items={items} />
    </main>
  )
}
