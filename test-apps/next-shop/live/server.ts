import { WebSocketServer } from 'ws'
import { LIVE_URL, type QuoteMessage } from '../lib/live'

const { hostname, port, pathname } = new URL(LIVE_URL)
const start = new Map([['Desk lamp', 4500], ['Dot grid notebook', 1200]])
const prices = new Map(start)
const server = new WebSocketServer({ host: hostname, port: Number(port), path: pathname })

function quote(product: string): string {
  const priceCents = prices.get(product)!
  const message: QuoteMessage = { type: 'quote', data: { product, priceCents, changeCents: priceCents - start.get(product)! } }
  return JSON.stringify(message)
}

server.on('connection', (socket) => {
  for (const product of prices.keys()) socket.send(quote(product))
})
server.on('listening', () => console.log(`Live prices on ${LIVE_URL}`))

setInterval(() => {
  for (const [product, price] of prices) {
    prices.set(product, Math.max(100, Math.round(price + (start.get(product)! - price) * 0.05 + (Math.random() - 0.5) * 60)))
    for (const client of server.clients) client.send(quote(product))
  }
}, 1000)
