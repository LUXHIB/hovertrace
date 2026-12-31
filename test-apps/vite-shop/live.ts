import type { Plugin } from 'vite'
import { WebSocketServer } from 'ws'
import { LIVE_PATH, type QuoteMessage } from './src/live.ts'

const START = new Map([['Desk lamp', 4500], ['Dot grid notebook', 1200]])

export function livePrices(): Plugin {
  return {
    name: 'live-prices',
    apply: 'serve',
    configureServer(server) {
      const prices = new Map(START)
      const sockets = new WebSocketServer({ noServer: true })
      const quote = (product: string) => {
        const priceCents = prices.get(product)!
        const message: QuoteMessage = { type: 'quote', data: { product, priceCents, changeCents: priceCents - START.get(product)! } }
        return JSON.stringify(message)
      }
      server.httpServer?.on('upgrade', (request, socket, head) => {
        if (request.url !== LIVE_PATH) return
        sockets.handleUpgrade(request, socket, head, (client) => {
          for (const product of prices.keys()) client.send(quote(product))
        })
      })
      const timer = setInterval(() => {
        for (const [product, price] of prices) {
          prices.set(product, Math.max(100, Math.round(price + (START.get(product)! - price) * 0.05 + (Math.random() - 0.5) * 60)))
          for (const client of sockets.clients) client.send(quote(product))
        }
      }, 1000)
      server.httpServer?.on('close', () => clearInterval(timer))
    },
  }
}
