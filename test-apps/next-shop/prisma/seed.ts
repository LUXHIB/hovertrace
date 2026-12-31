import { prisma } from '../lib/prisma'

await prisma.orderItem.deleteMany()
await prisma.order.deleteMany()
await prisma.customer.deleteMany()

await prisma.customer.createMany({
  data: [
    { id: 7, fullName: 'Maya Chen', city: 'Lisbon' },
    { id: 8, fullName: 'Tomas Rivera', city: 'Porto' },
  ],
})
await prisma.order.createMany({
  data: [
    { id: 1042, customerId: 7, placedOn: new Date('2026-12-18'), status: 'paid', discountPercent: 10, shippingCents: 650 },
    { id: 1043, customerId: 8, placedOn: new Date('2026-12-20'), status: 'open', discountPercent: 0, shippingCents: 400 },
    { id: 1044, customerId: 7, placedOn: new Date('2026-12-27'), status: 'open', discountPercent: 0, shippingCents: 0 },
  ],
})
await prisma.orderItem.createMany({
  data: [
    { id: 1, orderId: 1042, productName: 'Desk lamp', unitPriceCents: 4500, quantity: 2 },
    { id: 2, orderId: 1042, productName: 'Dot grid notebook', unitPriceCents: 1200, quantity: 3 },
    { id: 3, orderId: 1043, productName: 'USB-C cable', unitPriceCents: 900, quantity: 4 },
    { id: 4, orderId: 1044, productName: 'Desk mat', unitPriceCents: 2800, quantity: 1 },
  ],
})
await prisma.$disconnect()
