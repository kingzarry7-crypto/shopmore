const {json,requireAdmin,supa}=require('../_supabase');
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{const rs=await Promise.all([supa('/rest/v1/orders?select=*,order_items(*)&order=created_at.desc&limit=200',{},true),supa('/rest/v1/products?select=*&order=created_at.desc&limit=500',{},true),supa('/rest/v1/profiles?select=id,email,phone,full_name,role,marketing_opt_in,created_at&order=created_at.desc&limit=1000',{},true),supa('/rest/v1/messages?select=*&order=created_at.desc&limit=200',{},true)]);if(rs.some(r=>!r.ok))throw new Error('Admin data unavailable');return json(res,200,{orders:await rs[0].json(),products:await rs[1].json(),users:await rs[2].json(),messages:await rs[3].json()});}catch(e){return json(res,500,{error:e.message});}
};
