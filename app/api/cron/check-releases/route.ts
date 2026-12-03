import {NextRequest,NextResponse} from 'next/server';
import {createClient as createSupabase} from '@supabase/supabase-js';


export const dynamic='force-dynamic';

const supabase=()=>createSupabase(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type Match={url:string|null;matched:boolean;method:string;error?:string};
type ReleaseRow={id:string;slug:string;track_name:string;artist_name:string;identifier_type:'ISRC'|'UPC';identifier:string;isrc?:string|null;upc?:string|null;release_date:string|null;release_time?:string|null;release_timezone?:string|null;countdown_enabled?:boolean;reminders_enabled?:boolean;status:string;dsp_links?:Record<string,string>;dsp_status?:Record<string,string>;last_checked_at?:string|null};
const releaseAtMs=(r:ReleaseRow)=>r.release_date?new Date(`${r.release_date}T${(r.release_time||'00:00:00').slice(0,8)}+02:00`).getTime():null;
const escapeHtml=(s:string)=>s.replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]||c));
async function sendReleaseEmail(to:string,subject:string,html:string){
  const key=process.env.RESEND_API_KEY;const from=process.env.EMAIL_FROM||'Mid-Ama Promo <no-reply@midamapromo.co.za>';
  if(!key)return {ok:false,error:'RESEND_API_KEY is not configured'};
  const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({from,to,subject,html})});
  if(!res.ok){const body=await res.text();return {ok:false,error:`Resend HTTP ${res.status}: ${body.slice(0,400)}`};}
  return {ok:true,error:null};
}
async function processReleaseNotifications(db:any,releases:ReleaseRow[]){
  const now=Date.now();let sent=0,failed=0,skipped=0;const details:any[]=[];
  const base=(process.env.NEXT_PUBLIC_SITE_URL||'https://link-to.2bd.net').replace(/\/$/,'');
  for(const r of releases){
    if(r.reminders_enabled===false){skipped++;continue;}
    const releaseAt=releaseAtMs(r);if(!releaseAt){skipped++;continue;}
    const isLive=now>=releaseAt&&Object.values(r.dsp_links||{}).some(Boolean);
    const stage: '7d'|'24h'|'released'|null =
      now>=releaseAt-7*86400000&&now<releaseAt-7*86400000+3600000?'7d':
      now>=releaseAt-86400000&&now<releaseAt-86400000+3600000?'24h':
      isLive?'released':null;
    if(!stage)continue;
    const flag=stage==='7d'?'reminder_7d_sent_at':stage==='24h'?'reminder_24h_sent_at':'released_sent_at';
    const {data:subs,error}=await db.from('release_subscribers').select('*').eq('release_id',r.id).is('unsubscribed_at',null).is(flag,null).limit(50);
    if(error){failed++;details.push({slug:r.slug,stage,error:error.message});continue;}
    for(const sub of subs||[]){
      const unsubscribe=`${base}/api/notifications/unsubscribe?token=${encodeURIComponent(sub.unsubscribe_token)}`;
      const releaseUrl=`${base}/${r.slug}`;
      const title=escapeHtml(r.track_name),artist=escapeHtml(r.artist_name);
      const subject=stage==='7d'?`${r.track_name} is coming in 7 days`:stage==='24h'?`${r.track_name} arrives tomorrow`:`${r.track_name} is out now!`;
      const headline=stage==='7d'?'One week to go!':stage==='24h'?'Your release arrives tomorrow!':`It's out now!`;
      const message=stage==='7d'?'Your upcoming release is just seven days away.':stage==='24h'?'Your upcoming release arrives in 24 hours.':`Your release is now available. Tap below to open its listening page.`;
      const html=`<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#151922;line-height:1.6"><p style="letter-spacing:2px;font-size:12px;color:#697386">LINK-TO-MIDAMA</p><h1>${headline}</h1><h2 style="margin-bottom:0">${title}</h2><p style="margin-top:4px;color:#697386">${artist}</p><p>${message}</p><p><a href="${releaseUrl}" style="display:inline-block;background:#151922;color:#fff;padding:13px 20px;border-radius:8px;text-decoration:none">${stage==='released'?'Listen now':'View release page'}</a></p><hr style="border:0;border-top:1px solid #ddd"><p style="font-size:12px;color:#697386">You asked to receive reminders for this release. <a href="${unsubscribe}">Unsubscribe from this release</a>.</p></div>`;
      const result=await sendReleaseEmail(sub.email,subject,html);
      if(result.ok){const {error:updateError}=await db.from('release_subscribers').update({[flag]:new Date().toISOString(),last_error:null}).eq('id',sub.id);if(updateError){failed++;details.push({slug:r.slug,subscriberId:sub.id,error:updateError.message});}else sent++;}
      else{failed++;await db.from('release_subscribers').update({last_error:result.error}).eq('id',sub.id);details.push({slug:r.slug,subscriberId:sub.id,error:result.error});}
    }
  }
  return {sent,failed,skipped,details};
}

const clean=(s:string)=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const exactTextMatch=(candidate:string,track:string,artist:string)=>{
  const c=clean(candidate),t=clean(track),a=clean(artist);
  return !!t&&!!a&&c.includes(t)&&c.includes(a);
};
const empty=(method:string):Match=>({url:null,matched:false,method});

// Spotify automatic catalogue discovery is intentionally disabled.
// This avoids the Spotify Web API Development Mode Premium restriction.
// Existing manually saved Spotify links remain untouched, and the separate
// Spotify OAuth pre-save routes are preserved.
async function spotifySearch(_r:ReleaseRow):Promise<Match>{
  return {...empty('manual-only'),error:'Automatic Spotify discovery is disabled; add or retain the Spotify link manually.'};
}

async function deezerSearch(r:ReleaseRow):Promise<Match>{
  try{
    const q=encodeURIComponent(`${r.track_name} ${r.artist_name}`);
    const res=await fetch(`https://api.deezer.com/search/track?q=${q}&limit=25`,{cache:'no-store'});
    if(!res.ok)return {...empty('api-error'),error:`Deezer HTTP ${res.status}`};
    const json=await res.json();
    if(json.error)return {...empty('api-error'),error:json.error.message||'Deezer API error'};
    const items=json.data||[];
    let found:any=null;
    const isrc=r.isrc||(r.identifier_type==='ISRC'?r.identifier:'');
    if(isrc)found=items.find((x:any)=>x.isrc?.toUpperCase()===isrc.toUpperCase());
    if(!found)found=items.find((x:any)=>clean(x.title)===clean(r.track_name)&&clean(x.artist?.name||'')===clean(r.artist_name));
    if(!found)return empty('not-found');
    return found.link?{url:found.link,matched:true,method:isrc&&found.isrc?.toUpperCase()===isrc.toUpperCase()?'exact-isrc':'exact-title-artist'}:empty('no-public-url');
  }catch(e){return {...empty('api-error'),error:e instanceof Error?e.message:'Deezer request failed'};}
}

async function youtubeSearch(r:ReleaseRow):Promise<Match>{
  const key=process.env.YOUTUBE_API_KEY;
  if(!key)return {...empty('not-configured'),error:'YOUTUBE_API_KEY missing'};
  try{
    const q=encodeURIComponent(`${r.track_name} ${r.artist_name} official audio`);
    const res=await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=10&regionCode=ZA&q=${q}&key=${encodeURIComponent(key)}`,{cache:'no-store'});
    if(!res.ok)return {...empty('api-error'),error:`YouTube API HTTP ${res.status}`};
    const json=await res.json();
    if(json.error)return {...empty('api-error'),error:json.error.message||'YouTube API error'};
    const items=json.items||[];
    const found=items.find((x:any)=>{
      const title=x.snippet?.title||'',channel=x.snippet?.channelTitle||'';
      return exactTextMatch(title,r.track_name,r.artist_name)||(
        clean(title).includes(clean(r.track_name))&&clean(channel).includes(clean(r.artist_name))
      );
    });
    const videoId=found?.id?.videoId;
    return videoId?{url:`https://music.youtube.com/watch?v=${videoId}`,matched:true,method:'title-artist-search'}:empty('not-found');
  }catch(e){return {...empty('api-error'),error:e instanceof Error?e.message:'YouTube request failed'};}
}

async function audiusSearch(r:ReleaseRow):Promise<Match>{
  try{
    // Audius supports public read-only catalogue search without credentials.
    // An optional API key can be added later for higher rate limits.
    const query=`${r.track_name} ${r.artist_name}`;
    const headers:Record<string,string>={};
    if(process.env.AUDIUS_API_KEY)headers['x-api-key']=process.env.AUDIUS_API_KEY;
    const res=await fetch(`https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&limit=25`,{
      headers,cache:'no-store'
    });
    if(!res.ok)return {...empty('api-error'),error:`Audius HTTP ${res.status}`};
    const json=await res.json();
    if(json.error)return {...empty('api-error'),error:json.error.message||'Audius API error'};
    const items=Array.isArray(json.data)?json.data:[];
    const found=items.find((x:any)=>{
      const title=clean(x.title||'');
      const artist=clean(x.user?.name||x.artist_name||'');
      return title===clean(r.track_name)&&artist===clean(r.artist_name);
    });
    if(!found)return empty('not-found');
    const permalink=found.permalink||'';
    const url=permalink.startsWith('http')?permalink:
      permalink.startsWith('/')?`https://audius.co${permalink}`:
      permalink?`https://audius.co/${permalink}`:null;
    return url?{url,matched:true,method:'exact-title-artist'}:empty('no-public-url');
  }catch(e){return {...empty('api-error'),error:e instanceof Error?e.message:'Audius request failed'};}
}

export async function GET(req:NextRequest){
  if(!process.env.CRON_SECRET||req.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({error:'Unauthorized'},{status:401});
  if(!process.env.SUPABASE_SERVICE_ROLE_KEY)
    return NextResponse.json({error:'Missing service role key'},{status:500});

  const db=supabase();
  const {data:releases,error}=await db.from('releases').select('*').order('last_checked_at',{ascending:true,nullsFirst:true});
  if(error)return NextResponse.json({error:error.message},{status:500});

  // The YouTube search quota is limited. Process at most two releases per run;
  // with the existing 30-minute scheduler this caps searches at 96/day.
  const now=Date.now(),due=(releases||[]).filter((r:ReleaseRow)=>!r.last_checked_at||now-Date.parse(r.last_checked_at)>23*60*60*1000).slice(0,2);
  const results=[];
    for(const r of due as ReleaseRow[]){
    const links={...(r.dsp_links||{})};
    const states={...(r.dsp_status||{})};
    const [spotify,youtube,deezer,audius]=await Promise.all([spotifySearch(r),youtubeSearch(r),deezerSearch(r),audiusSearch(r)]);
    const matches:Record<string,Match>={'Spotify':spotify,'YouTube Music':youtube,'Deezer':deezer,'Audius':audius};
    for(const [name,found] of Object.entries(matches)){
      if(found.matched&&found.url&&!links[name]){
        links[name]=found.url;
        states[name]='available';
      }else if(links[name]){
        states[name]='available';
      }else if(!states[name]){
        states[name]='pending';
      }
    }
    const releaseAt=releaseAtMs(r);
    const isReleased=releaseAt===null||releaseAt<=Date.now();
    const hasLiveLink=Object.keys(links).some(name=>states[name]==='available'&&!!links[name]);
    const nextStatus=isReleased&&hasLiveLink?'smartlink':'presave';
    const {error:updateError}=await db.from('releases').update({
      dsp_links:links,dsp_status:states,status:nextStatus,last_checked_at:new Date().toISOString()
    }).eq('id',r.id);
    results.push({
      slug:r.slug,
      matches:Object.fromEntries(Object.entries(matches).map(([name,m])=>[name,{status:m.matched?'matched':m.method,error:m.error||null}])),
      status:nextStatus,error:updateError?.message||null
    });
  }
  const {data:latestReleases}=await db.from('releases').select('*');
  const refreshed=(latestReleases||[]) as ReleaseRow[];
  for(const r of refreshed){const releaseAt=releaseAtMs(r);const hasLinks=Object.values(r.dsp_links||{}).some(Boolean);if(releaseAt!==null&&releaseAt<=Date.now()&&hasLinks&&r.status!=='smartlink'){await db.from('releases').update({status:'smartlink'}).eq('id',r.id);r.status='smartlink';}}
  const notifications=await processReleaseNotifications(db,refreshed);
  return NextResponse.json({
    checked:results.length,
    notifications,
    queued:(releases||[]).length,
    results,
    note:'Catalogue discovery only finds public streaming destinations; it does not manufacture pre-save links. Spotify and Apple Music remain manually managed. Email reminders are sent only during the 7-day and 24-hour reminder windows, and the release-day email is sent after the release is marked smartlink with at least one streaming URL.'
  });
}
