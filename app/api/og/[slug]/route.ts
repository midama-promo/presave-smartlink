import {createAdminClient} from '@/lib/supabase-admin';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const MAX_IMAGE_BYTES=10*1024*1024;
const ALLOWED_IMAGE_TYPES=new Set(['image/jpeg','image/png','image/webp','image/avif']);

export async function GET(_request:Request,{params}:{params:Promise<{slug:string}>}){
  try{
    const {slug}=await params;
    const db=createAdminClient();
    const {data,error}=await db.from('releases')
      .select('artwork_url')
      .eq('slug',slug)
      .maybeSingle();

    if(error){
      console.error('[og-image] Could not load release artwork:',error.message);
      return new Response('Preview image unavailable',{status:404});
    }
    if(!data?.artwork_url)return new Response('No cover artwork',{status:404});

    let source:URL;
    try{source=new URL(data.artwork_url)}catch{return new Response('Invalid artwork URL',{status:404})}
    if(source.protocol!=='https:')return new Response('Unsupported artwork URL',{status:404});

    const upstream=await fetch(source.toString(),{
      redirect:'follow',
      cache:'no-store',
      signal:AbortSignal.timeout(10000)
    });
    if(!upstream.ok)return new Response('Artwork could not be fetched',{status:404});
    try{if(new URL(upstream.url).protocol!=='https:')return new Response('Unsupported artwork redirect',{status:415})}catch{return new Response('Invalid artwork response',{status:502})}

    const contentType=(upstream.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
    if(!ALLOWED_IMAGE_TYPES.has(contentType)){
      return new Response('Unsupported artwork format',{status:415});
    }
    const declaredLength=Number(upstream.headers.get('content-length')||0);
    if(declaredLength>MAX_IMAGE_BYTES)return new Response('Artwork is too large',{status:413});

    const bytes=await upstream.arrayBuffer();
    if(bytes.byteLength===0||bytes.byteLength>MAX_IMAGE_BYTES){
      return new Response('Artwork is empty or too large',{status:413});
    }

    return new Response(bytes,{
      status:200,
      headers:{
        'Content-Type':contentType,
        'Content-Length':String(bytes.byteLength),
        'Cache-Control':'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
        'X-Content-Type-Options':'nosniff',
        'Content-Disposition':'inline',
        'Access-Control-Allow-Origin':'*'
      }
    });
  }catch(error){
    console.error('[og-image] Preview image request failed:',error instanceof Error?error.message:'Unknown error');
    return new Response('Preview image unavailable',{status:502});
  }
}
