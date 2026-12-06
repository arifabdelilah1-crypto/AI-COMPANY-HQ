const hqUrl = 'https://kuhxuovjlukxdzjnsyzt.supabase.co';
const hqKey = 'sb_publishable_ONExiZZVqMmaEPkJfXGEPw_J1ohmmpV';
const ytUrl = Deno.env.get('SUPABASE_URL');
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const headers = { 'Access-Control-Allow-Origin':'https://arifabdelilah1-crypto.github.io',
  'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS',
  'Cache-Control':'no-store' };
const reply = (body,status=200) => Response.json(body,{status,headers});
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function rpc(url,key,authorization,name,body) {
  return fetch(url + '/rest/v1/rpc/' + name,{method:'POST',headers:{apikey:key,Authorization:authorization,
    'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
}

Deno.serve(async (request) => {
  if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
  if (request.method!=='POST') return reply({message:'Use POST.'},405);
  const authorization=request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return reply({message:'Sign in to HQ first.'},401);
  try {
    const gate=await rpc(hqUrl,hqKey,authorization,'hq_youtube_access',{});
    if (!gate.ok) return reply({message:'HQ CEO access is required.'},403);
    const auth=await gate.json();
    const input=await request.json().catch(()=>({}));
    let result;
    if (input.action==='channels') result=await rpc(ytUrl,service,'Bearer '+service,'hq_youtube_channels',{});
    else if (input.action==='ideas' && uuid.test(input.channel)) {
      result=await rpc(ytUrl,service,'Bearer '+service,'hq_youtube_idea_board',{channel:input.channel});
    } else if (input.action==='approve_idea' && input.confirmed===true && uuid.test(input.channel) && uuid.test(input.idea) &&
        uuid.test(input.request_id) && typeof input.automatic==='boolean') {
      if (!auth.may_queue) return reply({message:'HQ execution is paused.'},409);
      result=await rpc(ytUrl,service,'Bearer '+service,'hq_approve_video_idea',
        {channel:input.channel,actor:auth.actor,request_id:input.request_id,automatic:input.automatic,chosen_idea:input.idea});
    } else return reply({message:'Choose a saved channel idea and confirm approval.'},400);
    const data=await result.json();
    if (!result.ok) return reply({message:data.code==='22023'?data.message:'YouTube Control could not complete the request.'},409);
    return reply(data);
  } catch {
    return reply({message:'YouTube Control is unavailable. Check the queue before retrying.'},502);
  }
});
