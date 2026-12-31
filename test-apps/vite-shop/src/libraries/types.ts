export interface Item {
  id: number
  productName: string
  quantity: number
  unitPriceCents: number
}

export interface Basket {
  status: string
  requests: number
  customer: { fullName: string; city: string }
  items: (Item & { checkedAt: number })[]
}

export const fetchBasket = async (url: string): Promise<Basket> => {
  const response = await fetch(url)
  return response.json()
}
