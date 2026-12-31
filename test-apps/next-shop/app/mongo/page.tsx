import { Money } from '@/components/Money'
import { connectMongo, Customer, Order, type MongoCustomer } from '@/lib/mongo'
import { orderTotal } from '@/lib/pricing'

export const dynamic = 'force-dynamic'

const ORDER_1042 = '64b000000000000000001042'
const TOMAS = '64b000000000000000000008'

export default async function MongoPage() {
  await connectMongo()
  const order = await Order.findById(ORDER_1042).populate<{ customer: MongoCustomer }>('customer').lean()
  if (!order) throw new Error('Run `pnpm mongo:seed` first.')
  const open = await Order.findOne({ status: 'open' })
  const customer = await Customer.findById(TOMAS)
  const orderCount = await Order.countDocuments()
  const [shipping] = await Order.aggregate<{ total: number }>([{ $group: { _id: null, total: { $sum: '$shippingCents' } } }])

  return (
    <main>
      <h1>Read with Mongoose</h1>
      <dl className="card rows">
        <dt>Order total</dt>
        <dd id="mongo-total">
          <Money cents={orderTotal(order)} />
        </dd>
        <dt>Populated customer</dt>
        <dd id="mongo-customer">{order.customer.fullName}</dd>
        <dt>Open order status</dt>
        <dd id="mongo-status">{open?.status}</dd>
        <dt>Customer document</dt>
        <dd id="mongo-city">{customer?.city}</dd>
        <dt>Order count</dt>
        <dd id="mongo-count">{orderCount}</dd>
        <dt>Shipping charged</dt>
        <dd id="mongo-shipping">
          <Money cents={shipping?.total ?? 0} />
        </dd>
      </dl>
    </main>
  )
}
