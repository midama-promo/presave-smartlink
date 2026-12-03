import {NextRequest,NextResponse} from 'next/server';
import {createClient as createSupabase} from '@supabase/supabase-js';

export const dynamic='force-dynamic';

const supabase=()=>createSupabase(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type SpotifyMatch={url:string|null;matched:boolean;albumId:string|null};

async function spotifySearch(identifier:string,type:'ISRC'|'UPC'):Promise<SpotifyMatch>{
  const id=process.env.SPOTIFY_CLIENT_ID;
  const secret=process.env.SPOTIFY_CLIENT_SECRET;
  if(!id||!secret)return {url:null,matched:false,albumId:null};

  const tokenRes=await fetch('https://accounts.spotify.com/api/token',{
    method:'POST',
    headers:{
      Authorization:'Basic '+Buffer.from(`${id}:${secret}`).toString('base64'),
      'Content-Type':'application/x-www-form-urlencoded'
    },
    body:'grant_type=client_credentials',
    cache:'no-store'
  });
  if(!tokenRes.ok)return {url:null,matched:false,albumId:null};
  const token=(await tokenRes.json()).access_token;
  const q=type==='ISRC'?`isrc:${identifier}`:`upc:${identifier}`;
  const mediaType=type==='ISRC'?'track':'album';
  const res=await fetch(`https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=${mediaType}&limit=10&market=ZA`,{
    headers:{Authorization:`Bearer ${token}`},
    cache:'no-store'
  });
  if(!res.ok)return {url:null,matched:false,albumId:null};
  const json=await res.json();
  const items=type==='ISRC'?(json.tracks?.items||[]):(json.albums?.items||[]);
  const found=items.find((item:any)=>{
    const value=type==='ISRC'?item.external_ids?.isrc:item.external_ids?.upc;
    return value?.toUpperCase()===identifier.toUpperCase();
  });
  if(!found)return {url:null,matched:false,albumId:null};
  const albumId=type==='ISRC'?found.album?.id:found.id;
  const albumUrl=type==='ISRC'?found.album?.external_urls?.spotify:found.external_urls?.spotify;
  return {url:albumUrl||null,matched:!!albumId,albumId:albumId||null};
}

export async function GET(req:NextRequest){
  const auth=req.headers.get('authorization');
  if(!process.env.CRON_SECRET||auth!==`Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({error:'Unauthorized'},{status:401});
  if(!process.env.SUPABASE_SERVICE_ROLE_KEY)
    return NextResponse.json({error:'Missing service role key'},{status:500});

  const db=supabase();
  const {data:releases,error}=await db.from('releases').select('*');
  if(error)return NextResponse.json({error:error.message},{status:500});

  const results=[];
  const today=new Date().toISOString().slice(0,10);
  for(const r of releases||[]){
    const found=await spotifySearch(r.identifier,r.identifier_type);
    const links={...(r.dsp_links||{})};
    const states={...(r.dsp_status||{})};
    if(found.matched&&found.url){
      links.Spotify=found.url;
      states.Spotify='available';
    } else if (links.Spotify) {
      // Preserve a manually verified Spotify track URL when catalogue search
      // cannot resolve an album match. Do not downgrade a valid destination.
      states.Spotify='available';
    } else {
      states.Spotify='pending';
    }

    // A catalogue match before the scheduled date is a pre-release target,
    // not proof that the track is publicly streamable yet.
    const isReleased=!r.release_date||r.release_date<=today;
    const hasLiveLink=Object.keys(links).some((name)=>states[name]==='available'&&!!links[name]);
    const nextStatus=isReleased&&hasLiveLink?'smartlink':'presave';

    const {error:updateError}=await db.from('releases').update({
      dsp_links:links,
      dsp_status:states,
      status:nextStatus,
      last_checked_at:new Date().toISOString()
    }).eq('id',r.id);

    results.push({
      slug:r.slug,
      spotify:found.matched?'matched':'not-found',
      spotifyAlbumId:found.albumId,
      releaseDate:r.release_date,
      status:nextStatus,
      error:updateError?.message||null
    });
  }
  return NextResponse.json({
    checked:results.length,
    results,
    note:'Automatic catalogue matching currently supports Spotify. Other DSPs need their own approved catalogue or partner integrations.'
  });
}
