import {NextRequest,NextResponse} from 'next/server';
import {createClient as createSupabase} from '@supabase/supabase-js';
import {SITE_URL} from '@/lib/site-url';

export const dynamic='force-dynamic';

const supabase=()=>createSupabase(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type DspName='Spotify'|'Apple Music'|'YouTube Music'|'Deezer';
type ReleaseRow={
  id:string;slug:string;track_name:string;artist_name:string;artwork_url?:string|null;release_date:string|null;
  release_time?:string|null;reminders_enabled?:boolean;status:string;
  dsp_links?:Partial<Record<DspName,string>>;
};
type Subscriber={id:string;email:string;unsubscribe_token:string;last_daily_reminder_sent_on:string|null;released_sent_at:string|null};
const REQUIRED:DspName[]=['Spotify','Apple Music','YouTube Music','Deezer'];
const releaseAtMs=(r:ReleaseRow)=>r.release_date?new Date(`${r.release_date}T${(r.release_time||'00:00:00').slice(0,8)}+02:00`).getTime():null;
const sastDate=(date=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const allFourLinks=(r:ReleaseRow)=>REQUIRED.every(name=>typeof r.dsp_links?.[name]==='string'&&!!r.dsp_links[name]!.trim());

async function sendTemplateEmail(to:string,templateId:string|undefined,variables:Record<string,string>){
  const key=process.env.RESEND_API_KEY;
  const from=process.env.EMAIL_FROM||'Mid-Ama Promo <no-reply@midamapromo.co.za>';
  if(!key)return {ok:false,error:'RESEND_API_KEY is not configured'};
  if(!templateId)return {ok:false,error:'The required Resend template ID environment variable is not configured'};
  try{
    const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','User-Agent':'LINK-TO-MIDAMA/1.0'},body:JSON.stringify({from,to,template:{id:templateId,variables}})});
    if(!res.ok)return {ok:false,error:`Resend HTTP ${res.status}: ${(await res.text()).slice(0,500)}`};
    return {ok:true,error:null};
  }catch(error){
    return {ok:false,error:error instanceof Error?`Resend request failed: ${error.message}`:'Resend request failed'};
  }
}

async function processReleaseNotifications(db:any,releases:ReleaseRow[]){
  const now=new Date();const nowMs=now.getTime();const today=sastDate(now);
  const base=SITE_URL;
  let dailySent=0,finalSent=0,failed=0,skipped=0;const details:any[]=[];
  for(const release of releases){
    if(release.reminders_enabled===false){skipped++;continue;}
    const releaseAt=releaseAtMs(release);if(releaseAt===null){skipped++;continue;}
    const released=nowMs>=releaseAt;
    const ready=released&&allFourLinks(release);
    if(ready&&release.status!=='smartlink'){
      const {error}=await db.from('releases').update({status:'smartlink'}).eq('id',release.id);
      if(error)details.push({slug:release.slug,error:`Could not update Smartlink status: ${error.message}`});
    }
    const {data:subs,error:subError}=await db.from('release_subscribers')
      .select('id,email,unsubscribe_token,last_daily_reminder_sent_on,released_sent_at')
      .eq('release_id',release.id).is('unsubscribed_at',null).limit(500);
    if(subError){failed++;details.push({slug:release.slug,error:subError.message});continue;}
    const releaseUrl=`${base}/${release.slug}`;
    for(const sub of (subs||[]) as Subscriber[]){
      const unsubscribe=`${base}/api/notifications/unsubscribe?token=${encodeURIComponent(sub.unsubscribe_token)}`;
      if(ready){
        if(sub.released_sent_at)continue;
        const finalVariables:Record<string,string>={
          RELEASE_TITLE:release.track_name,
          ARTIST_NAME:release.artist_name,
          SPOTIFY_URL:release.dsp_links!.Spotify!,
          APPLE_MUSIC_URL:release.dsp_links!['Apple Music']!,
          YOUTUBE_URL:release.dsp_links!['YouTube Music']!,
          DEEZER_URL:release.dsp_links!.Deezer!,
          SMARTLINK_URL:releaseUrl,
          CUSTOM_UNSUBSCRIBE_URL:unsubscribe,
        };
        if(release.artwork_url)finalVariables.COVER_IMAGE_URL=release.artwork_url;
        // Claim the final send before contacting Resend. The conditional update
        // prevents overlapping scheduler invocations from sending duplicates.
        const claimAt=new Date().toISOString();
        const {data:claimed,error:claimError}=await db.from('release_subscribers').update({released_sent_at:claimAt,last_error:null}).eq('id',sub.id).is('released_sent_at',null).select('id').maybeSingle();
        if(claimError){failed++;details.push({slug:release.slug,subscriberId:sub.id,error:`Could not claim final notification: ${claimError.message}`});continue;}
        if(!claimed)continue;
        const result=await sendTemplateEmail(sub.email,process.env.RESEND_TEMPLATE_RELEASE_ID||'61e30f97-9eed-47dc-97b1-d00e60db930b',finalVariables);
        if(result.ok){finalSent++;}
        else{
          failed++;
          // Release the claim after a failed delivery so the next scheduled run can retry.
          await db.from('release_subscribers').update({released_sent_at:null,last_error:result.error}).eq('id',sub.id).eq('released_sent_at',claimAt);
          details.push({slug:release.slug,subscriberId:sub.id,error:result.error});
        }
        continue;
      }
      // Send one daily countdown email per SAST calendar day, only before release time.
      if(!released&&sub.last_daily_reminder_sent_on!==today){
        const remaining=Math.max(0,releaseAt-nowMs);
        const days=Math.ceil(remaining/86400000);
        const dateLabel=new Intl.DateTimeFormat('en-ZA',{timeZone:'Africa/Johannesburg',day:'numeric',month:'long',year:'numeric'}).format(new Date(releaseAt));
        const dailyVariables:Record<string,string>={
          RELEASE_TITLE:release.track_name,
          ARTIST_NAME:release.artist_name,
          DAYS_REMAINING:String(days),
          RELEASE_DATE:dateLabel,
          RELEASE_URL:releaseUrl,
          CUSTOM_UNSUBSCRIBE_URL:unsubscribe,
        };
        if(release.artwork_url)dailyVariables.COVER_IMAGE_URL=release.artwork_url;
        // Atomically claim this SAST calendar day before sending. This protects
        // against duplicate reminders if two cron requests overlap.
        const {data:claimed,error:claimError}=await db.from('release_subscribers').update({last_daily_reminder_sent_on:today,last_error:null}).eq('id',sub.id).or(`last_daily_reminder_sent_on.is.null,last_daily_reminder_sent_on.lt.${today}`).select('id').maybeSingle();
        if(claimError){failed++;details.push({slug:release.slug,subscriberId:sub.id,error:`Could not claim daily reminder: ${claimError.message}`});continue;}
        if(!claimed)continue;
        const result=await sendTemplateEmail(sub.email,process.env.RESEND_TEMPLATE_COUNTDOWN_ID||'d4c140b3-2c34-4096-b0fc-ebb26307cdf4',dailyVariables);
        if(result.ok){dailySent++;}
        else{
          failed++;
          // Allow a retry on the next run if Resend rejected the message.
          await db.from('release_subscribers').update({last_daily_reminder_sent_on:null,last_error:result.error}).eq('id',sub.id).eq('last_daily_reminder_sent_on',today);
          details.push({slug:release.slug,subscriberId:sub.id,error:result.error});
        }
      }
    }
  }
  return {dailySent,finalSent,failed,skipped,details};
}

export async function GET(req:NextRequest){
  if(!process.env.CRON_SECRET||req.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({error:'Unauthorized'},{status:401});
  if(!process.env.SUPABASE_SERVICE_ROLE_KEY||!process.env.NEXT_PUBLIC_SUPABASE_URL)
    return NextResponse.json({error:'Missing Supabase service configuration'},{status:500});
  const db=supabase();
  const {data:releases,error}=await db.from('releases').select('id,slug,track_name,artist_name,artwork_url,release_date,release_time,reminders_enabled,status,dsp_links');
  if(error)return NextResponse.json({error:error.message},{status:500});
  const notifications=await processReleaseNotifications(db,(releases||[]) as ReleaseRow[]);
  return NextResponse.json({checked:(releases||[]).length,notifications,requiredLinks:REQUIRED,note:'Streaming links are entered manually. Daily reminders are sent once per SAST calendar day before release. Smartlink activation and the final email require the release time to have arrived and all four links to be saved.'});
}
