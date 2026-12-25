const {json,requireAdmin,supa,SERVICE_KEY}=require('../_supabase');
const crypto=require('node:crypto');

function esc(value){return String(value??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}
function safeMessageUrl(value){try{const u=new URL(String(value||''));return u.protocol==='https:'?u.href:'';}catch{return '';}}
function inlineMessageText(value){
 let out=esc(value);
 out=out.replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g,(_m,alt,url)=>'<img src="'+esc(url)+'" alt="'+esc(alt)+'" width="100%" style="display:block;max-width:100%;height:auto;border:0;border-radius:10px;margin:12px 0">');
 out=out.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,(_m,label,url)=>'<a href="'+esc(url)+'" style="color:#147a5a;text-decoration:underline">'+label+'</a>');
 out=out.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_]+)__/g,'<strong>$1</strong>').replace(/\*([^*]+)\*/g,'<em>$1</em>');
 return out;
}
function formatCampaignMessage(value){
 const source=String(value||'').slice(0,8000);
 if(!/<[a-z][^>]*>/i.test(source)){
  const lines=source.split(/\r?\n/),out=[];let list=false;
  for(const line of lines){const trimmed=line.trim();if(!trimmed){if(list){out.push('</ul>');list=false;}continue;}
   const heading=trimmed.match(/^(#{1,3})\s+(.+)$/);
   if(heading){if(list){out.push('</ul>');list=false;}const level=heading[1].length;out.push('<h'+(level+1)+' style="color:#17211d;margin:20px 0 10px">'+inlineMessageText(heading[2])+'</h'+(level+1)+'>');continue;}
   if(/^[-*]\s+/.test(trimmed)){if(!list){out.push('<ul style="padding-left:22px;margin:8px 0 16px">');list=true;}out.push('<li style="margin:5px 0">'+inlineMessageText(trimmed.replace(/^[-*]\s+/,''))+'</li>');continue;}
   if(list){out.push('</ul>');list=false;}out.push('<p style="margin:0 0 12px;line-height:1.65">'+inlineMessageText(trimmed)+'</p>');
  }
  if(list)out.push('</ul>');return out.join('');
 }
 const clean=source.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|iframe|object|svg|math|form|textarea|select|button)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 const allowed=new Set(['p','br','strong','b','em','i','u','h1','h2','h3','ul','ol','li','a','img','blockquote','hr','div','span']);
 let result='',last=0,match;const tagRe=/<\/?([a-z0-9]+)\b([^>]*)>/gi;
 while((match=tagRe.exec(clean))){result+=inlineMessageText(clean.slice(last,match.index)).replace(/\r?\n/g,'<br>');last=tagRe.lastIndex;const tag=match[1].toLowerCase();if(!allowed.has(tag))continue;
  if(match[0].startsWith('</')){if(!['br','img','hr'].includes(tag))result+='</'+tag+'>';continue;}
  if(tag==='a'){const href=(match[2].match(/\bhref\s*=\s*["']([^"']+)["']/i)||[])[1],url=safeMessageUrl(href);result+='<a'+(url?' href="'+esc(url)+'" target="_blank" rel="noopener noreferrer"':'')+'>';continue;}
  if(tag==='img'){const src=(match[2].match(/\bsrc\s*=\s*["']([^"']+)["']/i)||[])[1],url=safeMessageUrl(src);if(!url)continue;const alt=(match[2].match(/\balt\s*=\s*["']([^"']*)["']/i)||[])[1]||'';const width=(match[2].match(/\bwidth\s*=\s*["']?(\d{1,4})/i)||[])[1];result+='<img src="'+esc(url)+'" alt="'+esc(alt)+'"'+(width?' width="'+Number(width)+'"':'')+' style="display:block;max-width:100%;height:auto;border:0;border-radius:10px;margin:12px 0">';continue;}
  result+='<'+tag+'>';
 }
 result+=inlineMessageText(clean.slice(last)).replace(/\r?\n/g,'<br>');return result;
}
function safeHttps(value){try{const u=new URL(String(value||''),'https://shopmore.best');return u.protocol==='https:'?u.href:'';}catch{return '';}}
function campaignProducts(value){
 if(!Array.isArray(value))return [];
 if(value.length>12)throw new Error('Choose no more than 12 products for one email.');
 return value.map(raw=>{
  const slug=String(raw&&raw.slug||'').trim().toLowerCase();
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw new Error('A selected product has an invalid store URL.');
  const title=String(raw.title||'').trim().slice(0,150);
  const price=Number(raw.price);
  if(!title||!Number.isFinite(price)||price<=0)throw new Error('A selected product has invalid details.');
  const image=safeHttps(raw.image);
  return {title,slug,price,image,url:'https://shopmore.best/product/'+encodeURIComponent(slug)};
 });
}
function tokenFor(email){
 if(!SERVICE_KEY)throw new Error('Unsubscribe signing is not configured. Contact the store administrator.');
 const payload=Buffer.from(JSON.stringify({email:String(email).trim().toLowerCase(),exp:Date.now()+365*24*60*60*1000})).toString('base64url');
 const signature=crypto.createHmac('sha256',SERVICE_KEY).update(payload).digest('base64url');
 return payload+'.'+signature;
}
function unsubscribeUrl(email){return 'https://shopmore.best/api/unsubscribe?token='+encodeURIComponent(tokenFor(email));}
function money(value){return new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(value);}
function campaignHtml({subject,preheader,message,bannerUrl,products,unsubscribe}){
 const banner=safeHttps(bannerUrl);
 const productRows=[];for(let i=0;i<products.length;i+=2){const cells=products.slice(i,i+2).map(p=>'<td width="50%" valign="top" style="padding:8px"><a href="'+esc(p.url)+'" style="color:#111827;text-decoration:none">'+(p.image?'<img src="'+esc(p.image)+'" alt="'+esc(p.title)+'" width="100%" style="display:block;width:100%;height:170px;object-fit:contain;background:#f8fafc;border:0;border-radius:10px">':'')+'<div style="padding:10px 2px;font:700 14px Arial,sans-serif">'+esc(p.title)+'</div><div style="padding:0 2px 10px;font:700 14px Arial,sans-serif;color:#147a5a">'+esc(money(p.price))+'</div><span style="display:inline-block;padding:10px 14px;background:#147a5a;color:#fff;border-radius:7px;font:700 12px Arial,sans-serif">Shop now</span></a></td>').join('');productRows.push('<tr>'+cells+(products.slice(i,i+2).length===1?'<td width="50%"></td>':'')+'</tr>');}
 const productTable=productRows.length?'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">'+productRows.join('')+'</table>':'';
 const intro=formatCampaignMessage(message);
 return '<!doctype html><html><body style="margin:0;padding:0;background:#f4f6f5"><div style="display:none!important;max-height:0;overflow:hidden;opacity:0;color:transparent">'+esc(preheader||subject)+'</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f6f5"><tr><td align="center" style="padding:22px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:620px;background:#fff;border-radius:14px;overflow:hidden"><tr><td align="center" style="padding:22px 24px;background:#10251b;color:#fff;font:800 23px Arial,sans-serif"><a href="https://shopmore.best/" style="color:#fff;text-decoration:none"><img src="https://shopmore.best/assets/shop-more-icon-192.png" width="58" height="58" alt="ShopMore" style="display:block;width:58px;height:58px;margin:0 auto 8px;border:0"><span>ShopMore</span></a><div style="font:12px Arial,sans-serif;color:#d5e7dc;margin-top:5px">Quality products. Simple shopping.</div></td></tr><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#17211d"><h1 style="font-size:23px;line-height:1.25;margin:0 0 16px">'+esc(subject)+'</h1>'+(banner?'<img src="'+esc(banner)+'" alt="'+esc(subject)+'" width="572" style="display:block;width:100%;height:auto;max-width:572px;border-radius:10px;margin:0 0 20px">':'')+intro+productTable+'<p style="margin:22px 0 0"><a href="https://shopmore.best/shop" style="display:inline-block;padding:12px 18px;background:#147a5a;color:#fff;text-decoration:none;border-radius:8px;font:700 14px Arial,sans-serif">Visit ShopMore</a></p></td></tr><tr><td style="padding:18px 24px;background:#f8fafc;color:#667085;font:12px/1.6 Arial,sans-serif">Need assistance? <a href="https://wa.me/2349121392118" style="color:#147a5a">WhatsApp Support</a> · <a href="mailto:support@shopmore.best" style="color:#147a5a">support@shopmore.best</a><br>You are receiving this because you opted in to ShopMore marketing emails.<br><a href="'+esc(unsubscribe)+'" style="color:#147a5a;text-decoration:underline">Unsubscribe from marketing emails</a><br>ShopMore · <a href="https://shopmore.best" style="color:#667085">shopmore.best</a></td></tr></table></td></tr></table></body></html>';
}
function campaignText({subject,preheader,message,products,unsubscribe}){
 const lines=[subject,preheader||'',String(message||'')];
 if(products.length){lines.push('Featured products:');for(const p of products)lines.push(p.title+' — '+money(p.price)+' — '+p.url);}
 lines.push('Visit ShopMore: https://shopmore.best/shop','Unsubscribe: '+unsubscribe);
 return lines.filter(Boolean).join('\n\n');
}
async function sendBatch(emails,campaign,from,key){
 let sent=0;const providerIds=[];
 for(let i=0;i<emails.length;i+=100){
  const batch=emails.slice(i,i+100).map(to=>{
   const unsubscribe=unsubscribeUrl(to);
   return {from,to,subject:campaign.subject,html:campaignHtml({...campaign,unsubscribe}),text:campaignText({...campaign,unsubscribe}),headers:{'List-Unsubscribe':'<'+unsubscribe+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}};
  });
  const r=await fetch('https://api.resend.com/emails/batch',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'shopmore-'+Date.now()+'-'+i},body:JSON.stringify(batch)});
  if(!r.ok)throw new Error('Email provider error: '+(await r.text()).slice(0,300));
  const payload=await r.json().catch(()=>null);const accepted=Array.isArray(payload&&payload.data)?payload.data:[];if(!accepted.length)throw new Error('Email provider accepted no messages in its response. Check the provider dashboard before retrying.');
  sent+=accepted.length;providerIds.push(...accepted.map(item=>item.id).filter(Boolean));
 }
 return {accepted:sent,providerIds};
}
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 if(req.method==='GET'){const from=String(process.env.EMAIL_FROM||''),senderDomain=(from.match(/@([a-z0-9.-]+)/i)||[])[1]||'';return json(res,200,{configured:Boolean(process.env.RESEND_API_KEY&&process.env.EMAIL_FROM&&SERVICE_KEY),providerConfigured:Boolean(process.env.RESEND_API_KEY),senderConfigured:Boolean(process.env.EMAIL_FROM),senderDomain,unsubscribeConfigured:Boolean(SERVICE_KEY),message:process.env.RESEND_API_KEY&&process.env.EMAIL_FROM&&SERVICE_KEY?'Email campaigns and unsubscribe handling are configured.':'Set RESEND_API_KEY, EMAIL_FROM and SUPABASE_SERVICE_ROLE_KEY to enable email campaigns.'});}
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const key=process.env.RESEND_API_KEY;if(!key)return json(res,503,{error:'Email broadcasts require RESEND_API_KEY'});
  if(!process.env.EMAIL_FROM)return json(res,503,{error:'EMAIL_FROM is not configured'});
  if(!SERVICE_KEY)return json(res,503,{error:'Unsubscribe signing is not configured'});
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
  if(b.mode==='configure-tracking'){
   const domainsResponse=await fetch('https://api.resend.com/domains?limit=100',{headers:{Authorization:'Bearer '+key}});
   if(!domainsResponse.ok)throw new Error('Could not read Resend domain settings: '+(await domainsResponse.text()).slice(0,240));
   const domainsPayload=await domainsResponse.json();
   const domain=(Array.isArray(domainsPayload.data)?domainsPayload.data:[]).find(item=>String(item.name||'').toLowerCase()==='shopmore.best');
   if(!domain||!domain.id)throw new Error('The shopmore.best sending domain was not found in this Resend account.');
   const updateResponse=await fetch('https://api.resend.com/domains/'+encodeURIComponent(domain.id),{method:'PATCH',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({tracking_subdomain:'rsend'})});
   if(!updateResponse.ok)throw new Error('Resend could not activate the ShopMore tracking hostname: '+(await updateResponse.text()).slice(0,240));
   const updated=await updateResponse.json().catch(()=>({}));
   const data=updated.data||updated;
   return json(res,200,{configured:true,trackingDomain:'rsend.shopmore.best',trackingSubdomain:data.tracking_subdomain||data.trackingSubdomain||'rsend',clickTracking:data.click_tracking??data.clickTracking??domain.click_tracking??domain.clickTracking??null,openTracking:data.open_tracking??data.openTracking??domain.open_tracking??domain.openTracking??null,message:'Resend tracking links are configured to use rsend.shopmore.best.'});
  }
  const subject=String(b.subject||'').trim().slice(0,180),message=String(b.message||'').trim().slice(0,8000);
  if(!subject||!message)throw new Error('Subject and message are required');
  const products=campaignProducts(b.products);
  const campaign={subject,preheader:String(b.preheader||'').trim().slice(0,180),message,bannerUrl:safeHttps(b.bannerUrl),products};
  if(b.bannerUrl&&!campaign.bannerUrl)throw new Error('Banner image must use a public HTTPS URL.');
  if(b.mode==='test'){
   const recipient=String(admin.user.email||'').trim().toLowerCase();
   if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient))throw new Error('Your admin account does not have a valid email address for the test.');
   const result=await sendBatch([recipient],campaign,process.env.EMAIL_FROM,key);
   return json(res,200,{sent:result.accepted,accepted:result.accepted,deliveryStatus:'accepted_by_provider',providerIds:result.providerIds,test:true,recipient});
  }
  const audience=String(b.audience||'subscribers');
  if(audience!=='subscribers')return json(res,400,{error:'Marketing broadcasts can only be sent to customers with recorded marketing opt-in'});
  if(b.confirmSend!==true)return json(res,400,{error:'Confirm the campaign before sending it to opted-in customers.'});
  const emails=[];
  async function readAudience(path,label){
   for(let offset=0;offset<100000;offset+=1000){
    const r=await supa(path+'&limit=1000&offset='+offset,{},true);
    if(!r.ok)throw new Error('Could not load '+label);
    const page=await r.json();
    emails.push(...page.map(x=>String(x.email||'').trim().toLowerCase()).filter(email=>/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email)));
    if(page.length<1000)break;
   }
  }
  await readAudience('/rest/v1/profiles?select=email&email=not.is.null&marketing_opt_in=eq.true&order=id.asc','opted-in customer recipients');
  await readAudience('/rest/v1/newsletter_subscribers?select=email&email=not.is.null&order=email.asc','newsletter subscribers');
  const uniqueEmails=[...new Set(emails)];
  if(!uniqueEmails.length)return json(res,200,{sent:0,message:'No customers have recorded marketing opt-in.'});
  const result=await sendBatch(uniqueEmails,campaign,process.env.EMAIL_FROM,key);
  await supa('/rest/v1/broadcasts',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({subject,message,audience,sent_count:result.accepted,created_by:admin.user.id})},true).catch(()=>{});
  return json(res,200,{sent:result.accepted,accepted:result.accepted,deliveryStatus:'accepted_by_provider',providerIds:result.providerIds,message:'The email provider accepted the messages. Recipient delivery is not confirmed by this response.'});
 }catch(e){return json(res,400,{error:e.message||'Broadcast failed'});}
};
