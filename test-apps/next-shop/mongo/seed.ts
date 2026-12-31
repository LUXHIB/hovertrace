import mongoose, { Types } from 'mongoose'

export const MONGO_IDS = {
  maya: new Types.ObjectId('64b000000000000000000007'),
  tomas: new Types.ObjectId('64b000000000000000000008'),
  order1042: new Types.ObjectId('64b000000000000000001042'),
  order1043: new Types.ObjectId('64b000000000000000001043'),
}

const customers = [
  { _id: MONGO_IDS.maya, fullName: 'Maya Chen', city: 'Lisbon' },
  { _id: MONGO_IDS.tomas, fullName: 'Tomas Rivera', city: 'Porto' },
]

const orders = [
  {
    _id: MONGO_IDS.order1042,
    customer: MONGO_IDS.maya,
    status: 'paid',
    shippingCents: 650,
    items: [
      { _id: new Types.ObjectId('64b000000000000000000101'), productName: 'Desk lamp', unitPriceCents: 4500, quantity: 2 },
      { _id: new Types.ObjectId('64b000000000000000000102'), productName: 'Dot grid notebook', unitPriceCents: 1200, quantity: 3 },
    ],
  },
  {
    _id: MONGO_IDS.order1043,
    customer: MONGO_IDS.tomas,
    status: 'open',
    shippingCents: 400,
    items: [{ _id: new Types.ObjectId('64b000000000000000000103'), productName: 'USB-C cable', unitPriceCents: 900, quantity: 4 }],
  },
]

const upserts = (documents: { _id: Types.ObjectId }[]) =>
  documents.map((document) => ({ replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true } }))

/** Writes the example documents into the MongoDB database only. Running it again leaves the same data. */
export async function seedMongo(url: string) {
  const connection = await mongoose.createConnection(url, { serverSelectionTimeoutMS: 3000 }).asPromise()
  try {
    await connection.db!.collection('customers').bulkWrite(upserts(customers))
    await connection.db!.collection('orders').bulkWrite(upserts(orders))
  } finally {
    await connection.close()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!process.env.MONGODB_URL) process.loadEnvFile()
  await seedMongo(process.env.MONGODB_URL ?? 'mongodb://127.0.0.1:27017/shop')
}
