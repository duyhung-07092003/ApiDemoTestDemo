import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import './globals.css'
import './sandbox-theme.css'
import './import-form.css'

export const metadata: Metadata = {
  title: 'EasyInvoice — API Request Sandbox',
  description: 'Không gian sandbox để cấu hình endpoint, gửi API request và kiểm tra response.',
  generator: 'v0.app',
  icons: {
    icon: '/logo-small.jpg',
    apple: '/logo-small.jpg',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: '#f5f5f5',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="vi">
      <body className="antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
