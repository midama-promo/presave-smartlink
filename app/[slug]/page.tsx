import {notFound} from 'next/navigation';
import {createAdminClient} from '@/lib/supabase-admin';
import type {Release,DspName} from '@/lib/types';
import {Music2,ArrowUpRight,CheckCircle2} from 'lucide-react';

const ORDER:DspName[]=['Spotify','Apple Music','YouTube Music','Deezer','Audiomack'];

export default async function ReleasePage({
  params,
  searchParams
}:{
  params:Promise<{slug:string}>;
  searchParams:Promise<{presave?:string;presave_error?:string}>
}){
  const {slug}=await params;
  const query=await searchParams;
  const supabase=createAdminClient();
  const {data}=await supabase.from('releases').select('*').eq('slug',slug).maybeSingle();
  if(!data)notFound();

  const r=data as Release;
  const isReleased=!r.release_date||r.release_date<=new Date().toISOString().slice(0,10);
  const isSmartlink=isReleased&&r.status==='smartlink';
  const action=isSmartlink?'Listen now':'Pre-save';
  const spotifyAlbumId=r.dsp_links?.Spotify?.match(/spotify\.com\/album\/([A-Za-z0-9]+)/)?.[1];
  const spotifyPresaveReady=!isReleased&&!!spotifyAlbumId;

  return <main className="shell" style={{maxWidth:660}}>
    <header className="topbar">
      <div className="brand">LINK-TO-<span>MIDAMA</span></div>
      <span className="pill">{isSmartlink?'OUT NOW':'COMING SOON'}</span>
    </header>
    <section className="glass" style={{padding:'clamp(20px,5vw,38px)',marginTop:25,textAlign:'center'}}>
      <div className="eyebrow" style={{marginBottom:17}}>{r.distributor_name}</div>
      {r.artwork_url
        ?<img src={r.artwork_url} alt={`${r.track_name} cover art`} className="cover" style={{maxWidth:390,margin:'0 auto 22px',display:'block'}}/>
        :<div className="cover" style={{maxWidth:390,margin:'0 auto 22px',display:'grid',placeItems:'center'}}><Music2 size={58}/></div>}
      <h1 style={{fontSize:'clamp(30px,6vw,44px)',margin:'0 0 5px'}}>{r.track_name}</h1>
      <p className="muted" style={{margin:'0 0 25px'}}>{r.artist_name}</p>

      {query.presave==='success'&&<div className="notice" style={{marginBottom:14,display:'flex',gap:8,alignItems:'center',justifyContent:'center'}}><CheckCircle2 size={17}/> Saved to your Spotify library. You're ready for release day.</div>}
      {query.presave_error&&<div className="notice" style={{marginBottom:14}}>{query.presave_error}</div>}

      <div style={{display:'grid',gap:10,textAlign:'left'}}>
        {ORDER.map(name=>{
          const href=isSmartlink?r.dsp_links?.[name]:r.presave_links?.[name];
          const status=r.dsp_status?.[name];
          const spotifyPreSave=name==='Spotify'&&spotifyPresaveReady;
          const destination=spotifyPreSave?`/api/spotify/presave/start?slug=${encodeURIComponent(r.slug)}`:href;
          const label=spotifyPreSave?'Pre-save on Spotify':action;
          const detail=destination?label:status==='available'?'Available':name==='Spotify'?'Waiting for Spotify catalogue match':'Add a provider link in the admin dashboard';
          return <div className="dsp" key={name}>
            <div>
              <strong>{name}</strong>
              <div className="muted" style={{fontSize:11,marginTop:3}}>{detail}</div>
            </div>
            {destination
              ?<a className="btn" href={destination} target={spotifyPreSave?undefined:'_blank'} rel={spotifyPreSave?undefined:'noopener noreferrer'}>{label} <ArrowUpRight size={15}/></a>
              :<span className="pill">{spotifyPreSave?'Pre-save':name==='Spotify'?'Checking catalogue':'Not configured'}</span>}
          </div>;
        })}
      </div>
      <p className="muted" style={{fontSize:11,lineHeight:1.6,marginTop:22}}>
        {isSmartlink
          ?'This release is available on the confirmed services above. Other platforms may appear as they publish the release.'
          :'This page is your permanent release link. Pre-save actions appear only when the relevant platform has supplied a valid upcoming-release destination. Confirmed streaming links will replace them after release.'}
      </p>
    </section>
    <footer className="footer">Powered by LINK-TO-MIDAMA</footer>
  </main>;
}
