import type { ReactNode } from 'react'

export const metadata = { title: 'humanbuilder3d with Next.js' }

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  )
}
