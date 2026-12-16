import './globals.css';
import type { Metadata } from 'next';
import {SITE_URL} from '@/lib/site-url';
export const metadata: Metadata = { metadataBase:new URL(SITE_URL), title:'LINK-TO-MIDAMA | Your music. One link.', description:'Independent pre-save and smartlink pages by LINK-TO-MIDAMA.' };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
