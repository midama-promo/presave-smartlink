import {NextRequest,NextResponse} from 'next/server';
import {createAdminClient} from '@/lib/supabase-admin';
import {randomUUID} from 'crypto';
export const dynamic='force-dynamic';

export async function POST(req:NextRequest){
  try{
    const body=await req.json();
    if(body.website)return NextResponse.json({message:'Thanks. Your reminder request has been saved.'});
    const slug=typeof body.slug==='string'?body.slug.trim():'';
    const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
    if(!slug||slug.length>160)return NextResponse.json({error:'Invalid release.'},{status:400});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return NextResponse.json({error:'Enter a valid email address.'},{status:400});
    if(body.consent!==true)return NextResponse.json({error:'Please agree to receive release reminders.'},{status:400});
    const allowedPlatforms=['Spotify','Apple Music','YouTube Music','Deezer','Audius','Amazon Music','TIDAL','Other'];
    const preferredPlatform=typeof body.preferredPlatform==='string'&&allowedPlatforms.includes(body.preferredPlatform)?body.preferredPlatform:null;
    const db=createAdminClient();
    const {data:release,error:releaseError}=await db.from('releases').select('id,release_date,release_time,status').eq('slug',slug).maybeSingle();
    if(releaseError||!release)return NextResponse.json({error:'Release not found.'},{status:404});
    const token=randomUUID()+randomUUID().replace(/-/g,'');
    const {error}=await db.from('release_subscribers').upsert({release_id:release.id,email,preferred_platform:preferredPlatform,unsubscribe_token:token,unsubscribed_at:null,consented_at:new Date().toISOString(),last_daily_reminder_sent_on:null,released_sent_at:null,last_error:null,reminder_7d_sent_at:null,reminder_24h_sent_at:null},{onConflict:'release_id,email'});
    if(error)return NextResponse.json({error:'We could not save your request. Please try again later.'},{status:500});
    return NextResponse.json({message:'You are subscribed! We will send daily countdown emails and the complete Smartlink when all four streaming links are ready.'});
  }catch{return NextResponse.json({error:'Invalid request.'},{status:400});}
}
