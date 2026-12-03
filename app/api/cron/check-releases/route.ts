import {NextRequest,NextResponse} from 'next/server';
import {createClient as createSupabase} from '@supabase/supabase-js';
import {createHmac,randomBytes} from 'crypto';

export const dynamic='force-dynamic';

const supabase=()=>createSupabase(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type Match={url:string|null;matched:boolean;method:string;error?:string};
type ReleaseRow={id:string;slug:string;track_name:string;artist_name:string;identifier_type:'ISRC'|'UPC';identifier:string;isrc?:string|null;upc?:string|null;release_date:string|null;status:string;dsp_links?:Record<string,string>;dsp_status?:Record<string,string>;last_checked_at?:string|null};

const clean=(s:string)=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const exactTextMatch=(candidate:string,track:string,artist:string)=>{
  const c=clean(candidate),t=clean(track),a=clean(artist);
  return !!t&&!!a&&c.includes(t)&&c.includes(a);
};
const empty=(method:string):Match=>({url:null,matched:false,method});

async function spotifySearch(r:ReleaseRow):Promise<Match>{
  const id=process.env.SPOTIFY_CLIENT_ID,secret=process.env.SPOTIFY_CLIENT_SECRET;
  if(!id||!secret)return {...empty('not-configured'),error:'Spotify credentials missing'};
  try{
    const tokenRes=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(`${id}:${secret}`).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',cache:'no-store'});
    if(!tokenRes.ok)return {...empty('api-error'),error:`Spotify token HTTP ${tokenRes.status}`};
    const token=(await tokenRes.json()).access_token;
    const identifiers:[string,'ISRC'|'UPC'][]=[];
    const isrc=r.isrc||(r.identifier_type==='ISRC'?r.identifier:'');
    const upc=r.upc||(r.identifier_type==='UPC'?r.identifier:'');
    if(isrc)identifiers.push([isrc,'ISRC']);
    if(upc)identifiers.push([upc,'UPC']);
    for(const [value,type] of identifiers){
      const q=type==='ISRC'?`isrc:${value}`:`upc:${value}`;
      const mediaType=type==='ISRC'?'track':'album';
      const res=await fetch(`https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=${mediaType}&limit=10&market=ZA`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store'});
      if(!res.ok)return {...empty('api-error'),error:`Spotify ${type} search HTTP ${res.status}`};
      const json=await res.json();
      const items=type==='ISRC'?(json.tracks?.items||[]):(json.albums?.items||[]);
      const found=items.find((item:any)=>{
        const returned=type==='ISRC'?item.external_ids?.isrc:item.external_ids?.upc;
        return returned?.toUpperCase()===value.toUpperCase();
      });
      if(found){
        const url=type==='ISRC'?found.album?.external_urls?.spotify:found.external_urls?.spotify;
        if(url)return {url,matched:true,method:`exact-${type.toLowerCase()}`};
      }
    }
    return empty('not-found');
  }catch(e){return {...empty('api-error'),error:e instanceof Error?e.message:'Spotify request failed'};}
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

function oauthEncode(value:string){return encodeURIComponent(value).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());}
async function audiomackSearch(r:ReleaseRow):Promise<Match>{
  const key=process.env.AUDIOMACK_CONSUMER_KEY,secret=process.env.AUDIOMACK_CONSUMER_SECRET;
  const token=process.env.AUDIOMACK_ACCESS_TOKEN||'',tokenSecret=process.env.AUDIOMACK_ACCESS_TOKEN_SECRET||'';
  if(!key||!secret)return {...empty('not-configured'),error:'Audiomack consumer key/secret missing'};
  try{
    const url='https://api.audiomack.com/v1/search';
    const query={q:`${r.track_name} ${r.artist_name}`,show:'songs',limit:'25'};
    const oauth:Record<string,string>={oauth_consumer_key:key,oauth_nonce:randomBytes(16).toString('hex'),oauth_signature_method:'HMAC-SHA1',oauth_timestamp:Math.floor(Date.now()/1000).toString(),oauth_version:'1.0'};
    if(token)oauth.oauth_token=token;
    const params:Record<string,string>={...query,...oauth};
    const normalized=Object.keys(params).sort().map(k=>`${oauthEncode(k)}=${oauthEncode(params[k])}`).join('&');
    const base=`GET&${oauthEncode(url)}&${oauthEncode(normalized)}`;
    const signingKey=`${oauthEncode(secret)}&${oauthEncode(tokenSecret)}`;
    oauth.oauth_signature=createHmac('sha1',signingKey).update(base).digest('base64');
    const auth='OAuth '+Object.keys(oauth).sort().map(k=>`${oauthEncode(k)}="${oauthEncode(oauth[k])}"`).join(', ');
    const res=await fetch(`${url}?q=${encodeURIComponent(query.q)}&show=songs&limit=25`,{headers:{Authorization:auth},cache:'no-store'});
    if(!res.ok)return {...empty('api-error'),error:`Audiomack HTTP ${res.status}`};
    const json=await res.json();
    const items=json.results||json.data||json||[];
    const list=Array.isArray(items)?items:[];
    const found=list.find((x:any)=>exactTextMatch(`${x.title||x.name||''} ${x.artist||x.artist_name||''}`,r.track_name,r.artist_name));
    const link=found?.url||found?.link||found?.share_url||
      (found?.uploader?.url_slug&&found?.url_slug
        ?`https://audiomack.com/${found.uploader.url_slug}/song/${found.url_slug}`
        :null);
    return link?{url:link,matched:true,method:'title-artist-search'}:empty('not-found');
  }catch(e){return {...empty('api-error'),error:e instanceof Error?e.message:'Audiomack request failed'};}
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
  const today=new Date().toISOString().slice(0,10);
  for(const r of due as ReleaseRow[]){
    const links={...(r.dsp_links||{})};
    const states={...(r.dsp_status||{})};
    const [spotify,youtube,deezer,audiomack]=await Promise.all([spotifySearch(r),youtubeSearch(r),deezerSearch(r),audiomackSearch(r)]);
    const matches:Record<string,Match>={'Spotify':spotify,'YouTube Music':youtube,'Deezer':deezer,'Audiomack':audiomack};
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
    const isReleased=!r.release_date||r.release_date<=today;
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
  return NextResponse.json({
    checked:results.length,
    queued:(releases||[]).length,
    results,
    note:'Automatic discovery saves matching public streaming URLs only. It does not create provider pre-save/pre-add links. YouTube results are title/artist search matches and should be checked for official-channel accuracy.'
  });
}
