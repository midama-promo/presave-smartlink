import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata = { metadataBase:new URL((process.env.NEXT_PUBLIC_SITE_URL||'https://link.to.midamapromo.co.za').replace(/\/$/,'')), title:'LINK-TO-MIDAMA | Your music. One link.', description:'Independent pre-save and smartlink pages by LINK-TO-MIDAMA.' };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
