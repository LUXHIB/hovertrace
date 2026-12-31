'use client'

import { useEffect, useState } from 'react'

interface Product {
  product: string
  unitsSold: number
}

export function TopProducts() {
  const [products, setProducts] = useState<Product[]>()

  useEffect(() => {
    fetch('/api/top-products')
      .then((response) => response.json() as Promise<Product[]>)
      .then(setProducts)
  }, [])

  return (
    <aside className="card">
      <h2>Top products</h2>
      {products ? (
        <ol>
          {products.map((item, index) => (
            <li key={item.product} id={`product-${index + 1}`}>
              <span className="name">{item.product}</span>
              <span className="units">{item.unitsSold}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="hint">Loading…</p>
      )}
    </aside>
  )
}
