module.exports=async function handler(req,res){
  if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
  // Browser-safe Supabase configuration. Never expose secret/service-role keys.
  const candidate=String(
    process.env.SUPABASE_PUBLISHABLE_KEY||
    process.env.SUPABASE_ANON_KEY||
    'sb_publishable_N2g7zcq-2TMHXS0BAmEQzw_3hddZwFt'
  ).trim();
  const isPublishable=/^sb_publishable_/.test(candidate);
  const isLegacyAnon=/^eyJ/.test(candidate);
  res.status(200).json({
    supabaseUrl:process.env.SUPABASE_URL||'https://rsywqilmggkbnjektivp.supabase.co',
    supabaseAnonKey:(isPublishable||isLegacyAnon)?candidate:'',
    siteUrl:(process.env.SITE_URL||('https://'+(req.headers.host||''))).replace(/\/$/,'')
  });
};
