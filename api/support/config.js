const {json,supa}=require('../_supabase');
module.exports=async function(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const [settingsR,faqsR]=await Promise.all([
   supa('/rest/v1/support_settings?id=eq.1&select=assistant_name,welcome_message,whatsapp_number,support_email,business_hours,delivery_policy,returns_policy,payment_methods,admin_online,admin_last_seen_at&limit=1',{},true),
   supa('/rest/v1/support_faqs?active=eq.true&select=id,question,answer,category&order=sort_order.asc&limit=40',{},true)
  ]);
  const settings=settingsR.ok?(await settingsR.json())[0]||{}:{};
  const faqs=faqsR.ok?await faqsR.json():[];
  return json(res,200,{settings,faqs});
 }catch(e){return json(res,503,{error:'Support information is temporarily unavailable'});}
};
