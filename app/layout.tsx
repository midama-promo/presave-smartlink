import './globals.css';
import type { Metadata } from 'next';
import {SITE_URL} from '@/lib/site-url';
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'LINK-TO-MIDAMA | Your music. One link.',
  description: 'Independent pre-save and smartlink pages by LINK-TO-MIDAMA.',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon.svg', type: 'image/svg+xml' }
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }]
  },
  manifest: '/site.webmanifest',
  themeColor: '#090b10'
};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
