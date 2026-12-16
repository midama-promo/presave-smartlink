import {NextRequest,NextResponse} from 'next/server';
import {createAdminClient} from '@/lib/supabase-admin';
import {randomUUID} from 'crypto';
export const dynamic='force-dynamic';

const publicError='We could not save your request. Please try again later.';
function logDbError(stage:string,error:{code?:string;message?:string;details?:string;hint?:string}){
  // Never log email addresses, request bodies, access tokens, or unsubscribe tokens.
  console.error('[notifications/subscribe]',{stage,code:error.code||null,message:error.message||'Unknown database error',details:error.details||null,hint:error.hint||null});
}
function success(){return NextResponse.json({message:'You are subscribed! We will send daily countdown emails and the complete Smartlink when all four streaming links are ready.'});}
const escapeHtml=(value:string)=>value.replace(/[&<>\"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[char]||char));
async function sendConfirmation(email:string,release:{slug:string;track_name:string;artist_name:string},token:string){
  const key=process.env.RESEND_API_KEY;
  if(!key){console.warn('[notifications/subscribe]',{stage:'confirmation_email',message:'RESEND_API_KEY is not configured; subscription was saved but confirmation email was not sent'});return;}
  const base=(process.env.NEXT_PUBLIC_SITE_URL||'https://link.to.midamapromo.co.za').replace(/\/$/,'');
  const unsubscribe=`${base}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`;
  const releaseUrl=`${base}/${release.slug}`;
  const from=process.env.EMAIL_FROM||'Mid-Ama Promo <no-reply@midamapromo.co.za>';
  try{
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({from,to:email,subject:`You're subscribed to ${release.track_name} release updates`,html:`<div style=\"font-family:Arial,sans-serif;max-width:560px;margin:auto;line-height:1.6;color:#151922\"><p style=\"letter-spacing:2px;font-size:12px;color:#697386\">LINK-TO-MIDAMA</p><h1>You're on the list!</h1><h2>${escapeHtml(release.track_name)}</h2><p>${escapeHtml(release.artist_name)}</p><p>We'll send release countdown reminders and the complete Smartlink once Spotify, Apple Music, YouTube and Deezer links are ready.</p><p><a href=\"${releaseUrl}\">View release page</a></p><hr><p style=\"font-size:12px;color:#697386\">You subscribed to notifications for this release. <a href=\"${unsubscribe}\">Unsubscribe</a>.</p></div>`})});
    if(!response.ok)console.warn('[notifications/subscribe]',{stage:'confirmation_email',httpStatus:response.status,message:'Subscription saved; Resend did not accept the confirmation email'});
  }catch(error){console.warn('[notifications/subscribe]',{stage:'confirmation_email',message:error instanceof Error?error.message:'Email delivery request failed'});}
}

export async function POST(req:NextRequest){
  let stage='request';
  try{
    const body=await req.json();
    if(body?.website)return NextResponse.json({message:'Thanks. Your reminder request has been saved.'});
    const slug=typeof body?.slug==='string'?body.slug.trim():'';
    const email=typeof body?.email==='string'?body.email.trim().toLowerCase():'';
    if(!slug||slug.length>160)return NextResponse.json({error:'Invalid release.'},{status:400});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return NextResponse.json({error:'Enter a valid email address.'},{status:400});
    if(body?.consent!==true)return NextResponse.json({error:'Please agree to receive release reminders.'},{status:400});

    stage='configuration';
    if(!process.env.NEXT_PUBLIC_SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY){
      console.error('[notifications/subscribe]',{stage,message:'Supabase service configuration is missing'});
      return NextResponse.json({error:publicError},{status:500});
    }
    const db=createAdminClient();
    stage='release_lookup';
    const {data:release,error:releaseError}=await db.from('releases').select('id,slug,track_name,artist_name').eq('slug',slug).maybeSingle();
    if(releaseError){logDbError(stage,releaseError);return NextResponse.json({error:publicError},{status:500});}
    if(!release)return NextResponse.json({error:'Release not found.'},{status:404});

    stage='existing_subscription_lookup';
    const {data:existing,error:lookupError}=await db.from('release_subscribers').select('id,unsubscribed_at').eq('release_id',release.id).eq('email',email).maybeSingle();
    if(lookupError){logDbError(stage,lookupError);return NextResponse.json({error:publicError},{status:500});}
    if(existing&&!existing.unsubscribed_at)return success();

    const consentedAt=new Date().toISOString();
    if(existing){
      stage='resubscribe_update';
      const newToken=randomUUID()+randomUUID().replace(/-/g,'');
      const {error:updateError}=await db.from('release_subscribers').update({unsubscribed_at:null,consented_at:consentedAt,unsubscribe_token:newToken}).eq('id',existing.id);
      if(updateError){logDbError(stage,updateError);return NextResponse.json({error:publicError},{status:500});}
      await sendConfirmation(email,release,newToken);
      return success();
    }

    stage='subscription_insert';
    const newToken=randomUUID()+randomUUID().replace(/-/g,'');
    const {error:insertError}=await db.from('release_subscribers').insert({release_id:release.id,email,unsubscribe_token:newToken,consented_at:consentedAt});
    if(insertError){
      // Handle two simultaneous submissions safely: the unique release/email key wins.
      if(insertError.code==='23505'){
        stage='duplicate_race_lookup';
        const {data:duplicate,error:duplicateError}=await db.from('release_subscribers').select('id,unsubscribed_at').eq('release_id',release.id).eq('email',email).maybeSingle();
        if(!duplicateError&&duplicate&&!duplicate.unsubscribed_at)return success();
        if(duplicateError)logDbError(stage,duplicateError);else logDbError('duplicate_race_insert',insertError);
      }else logDbError(stage,insertError);
      return NextResponse.json({error:publicError},{status:500});
    }
    await sendConfirmation(email,release,newToken);
    return success();
  }catch(error){
    if(error instanceof SyntaxError)return NextResponse.json({error:'Invalid request.'},{status:400});
    console.error('[notifications/subscribe]',{stage,message:error instanceof Error?error.message:'Unexpected server error'});
    return NextResponse.json({error:publicError},{status:500});
  }
}
