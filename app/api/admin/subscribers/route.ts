import {NextRequest,NextResponse} from 'next/server';
import {createClient} from '@supabase/supabase-js';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
  const auth=req.headers.get('authorization')||'';const token=auth.startsWith('Bearer ')?auth.slice(7):'';
  if(!token)return NextResponse.json({error:'Unauthorized'},{status:401});
  const userClient=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const {data:{user},error:userError}=await userClient.auth.getUser(token);
  if(userError||!user)return NextResponse.json({error:'Unauthorized'},{status:401});
  const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const {data:allowed}=await admin.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle();
  if(!allowed)return NextResponse.json({error:'Forbidden'},{status:403});
  const releaseId=req.nextUrl.searchParams.get('releaseId');if(!releaseId)return NextResponse.json({error:'Missing releaseId'},{status:400});
  const {data,error}=await admin.from('release_subscribers').select('id,email,preferred_platform,consented_at,reminder_7d_sent_at,reminder_24h_sent_at,released_sent_at,unsubscribed_at,last_error').eq('release_id',releaseId).order('consented_at',{ascending:false});
  if(error)return NextResponse.json({error:error.message},{status:500});
  return NextResponse.json({subscribers:data||[]});
}
