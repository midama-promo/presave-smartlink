import {NextRequest,NextResponse} from 'next/server';
import {createAdminClient} from '@/lib/supabase-admin';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
  const token=req.nextUrl.searchParams.get('token');
  if(!token)return new NextResponse('<h1>Invalid unsubscribe link</h1>',{status:400,headers:{'Content-Type':'text/html; charset=utf-8'}});
  const db=createAdminClient();
  const {error}=await db.from('release_subscribers').update({unsubscribed_at:new Date().toISOString()}).eq('unsubscribe_token',token);
  const html=error?'<h1>Unable to unsubscribe</h1><p>Please try again later.</p>':'<h1>You have been unsubscribed</h1><p>You will no longer receive reminders for this release.</p>';
  return new NextResponse(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>LINK-TO-MIDAMA</title></head><body style="font-family:Arial,sans-serif;background:#090b0f;color:#f5f6f8;padding:40px;line-height:1.6">${html}<p>LINK-TO-MIDAMA</p></body></html>`,{status:error?500:200,headers:{'Content-Type':'text/html; charset=utf-8'}});
}
