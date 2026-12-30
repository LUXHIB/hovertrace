import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Money } from '@/components/Money'
import { ShippingCard } from '@/components/ShippingCard'
import { formatDate } from '@/lib/format'
import { lineTotal, orderTotal } from '@/lib/pricing'
import { prisma } from '@/lib/prisma'

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const order = await prisma.order.findUnique({
    where: { id: Number(id) },
    include: { customer: true, items: { orderBy: { id: 'asc' } } },
  })
  if (!order) notFound()

  const total = orderTotal(order)

  return (
    <main>
      <Link href="/">All orders</Link>
      <h1>Order {order.id}</h1>
      <p id="placed">
        {order.customer.fullName} on {formatDate(order.placedOn)}
      </p>
      <table>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id} id={`item-${item.id}`}>
              <td className="name">{item.productName}</td>
              <td className="quantity">{item.quantity}</td>
              <td>
                <Money cents={lineTotal(item)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl>
        <dt>Discount</dt>
        <dd id="discount">{order.discountPercent}%</dd>
        <dt>Total</dt>
        <dd id="total">
          <Money cents={total} />
        </dd>
      </dl>
      <ShippingCard city={order.customer.city} order={{ status: order.status, shippingCents: order.shippingCents }} />
    </main>
  )
}
