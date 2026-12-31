export const LIVE_PATH = '/prices'

export interface Quote {
  product: string
  priceCents: number
  changeCents: number
}

export interface QuoteMessage {
  type: 'quote'
  data: Quote
}

export const LIVE_ORDER_PATH = '/api/live-order'

export interface OrderMessage {
  type: 'order'
  data: { status: string; items: number }
}
