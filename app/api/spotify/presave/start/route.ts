import {NextRequest,NextResponse} from 'next/server';
import {createAdminClient} from '@/lib/supabase-admin';
import {randomBytes} from 'crypto';

export const dynamic='force-dynamic';

export async function GET(req:NextRequest){
  const slug=req.nextUrl.searchParams.get('slug');
  if(!slug)return NextResponse.json({error:'Missing release slug'},{status:400});
  const clientId=process.env.SPOTIFY_CLIENT_ID;
  const redirectUri=process.env.SPOTIFY_REDIRECT_URI;
  if(!clientId||!redirectUri)
    return NextResponse.json({error:'Spotify OAuth is not configured'},{status:503});

  const db=createAdminClient();
  const {data:release}=await db.from('releases').select('slug,release_date,dsp_links').eq('slug',slug).maybeSingle();
  if(!release)return NextResponse.json({error:'Release not found'},{status:404});
  const spotifyUrl=release.dsp_links?.Spotify;
  const albumId=spotifyUrl?.match(/spotify\.com\/album\/([A-Za-z0-9]+)/)?.[1];
  if(!albumId)return NextResponse.json({error:'Spotify has not supplied a matching album yet. The pre-save button will become available after catalogue detection.'},{status:409});

  if(release.release_date&&release.release_date<=new Date().toISOString().slice(0,10))
    return NextResponse.redirect(new URL(`/${slug}`,req.url));

  const state=randomBytes(24).toString('hex');
  const url=new URL('https://accounts.spotify.com/authorize');
  url.searchParams.set('client_id',clientId);
  url.searchParams.set('response_type','code');
  url.searchParams.set('redirect_uri',redirectUri);
  url.searchParams.set('scope','user-library-modify');
  url.searchParams.set('state',state);
  url.searchParams.set('show_dialog','true');

  const response=NextResponse.redirect(url);
  response.cookies.set('spotify_presave_state',state,{
    httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:600
  });
  response.cookies.set('spotify_presave_slug',slug,{
    httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:600
  });
  return response;
}
