const {json}=require('./_supabase');
module.exports=async function handler(req,res){
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
  const browserKey=String(process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||'').trim();
  return json(res,200,{
    ok:true,
    service:'shop-more',
    supabaseConfigured:!!process.env.SUPABASE_URL&&!!browserKey&&!!process.env.SUPABASE_SERVICE_ROLE_KEY,
    opayConfigured:!!process.env.OPAY_MERCHANT_ID&&!!process.env.OPAY_PRIVATE_KEY,
    resendConfigured:!!process.env.RESEND_API_KEY
  });
};
