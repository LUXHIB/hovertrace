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
