interface Line {
  unitPriceCents: number
  quantity: number
}

export function lineTotal({ unitPriceCents, quantity }: Line): number {
  return unitPriceCents * quantity
}

export function subtotal(lines: Line[]): number {
  let sum = 0
  for (const line of lines) {
    sum += lineTotal(line)
  }
  return sum
}

export function orderTotal(order: { items: Line[]; shippingCents: number }): number {
  const goods = subtotal(order.items)
  return goods + order.shippingCents
}
