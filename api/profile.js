const {json,requireUser,supa,SUPABASE_URL}=require('./_supabase');
module.exports=async function handler(req,res){
  const session=await requireUser(req,res);if(!session)return;
  if(req.method!=='PATCH')return json(res,405,{error:'Method not allowed'});
  try{
    const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),updates={};
    if(body.full_name!==undefined)updates.full_name=String(body.full_name||'').trim().slice(0,120);
    if(body.marketing_opt_in!==undefined)updates.marketing_opt_in=Boolean(body.marketing_opt_in);
    if(body.cover_url!==undefined){
      const coverUrl=body.cover_url===null?'':String(body.cover_url||'').trim();
      if(!coverUrl){updates.cover_url='';}else{
      const prefix=SUPABASE_URL+'/storage/v1/object/public/profile-avatars/'+session.user.id+'/';
      if(!coverUrl.startsWith(prefix)||!/^https:\/\/[^/]+\/storage\/v1\/object\/public\/profile-avatars\/[0-9a-f-]{36}\/cover\.(?:jpg|png|webp)(?:\?v=\d+)?$/i.test(coverUrl))return json(res,400,{error:'Invalid profile cover URL'});
      updates.cover_url=coverUrl;
      }
    }
    if(body.avatar_url!==undefined){
      const avatarUrl=body.avatar_url===null?'':String(body.avatar_url||'').trim();
      if(!avatarUrl){updates.avatar_url='';}else{
      const prefix=SUPABASE_URL+'/storage/v1/object/public/profile-avatars/'+session.user.id+'/';
      if(!avatarUrl.startsWith(prefix)||!/^https:\/\/[^/]+\/storage\/v1\/object\/public\/profile-avatars\/[0-9a-f-]{36}\/avatar\.(?:jpg|png|webp)(?:\?v=\d+)?$/i.test(avatarUrl))return json(res,400,{error:'Invalid profile photo URL'});
      updates.avatar_url=avatarUrl;
      }
    }
    if(!Object.keys(updates).length)return json(res,400,{error:'No editable fields supplied'});
    const r=await supa(`/rest/v1/profiles?id=eq.${encodeURIComponent(session.user.id)}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(updates)},true);
    if(!r.ok)throw new Error(await r.text());
    return json(res,200,{profile:(await r.json())[0]||null});
  }catch(e){return json(res,400,{error:e.message||'Profile update failed'});}
};
