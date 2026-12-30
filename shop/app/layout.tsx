import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Inspector } from 'hovertrace/inspector'
import './globals.css'

export const metadata: Metadata = { title: 'Shop' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Inspector />
      </body>
    </html>
  )
}
