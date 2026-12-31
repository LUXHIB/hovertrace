import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose'

if (!process.env.DATABASE_URL) process.loadEnvFile()

export const MONGODB_URL = process.env.MONGODB_URL ?? 'mongodb://127.0.0.1:27017/shop'

const customerSchema = new Schema({ fullName: { type: String, required: true }, city: { type: String, required: true } })

const itemSchema = new Schema({
  productName: { type: String, required: true },
  unitPriceCents: { type: Number, required: true },
  quantity: { type: Number, required: true },
})

const orderSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
  status: { type: String, required: true },
  shippingCents: { type: Number, required: true },
  items: { type: [itemSchema], required: true },
})

export type MongoCustomer = InferSchemaType<typeof customerSchema>
export type MongoOrder = InferSchemaType<typeof orderSchema>

export const Customer: Model<MongoCustomer> = mongoose.models.Customer ?? mongoose.model('Customer', customerSchema, 'customers')
export const Order: Model<MongoOrder> = mongoose.models.Order ?? mongoose.model('Order', orderSchema, 'orders')

export async function connectMongo() {
  if (mongoose.connection.readyState !== 1) await mongoose.connect(MONGODB_URL, { serverSelectionTimeoutMS: 3000 })
}
