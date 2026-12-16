import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {createHash} from 'node:crypto';
import {createAdminClient} from '@/lib/supabase-admin';
import type {Release,DspName} from '@/lib/types';
import {Music2,ArrowUpRight} from 'lucide-react';
import {ReleaseCountdown,ReleaseNotificationForm} from '@/app/components/release-engagement';
import {SITE_URL} from '@/lib/site-url';

const STREAM_ORDER:DspName[]=['Spotify','Apple Music','YouTube Music','Deezer'];
const REQUIRED_STREAMS:DspName[]=['Spotify','Apple Music','YouTube Music','Deezer'];
const PRESAVE_ORDER:DspName[]=['YouTube Music','Deezer','Audius','Amazon Music','TIDAL'];
function getReleaseAt(r:Release){
  if(!r.release_date)return null;
  const time=(r.release_time||'00:00:00').slice(0,8);
  return `${r.release_date}T${time}+02:00`;
}

export const dynamic='force-dynamic';

const siteUrl=()=>SITE_URL;

export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
  const {slug}=await params;
  const db=createAdminClient();
  const {data,error}=await db.from('releases')
    .select('slug,track_name,artist_name,distributor_name,artwork_url,release_date,release_time,dsp_links')
    .eq('slug',slug).maybeSingle();

  if(error||!data)return {
    title:'Release | LINK-TO-MIDAMA',
    robots:{index:false,follow:false}
  };

  const title=`${data.track_name} — ${data.artist_name}`;
  const releaseAt=data.release_date
    ? new Date(`${data.release_date}T${(data.release_time||'00:00:00').slice(0,8)}+02:00`).getTime()
    : 0;
  const required=['Spotify','Apple Music','YouTube Music','Deezer'];
  const isSmartlink=!!releaseAt&&Date.now()>=releaseAt&&required.every(name=>!!data.dsp_links?.[name]?.trim());
  const description=isSmartlink
    ? `Listen to ${data.track_name} by ${data.artist_name}. Open the official release smartlink by ${data.distributor_name||'LINK-TO-MIDAMA'}.`
    : `Pre-save ${data.track_name} by ${data.artist_name}. Follow the release countdown and find official listening links on LINK-TO-MIDAMA.`;
  const url=`${siteUrl()}/${data.slug}`;
  // A same-origin image endpoint makes the preview image easier for social crawlers to fetch.
  // The artwork URL hash changes when the admin replaces the uploaded artwork.
  const imageVersion=data.artwork_url
    ? createHash('sha256').update(data.artwork_url).digest('hex').slice(0,12)
    : null;
  const imageUrl=imageVersion
    ? `${siteUrl()}/api/og/${encodeURIComponent(data.slug)}?v=${imageVersion}`
    : null;
  const images=imageUrl?[{url:imageUrl,alt:`${data.track_name} by ${data.artist_name} — official cover artwork`}]:[];

  return {
    title:`${title} | LINK-TO-MIDAMA`,
    description,
    metadataBase:new URL(siteUrl()),
    alternates:{canonical:url},
    openGraph:{
      type:'website',
      url,
      siteName:'LINK-TO-MIDAMA',
      title,
      description,
      images
    },
    twitter:{
      card:imageUrl?'summary_large_image':'summary',
      title,
      description,
      images:imageUrl?[imageUrl]:[]
    }
  };
}

export default async function ReleasePage({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{presave?:string;presave_error?:string}>}){
  const {slug}=await params;const query=await searchParams;const supabase=createAdminClient();
  const {data}=await supabase.from('releases').select('*').eq('slug',slug).maybeSingle();if(!data)notFound();
  const r=data as Release;const releaseAt=getReleaseAt(r);const isReleased=releaseAt?Date.now()>=new Date(releaseAt).getTime():true;
  const isSmartlink=!!releaseAt&&isReleased&&REQUIRED_STREAMS.every(name=>!!r.dsp_links?.[name]?.trim());
  const presavePlatforms=PRESAVE_ORDER.filter(name=>!!r.presave_links?.[name]);
  return <main className="shell" style={{maxWidth:660}}>
    <header className="topbar"><div className="brand">LINK-TO-<span>MIDAMA</span></div><span className={`pill ${isSmartlink?'good':'warn'}`}>{isSmartlink?'OUT NOW':isReleased?'RELEASE LINKS PENDING':'COMING SOON'}</span></header>
    <section className="glass release-hero">
      <div className="eyebrow" style={{marginBottom:17}}>{r.distributor_name}</div>
      {r.artwork_url?<img src={r.artwork_url} alt={`${r.track_name} cover art`} className="cover" style={{maxWidth:390,margin:'0 auto 22px',display:'block'}}/>:<div className="cover" style={{maxWidth:390,margin:'0 auto 22px',display:'grid',placeItems:'center'}}><Music2 size={58}/></div>}
      <h1 className="release-title">{r.track_name}</h1><p className="muted release-artist">{r.artist_name}</p>
      {query.presave_error&&<div className="notice" style={{marginBottom:14}}>{query.presave_error}</div>}
      {releaseAt&&!isReleased&&<ReleaseCountdown releaseAt={releaseAt} enabled={r.countdown_enabled!==false}/>}
      <div className="platform-section">
        <div className="eyebrow">{isReleased?(isSmartlink?'LISTEN TO THE RELEASE':'RELEASE LINKS PENDING'):'UPCOMING RELEASE'}</div>
        {isReleased?(isSmartlink?STREAM_ORDER.map(name=><div className="dsp" key={name}><div><strong>{name==='YouTube Music'?'YouTube':name}</strong><div className="muted" style={{fontSize:11,marginTop:3}}>Listen now</div></div><a className="btn" href={r.dsp_links[name]} target="_blank" rel="noopener noreferrer">Listen now <ArrowUpRight size={15}/></a></div>):<p className="muted">The release date has arrived. The complete listening page will appear here as soon as all four streaming links have been added.</p>):<>
          {presavePlatforms.map(name=><div className="dsp" key={name}><div><strong>{name==='YouTube Music'?'YouTube':name}</strong><div className="muted" style={{fontSize:11,marginTop:3}}>Pre-save / pre-add</div></div><a className="btn" href={r.presave_links[name]} target="_blank" rel="noopener noreferrer">Pre-save <ArrowUpRight size={15}/></a></div>)}
          {presavePlatforms.length===0&&<p className="muted">Pre-save options will appear here when a genuine provider link is added.</p>}
        </>}
      </div>
      {!isSmartlink&&<ReleaseNotificationForm slug={r.slug} releaseDate={r.release_date}/>}
      <p className="muted" style={{fontSize:11,lineHeight:1.6,marginTop:22}}>{isSmartlink?'This is the permanent smartlink for this release.':'This is your permanent release page. Subscribe for daily countdown emails and a final email containing all four streaming links.'}</p>
    </section>
    <footer className="footer">Powered by LINK-TO-MIDAMA</footer>
  </main>;
}
