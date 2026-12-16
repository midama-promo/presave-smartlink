import {NextRequest,NextResponse} from 'next/server';
import {createClient as createSupabase} from '@supabase/supabase-js';

export const dynamic='force-dynamic';

const supabase=()=>createSupabase(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type DspName='Spotify'|'Apple Music'|'YouTube Music'|'Deezer';
type ReleaseRow={
  id:string;slug:string;track_name:string;artist_name:string;release_date:string|null;
  release_time?:string|null;reminders_enabled?:boolean;status:string;
  dsp_links?:Partial<Record<DspName,string>>;
};
type Subscriber={id:string;email:string;unsubscribe_token:string;last_daily_reminder_sent_on:string|null;released_sent_at:string|null};
const REQUIRED:DspName[]=['Spotify','Apple Music','YouTube Music','Deezer'];
const escapeHtml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
const releaseAtMs=(r:ReleaseRow)=>r.release_date?new Date(`${r.release_date}T${(r.release_time||'00:00:00').slice(0,8)}+02:00`).getTime():null;
const sastDate=(date=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const allFourLinks=(r:ReleaseRow)=>REQUIRED.every(name=>typeof r.dsp_links?.[name]==='string'&&!!r.dsp_links[name]!.trim());

async function sendEmail(to:string,subject:string,html:string){
  const key=process.env.RESEND_API_KEY;
  const from=process.env.EMAIL_FROM||'Mid-Ama Promo <no-reply@midamapromo.co.za>';
  if(!key)return {ok:false,error:'RESEND_API_KEY is not configured'};
  try{
    const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({from,to,subject,html})});
    if(!res.ok)return {ok:false,error:`Resend HTTP ${res.status}: ${(await res.text()).slice(0,400)}`};
    return {ok:true,error:null};
  }catch(error){
    return {ok:false,error:error instanceof Error?`Resend request failed: ${error.message}`:'Resend request failed'};
  }
}

function emailShell(content:string,unsubscribe:string){
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#151922;line-height:1.65"><p style="letter-spacing:2px;font-size:12px;color:#697386">LINK-TO-MIDAMA</p>${content}<hr style="border:0;border-top:1px solid #ddd;margin-top:28px"><p style="font-size:12px;color:#697386">You subscribed to notifications for this release. <a href="${unsubscribe}">Unsubscribe from this release</a>.</p></div>`;
}

async function processReleaseNotifications(db:any,releases:ReleaseRow[]){
  const now=new Date();const nowMs=now.getTime();const today=sastDate(now);
  const base=(process.env.NEXT_PUBLIC_SITE_URL||'https://link.to.midamapromo.co.za').replace(/\/$/,'');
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
    const title=escapeHtml(release.track_name),artist=escapeHtml(release.artist_name);
    const releaseUrl=`${base}/${release.slug}`;
    for(const sub of (subs||[]) as Subscriber[]){
      const unsubscribe=`${base}/api/notifications/unsubscribe?token=${encodeURIComponent(sub.unsubscribe_token)}`;
      if(ready){
        if(sub.released_sent_at)continue;
        const rows=REQUIRED.map(name=>{
          const label=name==='YouTube Music'?'YouTube':name;
          const url=escapeHtml(release.dsp_links![name]!);
          return `<p style="margin:10px 0"><a href="${url}" style="display:block;background:#151922;color:#fff;padding:13px 18px;border-radius:8px;text-decoration:none;text-align:center">Listen on ${label}</a></p>`;
        }).join('');
        const html=emailShell(`<h1>Your music is out now!</h1><h2 style="margin-bottom:0">${title}</h2><p style="margin-top:4px;color:#697386">${artist}</p><p>All four streaming destinations are ready. Choose your preferred platform below, or open your permanent Smartlink.</p>${rows}<p><a href="${releaseUrl}">Open your LINK-TO-MIDAMA Smartlink</a></p>`,unsubscribe);
        // Claim the final send before contacting Resend. The conditional update
        // prevents overlapping scheduler invocations from sending duplicates.
        const claimAt=new Date().toISOString();
        const {data:claimed,error:claimError}=await db.from('release_subscribers').update({released_sent_at:claimAt,last_error:null}).eq('id',sub.id).is('released_sent_at',null).select('id').maybeSingle();
        if(claimError){failed++;details.push({slug:release.slug,subscriberId:sub.id,error:`Could not claim final notification: ${claimError.message}`});continue;}
        if(!claimed)continue;
        const result=await sendEmail(sub.email,`${release.track_name} is out now — listen everywhere`,html);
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
        const html=emailShell(`<h1>${days===1?'Your release arrives tomorrow!':`${days} days until release day!`}</h1><h2 style="margin-bottom:0">${title}</h2><p style="margin-top:4px;color:#697386">${artist}</p><p>Your release countdown is on. The music is scheduled for <strong>${dateLabel}</strong>.</p><p>We'll send you the complete Spotify, Apple Music, YouTube and Deezer Smartlink as soon as release time has arrived and all four links have been added.</p><p><a href="${releaseUrl}">View your release countdown</a></p>`,unsubscribe);
        // Atomically claim this SAST calendar day before sending. This protects
        // against duplicate reminders if two cron requests overlap.
        const {data:claimed,error:claimError}=await db.from('release_subscribers').update({last_daily_reminder_sent_on:today,last_error:null}).eq('id',sub.id).or(`last_daily_reminder_sent_on.is.null,last_daily_reminder_sent_on.lt.${today}`).select('id').maybeSingle();
        if(claimError){failed++;details.push({slug:release.slug,subscriberId:sub.id,error:`Could not claim daily reminder: ${claimError.message}`});continue;}
        if(!claimed)continue;
        const result=await sendEmail(sub.email,`${days} day${days===1?'':'s'} until ${release.track_name} is released`,html);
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
  const {data:releases,error}=await db.from('releases').select('id,slug,track_name,artist_name,release_date,release_time,reminders_enabled,status,dsp_links');
  if(error)return NextResponse.json({error:error.message},{status:500});
  const notifications=await processReleaseNotifications(db,(releases||[]) as ReleaseRow[]);
  return NextResponse.json({checked:(releases||[]).length,notifications,requiredLinks:REQUIRED,note:'Streaming links are entered manually. Daily reminders are sent once per SAST calendar day before release. Smartlink activation and the final email require the release time to have arrived and all four links to be saved.'});
}
