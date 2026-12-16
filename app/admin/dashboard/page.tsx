'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {createClient} from '@/lib/supabase-browser';
import type {Release,DspName} from '@/lib/types';

const DSP:DspName[]=['Spotify','Apple Music','YouTube Music','Deezer'];
const PRESAVE:DspName[]=['YouTube Music','Deezer','Audius','Amazon Music','TIDAL'];
type LinkMap=Record<string,string>;

function ReleaseManager({release,onSaved}:{release:Release;onSaved:()=>void}){
  const supabase=createClient();
  const [presaves,setPresaves]=useState<LinkMap>(release.presave_links||{});
  const [streams,setStreams]=useState<LinkMap>(release.dsp_links||{});
  const [releaseDate,setReleaseDate]=useState(release.release_date||'');
  const [releaseTime,setReleaseTime]=useState((release.release_time||'00:00:00').slice(0,5));
  const [countdownEnabled,setCountdownEnabled]=useState(release.countdown_enabled!==false);
  const [remindersEnabled,setRemindersEnabled]=useState(release.reminders_enabled!==false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [subscriberCount,setSubscriberCount]=useState(0);
  const [subscribers,setSubscribers]=useState<Array<{id:string;email:string;preferred_platform:string|null;released_sent_at:string|null;last_daily_reminder_sent_on:string|null;unsubscribed_at:string|null;last_error:string|null}>>([]);
  const [showSubscribers,setShowSubscribers]=useState(false);
  useEffect(()=>{(async()=>{const {data:{session}}=await supabase.auth.getSession();if(!session)return;const res=await fetch(`/api/admin/subscribers?releaseId=${encodeURIComponent(release.id)}`,{headers:{Authorization:`Bearer ${session.access_token}`}});if(res.ok){const data=await res.json();setSubscribers(data.subscribers||[]);setSubscriberCount((data.subscribers||[]).filter((x:any)=>!x.unsubscribed_at).length)}})()},[release.id]);
  useEffect(()=>{setPresaves(release.presave_links||{});setStreams(release.dsp_links||{});setReleaseDate(release.release_date||'');setReleaseTime((release.release_time||'00:00:00').slice(0,5));setCountdownEnabled(release.countdown_enabled!==false);setRemindersEnabled(release.reminders_enabled!==false)},[release]);
  async function save(){
    setBusy(true);setMessage('');
    const clean=(value:LinkMap)=>Object.fromEntries(Object.entries(value).map(([k,v])=>[k,v.trim()]).filter(([,v])=>!!v));
    const nextPresaves=clean(presaves),nextStreams=clean(streams);
    const releaseAt=releaseDate?new Date(`${releaseDate}T${releaseTime||'00:00'}:00+02:00`).getTime():0;
    const released=!releaseDate||Date.now()>=releaseAt;
    const nextStatus=released&&DSP.every(name=>!!nextStreams[name])?'smartlink':'presave';
    const nextStates:Record<string,'available'|'pending'>={};
    for(const name of DSP){if(nextStreams[name]||nextPresaves[name])nextStates[name]='available';else nextStates[name]='pending'}
    const {error}=await supabase.from('releases').update({presave_links:nextPresaves,dsp_links:nextStreams,dsp_status:nextStates,status:nextStatus,release_date:releaseDate||null,release_time:releaseTime||'00:00',release_timezone:'Africa/Johannesburg',countdown_enabled:countdownEnabled,reminders_enabled:remindersEnabled}).eq('id',release.id);
    if(error)setMessage(error.message);else{setMessage('Platform links saved.');onSaved()}
    setBusy(false);
  }
  return <details style={{marginTop:12}}>
    <summary style={{cursor:'pointer',fontWeight:700,fontSize:13}}>Manage platform links</summary>
    <div style={{display:'grid',gap:12,marginTop:12}}>
      <div className="grid"><div className="field"><label>Release date</label><input type="date" value={releaseDate} onChange={e=>setReleaseDate(e.target.value)}/></div><div className="field"><label>Release time (SAST)</label><input type="time" value={releaseTime} onChange={e=>setReleaseTime(e.target.value)}/></div></div>
      <div className="field"><label><input type="checkbox" checked={countdownEnabled} onChange={e=>setCountdownEnabled(e.target.checked)}/> Show countdown</label><label><input type="checkbox" checked={remindersEnabled} onChange={e=>setRemindersEnabled(e.target.checked)}/> Send email reminders</label></div>
      {PRESAVE.map(name=><div key={name} className="field" style={{display:'grid',gap:7}}>
        <label>{name} — genuine pre-save / pre-add URL (optional)</label>
        <input type="url" placeholder="Provider-issued pre-save URL" value={presaves[name]||''} onChange={e=>setPresaves(p=>({...p,[name]:e.target.value}))}/>
      </div>)}
      <div style={{borderTop:'1px solid var(--line)',paddingTop:12}}><strong>Streaming destinations</strong></div>
      {DSP.map(name=><div key={name} className="field" style={{display:'grid',gap:7}}>
        <label>{name==='YouTube Music'?'YouTube':name} — streaming URL (after release)</label>
        <input type="url" placeholder="https://…" value={streams[name]||''} onChange={e=>setStreams(p=>({...p,[name]:e.target.value}))}/>
      </div>)}
      <button className="btn primary" type="button" disabled={busy} onClick={save}>{busy?'Saving…':'Save platform links'}</button>
      {message&&<div className="muted" style={{fontSize:12}}>{message}</div>}
      <div style={{borderTop:'1px solid var(--line)',paddingTop:10,marginTop:4}}><button className="btn" type="button" onClick={()=>setShowSubscribers(v=>!v)}>Email subscribers ({subscriberCount})</button>{showSubscribers&&<div style={{display:'grid',gap:8,marginTop:10}}>{subscribers.length===0?<span className="muted" style={{fontSize:12}}>No subscribers yet.</span>:subscribers.map(sub=><div key={sub.id} className="dsp" style={{display:'block'}}><strong style={{fontSize:12}}>{sub.email}</strong>{sub.preferred_platform&&<div className="muted" style={{fontSize:10}}>Preferred platform: {sub.preferred_platform}</div>}<div className="muted" style={{fontSize:10,marginTop:4}}>{sub.unsubscribed_at?'Unsubscribed':sub.last_error?`Delivery failed: ${sub.last_error}`:sub.released_sent_at?'Final Smartlink email sent':sub.last_daily_reminder_sent_on?`Daily reminder sent ${sub.last_daily_reminder_sent_on}`:'Subscribed · daily reminders pending'}</div></div>)}</div>}</div>
      <p className="muted" style={{fontSize:11,lineHeight:1.5,margin:0}}>Only paste genuine provider-issued pre-save URLs. Spotify and Apple Music are intentionally hidden before release and are available here only as post-release streaming destinations.</p>
    </div>
  </details>;
}

export default function Dashboard(){
  const supabase=createClient();const router=useRouter();
  const [rows,setRows]=useState<Release[]>([]);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  const [track,setTrack]=useState('');const [artist,setArtist]=useState('');const [distributor,setDistributor]=useState('Mid-Ama Promo™');const [isrc,setIsrc]=useState('');const [upc,setUpc]=useState('');const [date,setDate]=useState('');const [time,setTime]=useState('12:00');const [countdownEnabled,setCountdownEnabled]=useState(true);const [remindersEnabled,setRemindersEnabled]=useState(true);const [art,setArt]=useState<File|null>(null);const [presaves,setPresaves]=useState<Record<string,string>>({});const [generatedUrl,setGeneratedUrl]=useState('');
  async function load(){const {data:{session}}=await supabase.auth.getSession();if(!session){router.replace('/admin');return}const {data,error}=await supabase.from('releases').select('*').order('created_at',{ascending:false});if(error)setMessage(error.message);setRows((data||[]) as Release[]);setLoading(false)}
  useEffect(()=>{load()},[]);
  async function createRelease(e:React.FormEvent){e.preventDefault();setBusy(true);setMessage('');setGeneratedUrl('');try{
    let artwork_url:string|null=null;
    if(!isrc.trim()&&!upc.trim())throw new Error('Enter at least an ISRC or UPC.');
    if(art){const ext=art.name.split('.').pop()||'jpg';const path=`${crypto.randomUUID()}.${ext}`;const {error}=await supabase.storage.from('artwork').upload(path,art,{upsert:false,contentType:art.type});if(error)throw error;artwork_url=supabase.storage.from('artwork').getPublicUrl(path).data.publicUrl}
    const baseSlug=track.trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'release';let slug=baseSlug;let created=false;let lastInsertError:unknown=null;
    for(let attempt=1;attempt<=50;attempt++){const candidate=attempt===1?baseSlug:`${baseSlug}-${attempt}`;const {data:existing,error:lookupError}=await supabase.from('releases').select('slug').eq('slug',candidate).maybeSingle();if(lookupError)throw lookupError;if(existing)continue;const cleanPresaves:Record<string,string>=Object.fromEntries(Object.entries(presaves as Record<string,string>).map(([k,v])=>[k,v.trim()]).filter((entry)=>!!entry[1]));const {error:insertError}=await supabase.from('releases').insert({slug:candidate,track_name:track,artist_name:artist,distributor_name:distributor,identifier_type:isrc.trim()?'ISRC':'UPC',identifier:isrc.trim()||upc.trim(),isrc:isrc.trim()||null,upc:upc.trim()||null,artwork_url,release_date:date||null,release_time:time||'12:00',release_timezone:'Africa/Johannesburg',countdown_enabled:countdownEnabled,reminders_enabled:remindersEnabled,status:'presave',presave_links:cleanPresaves,dsp_links:{},dsp_status:{}});if(!insertError){slug=candidate;created=true;break}lastInsertError=insertError;if((insertError as {code?:string}).code!=='23505')throw insertError}
    if(!created){if(lastInsertError)throw lastInsertError;throw new Error('Could not generate a unique release URL. Please try again.')}
    setGeneratedUrl(`${window.location.origin}/${slug}`);setTrack('');setArtist('');setIsrc('');setUpc('');setDate('');setTime('12:00');setCountdownEnabled(true);setRemindersEnabled(true);setArt(null);setPresaves({});await load();
  }catch(err){const e=err as {message?:string;details?:string;hint?:string;code?:string};const diagnostic=[e?.message,e?.details,e?.hint,e?.code?`Code: ${e.code}`:null].filter(Boolean).join(' — ');setMessage(diagnostic||(err instanceof Error?err.message:String(err))||'Could not create release')}finally{setBusy(false)}}
  async function logout(){await supabase.auth.signOut();router.push('/admin')}
  return <main className="shell"><header className="topbar"><Link className="brand" href="/">LINK-TO-<span>MIDAMA</span></Link><div style={{display:'flex',gap:9}}><span className="pill">PRIVATE DASHBOARD</span><button className="btn" onClick={logout}>Sign out</button></div></header>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'end',gap:15,margin:'28px 0'}}><div><div className="eyebrow">Control centre</div><h1 style={{fontSize:36,margin:'8px 0'}}>Your releases</h1><p className="muted" style={{margin:0}}>Create, monitor and manage your smartlinks.</p></div><div className="pill">{rows.length} links</div></div>
    <div className="grid" style={{alignItems:'start'}}><section className="glass" style={{padding:22}}><h2 style={{marginTop:0}}>Create a release</h2><form onSubmit={createRelease} style={{display:'grid',gap:14}}>
      <div className="field"><label>Distributor name (shown above artwork)</label><input required value={distributor} onChange={e=>setDistributor(e.target.value)}/></div><div className="field"><label>Track name</label><input required value={track} onChange={e=>setTrack(e.target.value)} placeholder="Ndincedeni"/></div><div className="field"><label>Artist name (shown below artwork)</label><input required value={artist} onChange={e=>setArtist(e.target.value)} placeholder="Midnight-Amapiano"/></div>
      <div className="grid"><div className="field"><label>ISRC</label><input value={isrc} onChange={e=>setIsrc(e.target.value)} placeholder="e.g. ZAABC2600001"/></div><div className="field"><label>UPC</label><input value={upc} onChange={e=>setUpc(e.target.value)} placeholder="e.g. 6001234567890"/></div></div><p className="muted" style={{fontSize:11,marginTop:-8}}>Enter both codes when available, or at least one. Keep these identifiers with your release metadata.</p>
      <div className="grid"><div className="field"><label>Scheduled release date</label><input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></div><div className="field"><label>Release time (SAST)</label><input type="time" required value={time} onChange={e=>setTime(e.target.value)}/></div></div><div className="field" style={{gap:9}}><label><input type="checkbox" checked={countdownEnabled} onChange={e=>setCountdownEnabled(e.target.checked)}/> Show countdown on public page</label><label><input type="checkbox" checked={remindersEnabled} onChange={e=>setRemindersEnabled(e.target.checked)}/> Send daily countdown and final Smartlink email</label><span className="muted" style={{fontSize:11}}>Release times use South African Standard Time (SAST).</span></div><div className="field"><label>Cover artwork</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setArt(e.target.files?.[0]||null)}/><span className="muted" style={{fontSize:11}}>Square artwork recommended. Uploads to your Supabase Storage bucket.</span></div>
      <div style={{borderTop:'1px solid var(--line)',paddingTop:14}}><label style={{fontSize:13,color:'#c7cbd3'}}>Optional genuine pre-save / pre-add URLs</label><p className="muted" style={{fontSize:11,marginTop:5}}>Only add provider-issued pre-save URLs for platforms that genuinely support the action. Spotify and Apple Music are excluded before release.</p><div style={{display:'grid',gap:9}}>{PRESAVE.map(d=><div className="field" key={d}><label>{d}</label><input type="url" placeholder="Provider-issued pre-save URL" value={presaves[d]||''} onChange={e=>setPresaves(p=>({...p,[d]:e.target.value}))}/></div>)}</div></div>
      <button className="btn primary" disabled={busy||!track.trim()||!artist.trim()||(!isrc.trim()&&!upc.trim())}>{busy?'Creating…':'Create release link'}</button></form>
      {generatedUrl&&<div className="notice" style={{marginTop:14,display:'grid',gap:10,overflowWrap:'anywhere'}}><strong>Release link created</strong><a href={generatedUrl} target="_blank" rel="noopener noreferrer">{generatedUrl}</a><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="btn primary" onClick={()=>navigator.clipboard.writeText(generatedUrl)}>Copy release link</button><a className="btn" href={generatedUrl} target="_blank" rel="noopener noreferrer">Open release link ↗</a></div></div>}{message&&<div className="notice" style={{marginTop:14,overflowWrap:'anywhere'}}>{message}</div>}</section>
      <section style={{display:'grid',gap:13}}><div className="glass" style={{padding:22}}><div className="eyebrow">Release notifications</div><h2 style={{margin:'8px 0'}}>Countdown & Smartlink automation</h2><p className="muted" style={{lineHeight:1.65,fontSize:13}}>You enter all four streaming links manually. The scheduled checker sends daily countdown emails and sends the final Smartlink email only after release time and once all four links are saved.</p><span className="pill warn">Daily reminders + four-link Smartlink activation · scheduler required</span></div>
      <div className="glass" style={{padding:22}}><h2 style={{marginTop:0}}>Your links</h2>{loading?<p className="muted">Loading releases…</p>:rows.length===0?<p className="muted">No releases yet. Create your first link.</p>:<div style={{display:'grid',gap:12}}>{rows.map(r=><div className="dsp" key={r.id} style={{display:'block'}}><div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'start'}}><div style={{minWidth:0}}><strong>{r.track_name}</strong><div className="muted" style={{fontSize:12}}>{r.artist_name}</div><a href={`/${r.slug}`} target="_blank" className="muted" style={{fontSize:11}}>/ {r.slug} ↗</a></div><span className={`pill ${r.status==='smartlink'?'good':'warn'}`}>{r.status}</span></div><div className="muted" style={{fontSize:11,marginTop:5}}>Release: {r.release_date||'Not set'} · {(r.release_time||'00:00').slice(0,5)} SAST</div><ReleaseManager release={r} onSaved={load}/></div>)}</div>}</div></section></div><footer className="footer">Private release management · LINK-TO-MIDAMA</footer></main>;
}
