import { notFound } from 'next/navigation'
import { Money } from '@/components/Money'
import { ProductArt } from '@/components/ProductArt'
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
      <h1>Order {order.id}</h1>
      <p id="placed">
        {order.customer.fullName} on {formatDate(order.placedOn)}
      </p>
      <div className="split">
        <div className="card">
          <table>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id} id={`item-${item.id}`}>
                  <td>
                    <div className="product">
                      <ProductArt product={item.productName} />
                      <div>
                        <span className="name">{item.productName}</span>
                        <small>
                          Quantity <span className="quantity">{item.quantity}</span>
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <Money cents={lineTotal(item)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="rows">
            <dt>Discount</dt>
            <dd id="discount">{order.discountPercent}%</dd>
            <dt className="sum">Total</dt>
            <dd id="total" className="sum">
              <Money cents={total} />
            </dd>
          </dl>
        </div>
        <ShippingCard city={order.customer.city} order={{ status: order.status, shippingCents: order.shippingCents }} />
      </div>
    </main>
  )
}
