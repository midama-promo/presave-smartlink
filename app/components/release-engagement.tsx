'use client';
import {useEffect,useMemo,useState} from 'react';

function parts(ms:number){
  const total=Math.max(0,Math.floor(ms/1000));
  return {days:Math.floor(total/86400),hours:Math.floor((total%86400)/3600),minutes:Math.floor((total%3600)/60),seconds:total%60};
}
function pad(n:number){return String(n).padStart(2,'0')}

export function ReleaseCountdown({releaseAt,enabled}:{releaseAt:string|null;enabled:boolean}){
  const target=useMemo(()=>releaseAt?new Date(releaseAt).getTime():null,[releaseAt]);
  const [now,setNow]=useState<number|null>(null);
  useEffect(()=>{setNow(Date.now());const id=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(id)},[]);
  if(!enabled||!target||now===null||now>=target)return null;
  const t=parts(target-now);
  return <section className="countdown-card" aria-label="Release countdown">
    <div className="eyebrow">THE WAIT IS ALMOST OVER</div>
    <h2>Release countdown</h2>
    <div className="countdown-grid">
      {[['DAYS',String(t.days)],['HOURS',pad(t.hours)],['MINUTES',pad(t.minutes)],['SECONDS',pad(t.seconds)]].map(([label,value])=><div className="countdown-unit" key={label}><strong>{value}</strong><span>{label}</span></div>)}
    </div>
    <p className="muted">All times shown for the scheduled release in South Africa (SAST).</p>
  </section>;
}

export function ReleaseNotificationForm({slug}:{slug:string}){
  const [email,setEmail]=useState('');const [preferredPlatform,setPreferredPlatform]=useState('');const [consent,setConsent]=useState(false);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [ok,setOk]=useState(false);
  async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setMessage('');setOk(false);try{
    const website=String(new FormData(e.currentTarget).get('website')||'');
    const res=await fetch('/api/notifications/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug,email,preferredPlatform,consent,website})});
    const data=await res.json();if(!res.ok)throw new Error(data.error||'Could not save your notification request.');
    setOk(true);setMessage(data.message||'You are subscribed. We will email you when the release is available.');setEmail('');setConsent(false);
  }catch(err){setMessage(err instanceof Error?err.message:'Something went wrong.')}finally{setBusy(false)}}
  return <section className="notify-card">
    <div className="eyebrow">NEVER MISS THE RELEASE</div><h2>Want a reminder?</h2>
    <p className="muted">Can't find your preferred pre-save platform? Leave your email and we'll let you know when this release is available.</p>
    <form onSubmit={submit} className="notify-form">
      <label className="sr-only" htmlFor="notify-email">Email address</label>
      <input id="notify-email" type="email" autoComplete="email" required maxLength={254} placeholder="Your email address" value={email} onChange={e=>setEmail(e.target.value)}/>
      <label className="sr-only" htmlFor="preferred-platform">Preferred platform</label>
      <select id="preferred-platform" value={preferredPlatform} onChange={e=>setPreferredPlatform(e.target.value)}><option value="">Which platform were you hoping for? (Optional)</option>{['Spotify','Apple Music','YouTube Music','Deezer','Audius','Amazon Music','TIDAL','Other'].map(p=><option value={p} key={p}>{p}</option>)}</select>
      <label className="consent-row"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/><span>Email me release reminders, including a reminder before release and a link when it is available. I can unsubscribe at any time.</span></label>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="honeypot" />
      <button className="btn primary" disabled={busy||!consent}>{busy?'Saving…':'Notify me'}</button>
    </form>
    {message&&<p className={ok?'success-text':'error-text'} role="status">{message}</p>}
    <p className="muted tiny">Your email is used only for this release's reminders. Every email includes an unsubscribe link.</p>
  </section>;
}
