const { json, requireUser, supa } = require('./_supabase');
function adminEmails(){return String(process.env.ADMIN_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);}
module.exports=async function handler(req,res){
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
  const session=await requireUser(req,res);if(!session)return;
  try{
    const email=String(session.user.email||'').toLowerCase(),configuredAdmin=adminEmails().includes(email);
    if(configuredAdmin&&session.profile?.role!=='admin'){
      const r=await supa('/rest/v1/profiles?id=eq.'+encodeURIComponent(session.user.id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({role:'admin'})},true);
      if(r.ok)session.profile={...(session.profile||{}),role:'admin'};
    }
    const mr=await supa('/rest/v1/messages?user_id=eq.'+encodeURIComponent(session.user.id)+'&select=id,title,body,read_at,created_at&order=created_at.desc&limit=30',{},true);
    const messages=mr.ok?await mr.json():[];
    const isAdmin=session.profile?.role==='admin'||configuredAdmin;
    return json(res,200,{user:session.user,profile:session.profile,isAdmin,messages});
  }catch(e){return json(res,500,{error:e.message||'Account lookup failed'});}
};
