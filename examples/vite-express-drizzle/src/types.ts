export interface Order {
  id: number
  status: string
  placedAt: string
  customer: string
  totalCents: number
}

export interface Summary {
  orderCount: number
  revenueCents: number
  itemsSold: number
}

export interface Shoppers {
  online: number
}

export interface ShoppersMessage {
  type: 'shoppers'
  data: Shoppers
}
