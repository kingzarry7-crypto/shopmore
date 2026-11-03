const {json,requireAdmin,supa}=require('../_supabase');
function normalizePhone(v){let s=String(v||'').replace(/[\s\-()]/g,'');if(/^0\d{10}$/.test(s))return '+234'+s.slice(1);if(/^234\d{10}$/.test(s))return '+'+s;return s}
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),title=String(b.title||'').trim(),body=String(b.body||'').trim(),target=String(b.target||'all').trim();if(!title||!body)throw new Error('Title and message are required');let ids=[];
 if(target==='all'){for(let offset=0;offset<100000;offset+=1000){const r=await supa(`/rest/v1/profiles?select=id&order=id.asc&limit=1000&offset=${offset}`,{},true);if(!r.ok)throw new Error('Could not load users');const page=await r.json();ids.push(...page.map(x=>x.id));if(page.length<1000)break}}else{const emailTarget=target.toLowerCase(),phoneTarget=normalizePhone(target),r=await supa(`/rest/v1/profiles?or=(email.ilike.${encodeURIComponent(emailTarget)},phone.eq.${encodeURIComponent(phoneTarget)})&select=id&limit=2`,{},true);if(!r.ok)throw new Error('Could not find user');ids=(await r.json()).map(x=>x.id);if(!ids.length)throw new Error('No user matched that email or phone')}
 const rows=ids.map(user_id=>({user_id,title,body,created_by:admin.user.id}));if(!rows.length)return json(res,200,{sent:0});const r=await supa('/rest/v1/messages',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(rows)},true);if(!r.ok)throw new Error(await r.text());return json(res,200,{sent:rows.length});
 }catch(e){return json(res,400,{error:e.message||'Message failed'});}
};
