'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {createClient} from '@/lib/supabase-browser';
import type {Release,DspName} from '@/lib/types';

const DSP:DspName[]=['Spotify','YouTube Music','Deezer','Audiomack'];
type LinkMap=Record<string,string>;

function ReleaseManager({release,onSaved}:{release:Release;onSaved:()=>void}){
  const supabase=createClient();
  const [presaves,setPresaves]=useState<LinkMap>(release.presave_links||{});
  const [streams,setStreams]=useState<LinkMap>(release.dsp_links||{});
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{setPresaves(release.presave_links||{});setStreams(release.dsp_links||{})},[release]);
  async function save(){
    setBusy(true);setMessage('');
    const clean=(value:LinkMap)=>Object.fromEntries(Object.entries(value).map(([k,v])=>[k,v.trim()]).filter(([,v])=>!!v));
    const nextPresaves=clean(presaves),nextStreams=clean(streams);
    const today=new Date().toISOString().slice(0,10);
    const released=!release.release_date||release.release_date<=today;
    const nextStatus=released&&Object.keys(nextStreams).length?'smartlink':'presave';
    const nextStates:Record<string,'available'|'pending'>={};
    for(const name of DSP){if(nextStreams[name]||nextPresaves[name])nextStates[name]='available';else nextStates[name]='pending'}
    const {error}=await supabase.from('releases').update({presave_links:nextPresaves,dsp_links:nextStreams,dsp_status:nextStates,status:nextStatus}).eq('id',release.id);
    if(error)setMessage(error.message);else{setMessage('Platform links saved.');onSaved()}
    setBusy(false);
  }
  return <details style={{marginTop:12}}>
    <summary style={{cursor:'pointer',fontWeight:700,fontSize:13}}>Manage platform links</summary>
    <div style={{display:'grid',gap:12,marginTop:12}}>
      {DSP.map(name=><div key={name} className="field" style={{display:'grid',gap:7}}>
        <label>{name} — pre-save / pre-add URL</label>
        <input type="url" placeholder="https://…" value={presaves[name]||''} onChange={e=>setPresaves(p=>({...p,[name]:e.target.value}))}/>
        <label>{name} — streaming URL (after release)</label>
        <input type="url" placeholder="https://…" value={streams[name]||''} onChange={e=>setStreams(p=>({...p,[name]:e.target.value}))}/>
      </div>)}
      <button className="btn primary" type="button" disabled={busy} onClick={save}>{busy?'Saving…':'Save platform links'}</button>
      {message&&<div className="muted" style={{fontSize:12}}>{message}</div>}
      <p className="muted" style={{fontSize:11,lineHeight:1.5,margin:0}}>Only paste genuine URLs supplied by the streaming service or your distributor. A streaming URL is not automatically a pre-save URL. Spotify catalogue matching can still populate its streaming destination automatically.</p>
    </div>
  </details>;
}

export default function Dashboard(){
  const supabase=createClient();const router=useRouter();
  const [rows,setRows]=useState<Release[]>([]);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  const [track,setTrack]=useState('');const [artist,setArtist]=useState('');const [distributor,setDistributor]=useState('Mid-Ama Promo™');const [isrc,setIsrc]=useState('');const [upc,setUpc]=useState('');const [date,setDate]=useState('');const [art,setArt]=useState<File|null>(null);const [presaves,setPresaves]=useState<Record<string,string>>({});const [generatedUrl,setGeneratedUrl]=useState('');
  async function load(){const {data:{session}}=await supabase.auth.getSession();if(!session){router.replace('/admin');return}const {data,error}=await supabase.from('releases').select('*').order('created_at',{ascending:false});if(error)setMessage(error.message);setRows((data||[]) as Release[]);setLoading(false)}
  useEffect(()=>{load()},[]);
  async function createRelease(e:React.FormEvent){e.preventDefault();setBusy(true);setMessage('');setGeneratedUrl('');try{
    let artwork_url:string|null=null;
    if(!isrc.trim()&&!upc.trim())throw new Error('Enter at least an ISRC or UPC.');
    if(art){const ext=art.name.split('.').pop()||'jpg';const path=`${crypto.randomUUID()}.${ext}`;const {error}=await supabase.storage.from('artwork').upload(path,art,{upsert:false,contentType:art.type});if(error)throw error;artwork_url=supabase.storage.from('artwork').getPublicUrl(path).data.publicUrl}
    const baseSlug=track.trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'release';let slug=baseSlug;let created=false;let lastInsertError:unknown=null;
    for(let attempt=1;attempt<=50;attempt++){const candidate=attempt===1?baseSlug:`${baseSlug}-${attempt}`;const {data:existing,error:lookupError}=await supabase.from('releases').select('slug').eq('slug',candidate).maybeSingle();if(lookupError)throw lookupError;if(existing)continue;const cleanPresaves=Object.fromEntries(Object.entries(presaves).map(([k,v])=>[k,v.trim()]).filter(([,v])=>!!v));const {error:insertError}=await supabase.from('releases').insert({slug:candidate,track_name:track,artist_name:artist,distributor_name:distributor,identifier_type:isrc.trim()?'ISRC':'UPC',identifier:isrc.trim()||upc.trim(),isrc:isrc.trim()||null,upc:upc.trim()||null,artwork_url,release_date:date||null,status:'presave',presave_links:cleanPresaves,dsp_links:{},dsp_status:{}});if(!insertError){slug=candidate;created=true;break}lastInsertError=insertError;if((insertError as {code?:string}).code!=='23505')throw insertError}
    if(!created){if(lastInsertError)throw lastInsertError;throw new Error('Could not generate a unique release URL. Please try again.')}
    setGeneratedUrl(`${window.location.origin}/${slug}`);setTrack('');setArtist('');setIsrc('');setUpc('');setDate('');setArt(null);setPresaves({});await load();
  }catch(err){const e=err as {message?:string;details?:string;hint?:string;code?:string};const diagnostic=[e?.message,e?.details,e?.hint,e?.code?`Code: ${e.code}`:null].filter(Boolean).join(' — ');setMessage(diagnostic||(err instanceof Error?err.message:String(err))||'Could not create release')}finally{setBusy(false)}}
  async function logout(){await supabase.auth.signOut();router.push('/admin')}
  return <main className="shell"><header className="topbar"><Link className="brand" href="/">LINK-TO-<span>MIDAMA</span></Link><div style={{display:'flex',gap:9}}><span className="pill">PRIVATE DASHBOARD</span><button className="btn" onClick={logout}>Sign out</button></div></header>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'end',gap:15,margin:'28px 0'}}><div><div className="eyebrow">Control centre</div><h1 style={{fontSize:36,margin:'8px 0'}}>Your releases</h1><p className="muted" style={{margin:0}}>Create, monitor and manage your smartlinks.</p></div><div className="pill">{rows.length} links</div></div>
    <div className="grid" style={{alignItems:'start'}}><section className="glass" style={{padding:22}}><h2 style={{marginTop:0}}>Create a release</h2><form onSubmit={createRelease} style={{display:'grid',gap:14}}>
      <div className="field"><label>Distributor name (shown above artwork)</label><input required value={distributor} onChange={e=>setDistributor(e.target.value)}/></div><div className="field"><label>Track name</label><input required value={track} onChange={e=>setTrack(e.target.value)} placeholder="Ndincedeni"/></div><div className="field"><label>Artist name (shown below artwork)</label><input required value={artist} onChange={e=>setArtist(e.target.value)} placeholder="Midnight-Amapiano"/></div>
      <div className="grid"><div className="field"><label>ISRC</label><input value={isrc} onChange={e=>setIsrc(e.target.value)} placeholder="e.g. ZAABC2600001"/></div><div className="field"><label>UPC</label><input value={upc} onChange={e=>setUpc(e.target.value)} placeholder="e.g. 6001234567890"/></div></div><p className="muted" style={{fontSize:11,marginTop:-8}}>Enter both codes when available, or at least one. They improve exact catalogue matching.</p>
      <div className="field"><label>Scheduled release date</label><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></div><div className="field"><label>Cover artwork</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setArt(e.target.files?.[0]||null)}/><span className="muted" style={{fontSize:11}}>Square artwork recommended. Uploads to your Supabase Storage bucket.</span></div>
      <div style={{borderTop:'1px solid var(--line)',paddingTop:14}}><label style={{fontSize:13,color:'#c7cbd3'}}>Optional pre-save / pre-add URLs</label><p className="muted" style={{fontSize:11,marginTop:5}}>Paste provider-issued pre-save URLs where available. You can also add or update links later under each release.</p><div style={{display:'grid',gap:9}}>{DSP.map(d=><div className="field" key={d}><label>{d}</label><input type="url" placeholder="https://…" value={presaves[d]||''} onChange={e=>setPresaves(p=>({...p,[d]:e.target.value}))}/></div>)}</div></div>
      <button className="btn primary" disabled={busy||!track.trim()||!artist.trim()||(!isrc.trim()&&!upc.trim())}>{busy?'Creating…':'Create release link'}</button></form>
      {generatedUrl&&<div className="notice" style={{marginTop:14,display:'grid',gap:10,overflowWrap:'anywhere'}}><strong>Release link created</strong><a href={generatedUrl} target="_blank" rel="noopener noreferrer">{generatedUrl}</a><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="btn primary" onClick={()=>navigator.clipboard.writeText(generatedUrl)}>Copy release link</button><a className="btn" href={generatedUrl} target="_blank" rel="noopener noreferrer">Open release link ↗</a></div></div>}{message&&<div className="notice" style={{marginTop:14,overflowWrap:'anywhere'}}>{message}</div>}</section>
      <section style={{display:'grid',gap:13}}><div className="glass" style={{padding:22}}><div className="eyebrow">Release monitoring</div><h2 style={{margin:'8px 0'}}>Automatic checks</h2><p className="muted" style={{lineHeight:1.65,fontSize:13}}>The scheduled checker searches Spotify, YouTube, Deezer and Audiomack where their APIs are configured. It only saves matching public streaming destinations; it does not manufacture pre-save links.</p><span className="pill warn">Four-platform catalogue checks · scheduled checker required</span></div>
      <div className="glass" style={{padding:22}}><h2 style={{marginTop:0}}>Your links</h2>{loading?<p className="muted">Loading releases…</p>:rows.length===0?<p className="muted">No releases yet. Create your first link.</p>:<div style={{display:'grid',gap:12}}>{rows.map(r=><div className="dsp" key={r.id} style={{display:'block'}}><div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'start'}}><div style={{minWidth:0}}><strong>{r.track_name}</strong><div className="muted" style={{fontSize:12}}>{r.artist_name}</div><a href={`/${r.slug}`} target="_blank" className="muted" style={{fontSize:11}}>/ {r.slug} ↗</a></div><span className={`pill ${r.status==='smartlink'?'good':'warn'}`}>{r.status}</span></div><ReleaseManager release={r} onSaved={load}/></div>)}</div>}</div></section></div><footer className="footer">Private release management · LINK-TO-MIDAMA</footer></main>;
}
