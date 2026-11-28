import {NextRequest,NextResponse} from 'next/server';

export const dynamic='force-dynamic';

export async function GET(req:NextRequest){
  const code=req.nextUrl.searchParams.get('code');
  const state=req.nextUrl.searchParams.get('state');
  const error=req.nextUrl.searchParams.get('error');
  const expectedState=req.cookies.get('spotify_presave_state')?.value;
  const slug=req.cookies.get('spotify_presave_slug')?.value;
  const fail=(message:string)=>{
    const url=new URL(slug?`/${slug}`:'/',req.url);
    url.searchParams.set('presave_error',message);
    const response=NextResponse.redirect(url);
    response.cookies.delete('spotify_presave_state');
    response.cookies.delete('spotify_presave_slug');
    return response;
  };
  if(error)return fail('Spotify authorisation was cancelled.');
  if(!code||!state||!expectedState||state!==expectedState||!slug)
    return fail('Spotify authorisation could not be verified. Please try again.');

  const clientId=process.env.SPOTIFY_CLIENT_ID;
  const clientSecret=process.env.SPOTIFY_CLIENT_SECRET;
  const redirectUri=process.env.SPOTIFY_REDIRECT_URI;
  if(!clientId||!clientSecret||!redirectUri)return fail('Spotify OAuth is not configured.');

  try{
    const tokenRes=await fetch('https://accounts.spotify.com/api/token',{
      method:'POST',
      headers:{
        Authorization:'Basic '+Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
        'Content-Type':'application/x-www-form-urlencoded'
      },
      body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:redirectUri}),
      cache:'no-store'
    });
    if(!tokenRes.ok)return fail('Spotify could not authorise this pre-save. Please try again.');
    const tokenJson=await tokenRes.json();

    const {createAdminClient}=await import('@/lib/supabase-admin');
    const db=createAdminClient();
    const {data:release}=await db.from('releases').select('dsp_links,release_date').eq('slug',slug).maybeSingle();
    const spotifyUrl=release?.dsp_links?.Spotify;
    const albumId=spotifyUrl?.match(/spotify\.com\/album\/([A-Za-z0-9]+)/)?.[1];
    if(!albumId)return fail('The Spotify album is not available yet. Please try again later.');

    const saveRes=await fetch(`https://api.spotify.com/v1/me/library?uris=${encodeURIComponent(`spotify:album:${albumId}`)}`,{
      method:'PUT',
      headers:{Authorization:`Bearer ${tokenJson.access_token}`},
      cache:'no-store'
    });
    if(!saveRes.ok){
      const detail=await saveRes.text();
      return fail(saveRes.status===403
        ?'Spotify did not permit this save. The app may need approved access or the release may not support pre-saving.'
        :'Spotify could not save this release. Please try again.');
    }

    const url=new URL(`/${slug}`,req.url);
    url.searchParams.set('presave','success');
    const response=NextResponse.redirect(url);
    response.cookies.delete('spotify_presave_state');
    response.cookies.delete('spotify_presave_slug');
    return response;
  }catch{
    return fail('Something went wrong while saving this release to Spotify.');
  }
}
