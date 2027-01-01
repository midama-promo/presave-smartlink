import {NextRequest,NextResponse} from 'next/server';
import {createAdminClient} from '@/lib/supabase-admin';
import {randomUUID} from 'crypto';
import {SITE_URL} from '@/lib/site-url';
export const dynamic='force-dynamic';

const publicError='We could not save your request. Please try again later.';
function logDbError(stage:string,error:{code?:string;message?:string;details?:string;hint?:string}){
  // Never log email addresses, request bodies, access tokens, or unsubscribe tokens.
  console.error('[notifications/subscribe]',{stage,code:error.code||null,message:error.message||'Unknown database error',details:error.details||null,hint:error.hint||null});
}
function success(){return NextResponse.json({message:'You are subscribed! We will send daily countdown emails and your Smartlink as soon as at least one streaming link is available after release.'});}
async function sendConfirmation(email:string,release:{slug:string;track_name:string;artist_name:string;artwork_url?:string|null},token:string){
  const key=process.env.RESEND_API_KEY;
  const templateId=process.env.RESEND_TEMPLATE_CONFIRMATION_ID||'5937ef2a-3b60-4496-b5f2-8c397f129b89';
  if(!key||!templateId){
    console.warn('[notifications/subscribe]',{stage:'confirmation_email',message:!key?'RESEND_API_KEY is not configured':'RESEND_TEMPLATE_CONFIRMATION_ID is not configured; subscription was saved but confirmation email was not sent'});
    return;
  }
  const base=SITE_URL;
  const unsubscribe=`${base}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`;
  const releaseUrl=`${base}/${release.slug}`;
  const from=process.env.EMAIL_FROM||'Mid-Ama Promo <no-reply@midamapromo.co.za>';
  const variables:Record<string,string>={
    RELEASE_TITLE:release.track_name,
    ARTIST_NAME:release.artist_name,
    RELEASE_URL:releaseUrl,
    CUSTOM_UNSUBSCRIBE_URL:unsubscribe,
  };
  if(release.artwork_url)variables.COVER_IMAGE_URL=release.artwork_url;
  try{
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','User-Agent':'LINK-TO-MIDAMA/1.0'},body:JSON.stringify({from,to:email,template:{id:templateId,variables}})});
    if(!response.ok)console.warn('[notifications/subscribe]',{stage:'confirmation_email',httpStatus:response.status,message:(await response.text()).slice(0,500)});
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
    const {data:release,error:releaseError}=await db.from('releases').select('id,slug,track_name,artist_name,artwork_url').eq('slug',slug).maybeSingle();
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
