export const LIVE_URL = 'ws://127.0.0.1:4480/prices'

export interface Quote {
  product: string
  priceCents: number
  changeCents: number
}

export interface QuoteMessage {
  type: 'quote'
  data: Quote
}
