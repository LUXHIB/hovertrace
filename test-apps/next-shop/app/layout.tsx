import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Inspector } from 'hovertrace/inspector'
import '@fontsource-variable/instrument-sans'
import { Header } from '@/components/Header'
import './globals.css'

export const metadata: Metadata = { title: 'Deskside' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        {children}
        <Inspector />
      </body>
    </html>
  )
}
