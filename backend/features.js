// Purchases + approvals, stock, chat, file sharing, GSTIN lookup, GST report, form suggestions.
const STATES={'01':'Jammu & Kashmir','02':'Himachal Pradesh','03':'Punjab','04':'Chandigarh','05':'Uttarakhand','06':'Haryana','07':'Delhi','08':'Rajasthan','09':'Uttar Pradesh','10':'Bihar','11':'Sikkim','12':'Arunachal Pradesh','13':'Nagaland','14':'Manipur','15':'Mizoram','16':'Tripura','17':'Meghalaya','18':'Assam','19':'West Bengal','20':'Jharkhand','21':'Odisha','22':'Chhattisgarh','23':'Madhya Pradesh','24':'Gujarat','26':'Dadra & Nagar Haveli and Daman & Diu','27':'Maharashtra','29':'Karnataka','30':'Goa','31':'Lakshadweep','32':'Kerala','33':'Tamil Nadu','34':'Puducherry','35':'Andaman & Nicobar','36':'Telangana','37':'Andhra Pradesh','38':'Ladakh'};
const MAX_FILE=3*1024*1024;
const INLINE=/^(image\/(png|jpe?g|webp|gif)|application\/pdf)$/;

const iris=require('./iris');
module.exports=function features(app,{db,auth,wrap,fail,today,GST,DATE,remember}){
 // Flat API aliases avoid Vercel nested-function NOT_FOUND for chat message URLs.
 app.use((req,res,next)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/api/chat-direct')u.pathname='/api/chat/direct';
  else if(u.pathname==='/api/chat-messages'){
   const id=u.searchParams.get('room');
   if(/^\d+$/.test(id||'')){u.pathname='/api/chat/'+id+'/messages';u.searchParams.delete('room')}
  }else if(u.pathname.startsWith('/api/chat-message/')&&/^\d+$/.test(u.pathname.slice('/api/chat-message/'.length)))u.pathname=u.pathname.replace('/api/chat-message/','/api/chat/messages/');
  req.url=u.pathname+u.search;next();
 });
 const q=async(sql,p)=>(await db.pool.query(sql,p)).rows,one=async(sql,p)=>(await q(sql,p))[0];
 const r2=x=>Math.round(x*100)/100,r3=x=>Math.round(x*1000)/1000,text=(v,n)=>String(v||'').trim().slice(0,n)||null;
 const BUY=['admin','accounts','production'],ALL=['admin','accounts','hr','supervisor','production'];

 // ---- files (stored in the database, 3 MB each)
 const saveFile=async(f,uid)=>{
  const m=/^data:([\w.+/-]*);base64,([A-Za-z0-9+/=]+)$/.exec(f?.data||'');if(!m)fail('The file could not be read');
  const size=Buffer.byteLength(m[2],'base64');if(size>MAX_FILE)fail('File is too large. Maximum size is 3 MB');
  return(await one('INSERT INTO files(owner_id,name,mime,size,data) VALUES($1,$2,$3,$4,$5) RETURNING id',[uid,text(f.name,200)||'file',m[1]||'application/octet-stream',size,m[2]])).id};
 app.get('/api/files/:id',auth(...ALL),wrap(async(req,res)=>{const u=req.user,id=+req.params.id||0;
  const allowed=await one(`SELECT f.* FROM files f WHERE f.id=$1 AND (f.owner_id=$2
   OR EXISTS(SELECT 1 FROM chat_messages m JOIN chat_rooms r ON r.id=m.room_id WHERE m.file_id=f.id AND m.deleted=0 AND (r.kind='group' OR $2::text=ANY(string_to_array(r.room_key,':'))))
   OR ($3 AND EXISTS(SELECT 1 FROM purchases p WHERE p.proof_file_id=f.id)))`,[id,u.id,BUY.includes(u.role)]);
  if(!allowed)return res.status(404).json({error:'File not found'});
  res.json({name:allowed.name,mime:INLINE.test(allowed.mime)?allowed.mime:'application/octet-stream',data:allowed.data})}));

 // ---- GSTIN lookup: state + PAN from the number, details from your party list, then the optional online provider
 const online=async gstin=>{const url=process.env.GST_API_URL;if(!url)return null;
  try{const h={};if(process.env.GST_API_HEADER){const i=process.env.GST_API_HEADER.indexOf(':');h[process.env.GST_API_HEADER.slice(0,i).trim()]=process.env.GST_API_HEADER.slice(i+1).trim()}
   const r=await fetch(url.replace('{gstin}',gstin),{headers:h,signal:AbortSignal.timeout(7000)});if(!r.ok)return null;
   const j=await r.json(),d=j.data||j.result||j,a=d.pradr?.addr,
    address=d.address||d.pradr?.adr||(a&&[a.bno,a.flno,a.bnm,a.st,a.loc,a.dst,a.stcd,a.pncd].filter(Boolean).join(', '));
   const name=d.trade_name||d.tradeNam||d.legal_name||d.lgnm;return name?{name,legal_name:d.legal_name||d.lgnm,address:address||'',status:d.status||d.sts||''}:null}
  catch(e){console.error('GST lookup failed:',e.message);return null}};
 // IRIS IRP first (when configured), then your own saved parties. Reply always carries state + PAN; `lookup` says what happened.
 app.get('/api/gst/:gstin',auth(...BUY),wrap(async(req,res)=>{const g=String(req.params.gstin).toUpperCase();if(!GST.test(g))fail('GSTIN must be 15 characters, like 27ABBFV0316Q1ZW');
  const saved=await one(`SELECT name,contact,phone,email,address FROM parties WHERE UPPER(gstin)=$1 ORDER BY id DESC LIMIT 1`,[g])
   ||await one(`SELECT supplier name,phone,email,address FROM purchases WHERE gstin=$1 ORDER BY id DESC LIMIT 1`,[g]);
  let details=null,lookup={ok:false,code:'CONFIG_MISSING',message:''};
  if(iris.configured()){
   try{const d=await iris.lookupGstin(g);details={...d,phone:saved?.phone||'',email:saved?.email||'',contact:saved?.contact||''};lookup={ok:true,code:'OK',message:'Details fetched from IRIS.'}}
   catch(e){lookup={ok:false,code:e.code||'UNAVAILABLE',message:e.message||'IRIS lookup failed.'};if(!(e instanceof iris.IrisError))console.error('GST lookup error:',e.message)}
  }else{const m=iris.missing();lookup.message='GST auto-fetch is not set up yet (missing: '+m.join(', ')+').'}
  if(!details&&saved)details={...saved,source:'your records'};
  if(!details){const x=await online(g);if(x)details={...x,source:'GST portal provider'}}
  res.json({gstin:g,state_code:g.slice(0,2),state:STATES[g.slice(0,2)]||'',pan:g.slice(2,12),online_enabled:iris.configured()||!!process.env.GST_API_URL,lookup,details})}));

 // ---- purchase requests and bills, with approval
 const cleanPurchase=b=>{
  const kind=b.kind==='request'?'request':'bill',supplier=text(b.supplier,150);if(!supplier||supplier.length<2)fail('Enter the supplier name');
  const gstin=String(b.gstin||'').toUpperCase().trim();if(gstin&&!GST.test(gstin))fail('Supplier GSTIN is not valid');
  if(!DATE.test(b.bill_date||'')||b.bill_date>today())fail('Enter a valid date (not in the future)');
  if(b.due_date&&(!DATE.test(b.due_date)||b.due_date<b.bill_date))fail('Due date cannot be before the bill date');
  if(kind==='bill'&&!text(b.bill_no,60))fail('Enter the supplier’s bill number');
  const items=(Array.isArray(b.items)?b.items:[]).filter(i=>String(i.name||'').trim()).map(i=>({name:text(i.name,120),category:text(i.category,40)||'Other',hsn:String(i.hsn||'').replace(/\D/g,'').slice(0,8),qty:+i.qty,unit:(text(i.unit,12)||'NOS').toUpperCase(),rate:+i.rate,gst:+i.gst||0}));
  if(!items.length)fail('Add at least one item');
  if(items.some(i=>!(i.qty>0)||!(i.rate>=0)||!(i.gst>=0&&i.gst<=40)))fail('Check quantity, rate and GST % on every item');
  const intra=gstin?(gstin.startsWith('27')?1:0):(b.intra===false||b.intra===0?0:1);
  const taxable=r2(items.reduce((a,i)=>a+r2(i.qty*i.rate),0)),tax=r2(items.reduce((a,i)=>a+r2(i.qty*i.rate)*i.gst/100,0));
  const cgst=intra?r2(tax/2):0,sgst=cgst,igst=intra?0:tax;
  return{kind,supplier,address:text(b.address,300),gstin:gstin||null,pan:text(b.pan,12),phone:text(b.phone,20),email:text(b.email,150),bill_no:text(b.bill_no,60),bill_date:b.bill_date,due_date:b.due_date||null,
   place_of_supply:text(b.place_of_supply,60),items:JSON.stringify(items),intra,taxable,cgst,sgst,igst,total:r2(taxable+cgst+sgst+igst),bank:JSON.stringify(b.bank||{}),note:text(b.note,500),request_id:+b.request_id||null}};
 const PAID="COALESCE((SELECT SUM(amount) FROM purchase_payments x WHERE x.purchase_id=p.id),0)";
 const SEL=`SELECT p.*,${PAID} paid,u.name created_name,d.name decided_name FROM purchases p LEFT JOIN users u ON u.id=p.created_by LEFT JOIN users d ON d.id=p.decided_by`;
 app.get('/api/purchases',auth(...BUY),wrap(async(req,res)=>res.json(await q(`${SEL} ORDER BY p.bill_date DESC,p.id DESC`))));
 app.get('/api/purchases/:id',auth(...BUY),wrap(async(req,res)=>{const p=await one(`${SEL} WHERE p.id=$1`,[+req.params.id||0]);if(!p)fail('Purchase not found');
  p.payments=await q('SELECT * FROM purchase_payments WHERE purchase_id=$1 ORDER BY paid_on',[p.id]);res.json(p)}));
 const write=async(req,res,existing)=>{const o=cleanPurchase(req.body),admin=req.user.role==='admin';
  if(o.bill_no&&o.kind==='bill'&&await one(`SELECT id FROM purchases WHERE kind='bill' AND status<>'rejected' AND LOWER(supplier)=LOWER($1) AND LOWER(bill_no)=LOWER($2) AND id<>$3`,[o.supplier,o.bill_no,existing?.id||0]))fail('This bill number is already entered for this supplier');
  if(req.body.proof?.data)o.proof_file_id=await saveFile(req.body.proof,req.user.id);
  Object.assign(o,{status:admin?'approved':'pending',decided_by:admin?req.user.id:null,decided_at:admin?new Date().toISOString():null,decision_note:null});
  if(!existing)o.created_by=req.user.id;
  const k=Object.keys(o),v=Object.values(o);
  if(existing)await q(`UPDATE purchases SET ${k.map((x,i)=>`${x}=$${i+1}`).join(',')} WHERE id=$${k.length+1}`,[...v,existing.id]);
  else existing={id:(await one(`INSERT INTO purchases(${k.join(',')}) VALUES(${k.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,v)).id};
  await remember({name:o.supplier,gstin:o.gstin,address:o.address,phone:o.phone,email:o.email},'supplier');
  const what=o.kind==='request'?`Purchase request to ${o.supplier}`:`Purchase bill ${o.bill_no} from ${o.supplier}`;
  res.json({ok:1,id:existing.id,msg:admin?`${what} saved and approved.`:`${what} sent to the admin for approval.`})};
 app.post('/api/purchases',auth(...BUY),wrap((req,res)=>write(req,res)));
 app.put('/api/purchases/:id',auth(...BUY),wrap(async(req,res)=>{const p=await one('SELECT * FROM purchases WHERE id=$1',[+req.params.id||0]);if(!p)fail('Purchase not found');
  if(req.user.role!=='admin'&&(p.status==='approved'||+p.created_by!==req.user.id))fail('Only the admin can change this entry',403);return write(req,res,p)}));
 app.post('/api/purchases/:id/decision',auth('admin'),wrap(async(req,res)=>{const{decision}=req.body,note=text(req.body.note,300);
  if(!['approved','rejected'].includes(decision))fail('Choose approve or reject');if(decision==='rejected'&&!note)fail('Write the reason for rejecting');
  const p=await one(`UPDATE purchases SET status=$1,decision_note=$2,decided_by=$3,decided_at=NOW() WHERE id=$4 AND status='pending' RETURNING supplier,bill_no,kind`,[decision,note,req.user.id,+req.params.id||0]);
  if(!p)fail('This entry is no longer waiting for approval');res.json({ok:1,msg:`${p.kind==='request'?'Purchase request':'Bill '+p.bill_no} from ${p.supplier} ${decision}.`})}));
 app.delete('/api/purchases/:id',auth('admin'),wrap(async(req,res)=>{const x=await one('SELECT supplier,bill_no,kind FROM purchases WHERE id=$1',[+req.params.id||0]);if(!x)fail('Purchase not found');await q('DELETE FROM purchases WHERE id=$1',[+req.params.id]);res.json({ok:1,msg:`${x.kind==='request'?'Purchase request':'Bill '+x.bill_no} from ${x.supplier} deleted.`})}));
 app.post('/api/purchases/:id/payments',auth('admin','accounts'),wrap(async(req,res)=>{const b=req.body;
  const p=await one(`SELECT p.*,${PAID} paid FROM purchases p WHERE id=$1`,[+req.params.id||0]);
  if(!p||p.kind!=='bill'||p.status!=='approved')fail('Only approved bills can be paid');
  if(!(+b.amount>0)||+b.amount>p.total-p.paid+0.005)fail(`Enter an amount up to the balance ₹${r2(p.total-p.paid)}`);
  if(!DATE.test(b.paid_on||'')||b.paid_on>today())fail('Enter a valid payment date');if(!['Bank transfer','UPI','Cheque','Cash'].includes(b.mode))fail('Choose a payment mode');
  await q('INSERT INTO purchase_payments(purchase_id,amount,mode,paid_on,reference,created_by) VALUES($1,$2,$3,$4,$5,$6)',[p.id,+b.amount,b.mode,b.paid_on,text(b.reference,100),req.user.id]);
  res.json({ok:1,msg:`Payment of ₹${r2(+b.amount).toLocaleString('en-IN')} to ${p.supplier} recorded.`})}));

 // ---- stock: approved bills minus issues, kept separately for every unit
 const stock=async()=>{const rows=await q(`WITH bought AS (
    SELECT i->>'name' name,i->>'category' category,i->>'unit' unit,SUM((i->>'qty')::numeric) qty,SUM((i->>'qty')::numeric*(i->>'rate')::numeric) amount
    FROM purchases p,jsonb_array_elements(p.items) i WHERE p.kind='bill' AND p.status='approved' GROUP BY 1,2,3),
   used AS (SELECT material_name name,material_type category,unit,SUM(quantity_kg) qty FROM raw_material_usage GROUP BY 1,2,3)
   SELECT b.*,COALESCE(u.qty,0) used FROM bought b LEFT JOIN used u USING(name,category,unit) ORDER BY category,name`);
  return rows.map(x=>{const remaining=r3(x.qty-x.used);return{name:x.name,category:x.category,unit:x.unit,purchased:x.qty,used:x.used,remaining,value:r2(x.qty?remaining*x.amount/x.qty:0)}})};
 app.get('/api/stock',auth(...BUY),wrap(async(req,res)=>res.json({stock:await stock(),usage:await q('SELECT * FROM raw_material_usage ORDER BY usage_date DESC,id DESC LIMIT 200')})));
 app.post('/api/stock/usage',auth('admin','production'),wrap(async(req,res)=>{const b=req.body;if(!DATE.test(b.usage_date||'')||b.usage_date>today())fail('Enter a valid date (not in the future)');
  const it=(await stock()).find(x=>x.name===b.name&&x.category===b.category&&x.unit===b.unit);if(!it)fail('Choose the material used');
  if(!(+b.qty>0))fail('Enter a quantity more than 0');if(+b.qty>it.remaining+0.0005)fail(`Only ${it.remaining} ${it.unit} is available`);
  await q('INSERT INTO raw_material_usage(usage_date,material_name,material_type,unit,quantity_kg,used_for,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)',[b.usage_date,it.name,it.category,it.unit,+b.qty,text(b.used_for,150),req.user.id]);
  res.json({ok:1,msg:`${+b.qty} ${it.unit} of ${it.name} issued to production.`})}));
 app.delete('/api/stock/usage/:id',auth('admin'),wrap(async(req,res)=>{const x=await one('SELECT material_name,quantity_kg,unit FROM raw_material_usage WHERE id=$1',[+req.params.id||0]);if(!x)fail('Entry not found');await q('DELETE FROM raw_material_usage WHERE id=$1',[+req.params.id]);res.json({ok:1,msg:`Issue of ${x.quantity_kg} ${x.unit} ${x.material_name} deleted; it is back in stock.`})}));

 // ---- menu badges
 app.get('/api/badges',auth(...ALL),wrap(async(req,res)=>{await q('UPDATE users SET last_seen=NOW() WHERE id=$1',[req.user.id]);
  const chat=await one(`SELECT COUNT(*) n FROM chat_messages m JOIN chat_rooms r ON r.id=m.room_id LEFT JOIN chat_reads s ON s.room_id=m.room_id AND s.user_id=$1
   WHERE m.sender_id<>$1 AND m.deleted=0 AND m.id>COALESCE(s.last_id,0) AND (r.kind='group' OR $1::text=ANY(string_to_array(r.room_key,':')))`,[req.user.id]);
  const ap=req.user.role==='admin'?await one("SELECT COUNT(*) n FROM purchases WHERE status='pending'"):{n:0};res.json({chat:+chat.n,approvals:+ap.n})}));

 // ---- chat
 const room=async(id,uid)=>{const r=await one('SELECT * FROM chat_rooms WHERE id=$1',[+id||0]);if(!r||(r.kind==='direct'&&!r.room_key.split(':').slice(1).includes(String(uid))))fail('Chat not found',404);return r};
 app.get('/api/chat',auth(...ALL),wrap(async(req,res)=>{const me=req.user.id;await q('UPDATE users SET last_seen=NOW() WHERE id=$1',[me]);
  const info=await q(`SELECT r.id,r.kind,r.room_key,r.name,l.body,l.file_name,l.created_at,l.deleted,
    (SELECT COUNT(*) FROM chat_messages m WHERE m.room_id=r.id AND m.sender_id<>$1 AND m.deleted=0 AND m.id>COALESCE((SELECT last_id FROM chat_reads WHERE room_id=r.id AND user_id=$1),0)) unread
    FROM chat_rooms r LEFT JOIN LATERAL (SELECT m.body,f.name file_name,m.created_at,m.deleted FROM chat_messages m LEFT JOIN files f ON f.id=m.file_id WHERE m.room_id=r.id ORDER BY m.id DESC LIMIT 1) l ON true
    WHERE r.kind='group' OR $1::text=ANY(string_to_array(r.room_key,':'))`,[me]);
  const users=await q('SELECT id,name,role FROM users WHERE active=1 AND id<>$1 ORDER BY name',[me]);
  res.json({groups:info.filter(r=>r.kind==='group'),people:users.map(u=>{const k=`dm:${Math.min(me,u.id)}:${Math.max(me,u.id)}`;return{...u,room:info.find(r=>r.room_key===k)||null}})})}));
 app.post('/api/chat/direct',auth(...ALL),wrap(async(req,res)=>{const me=req.user.id,other=+req.body.user_id;
  if(other===me||!await one('SELECT id FROM users WHERE id=$1 AND active=1',[other]))fail('Person not found');
  const r=await one(`INSERT INTO chat_rooms(kind,room_key) VALUES('direct',$1) ON CONFLICT(room_key) DO UPDATE SET room_key=EXCLUDED.room_key RETURNING id`,[`dm:${Math.min(me,other)}:${Math.max(me,other)}`]);res.json({id:r.id})}));
 app.get('/api/chat/:room/messages',auth(...ALL),wrap(async(req,res)=>{const r=await room(req.params.room,req.user.id);
  const list=await q(`SELECT * FROM (SELECT m.id,m.sender_id,u.name sender,m.body,m.reply_to,m.edited,m.deleted,m.created_at,f.id file_id,f.name file_name,f.mime,f.size,
    p.body reply_body,pu.name reply_sender,p.deleted reply_deleted
    FROM chat_messages m LEFT JOIN users u ON u.id=m.sender_id LEFT JOIN files f ON f.id=m.file_id LEFT JOIN chat_messages p ON p.id=m.reply_to LEFT JOIN users pu ON pu.id=p.sender_id
    WHERE m.room_id=$1 ORDER BY m.id DESC LIMIT 200) t ORDER BY id`,[r.id]);
  if(list.length)await q('INSERT INTO chat_reads(room_id,user_id,last_id) VALUES($1,$2,$3) ON CONFLICT(room_id,user_id) DO UPDATE SET last_id=EXCLUDED.last_id',[r.id,req.user.id,list[list.length-1].id]);
  // how far the other person has read, for "seen" ticks in one-to-one chats
  await q('UPDATE users SET last_seen=NOW() WHERE id=$1',[req.user.id]);
  const other=r.kind==='direct'?+r.room_key.split(':').slice(1).find(x=>+x!==req.user.id):0;
  const t=await one(`SELECT COALESCE(MIN(COALESCE(c.last_id,0)),0) read,COALESCE(MIN(COALESCE(u.last_seen,'epoch'::timestamptz)),'epoch'::timestamptz) seen_at FROM users u LEFT JOIN chat_reads c ON c.user_id=u.id AND c.room_id=$1 WHERE u.active=1 AND u.id<>$2 AND ($3=0 OR u.id=$3)`,[r.id,req.user.id,other]);
  res.json({read:+t.read,seen_at:t.seen_at,messages:list.map(m=>({...m,body:m.deleted?'':m.body,file_id:m.deleted?null:m.file_id,reply_body:m.reply_deleted?'Message deleted':m.reply_body}))})}));
 app.post('/api/chat/:room/messages',auth(...ALL),wrap(async(req,res)=>{const r=await room(req.params.room,req.user.id),body=String(req.body.body||'').trim().slice(0,4000);
  if(!body&&!req.body.file)fail('Type a message or attach a file');const file=req.body.file?await saveFile(req.body.file,req.user.id):null;
  const reply=req.body.reply_to?await one('SELECT id FROM chat_messages WHERE id=$1 AND room_id=$2',[+req.body.reply_to,r.id]):null;
  await q('INSERT INTO chat_messages(room_id,sender_id,body,file_id,reply_to) VALUES($1,$2,$3,$4,$5)',[r.id,req.user.id,body,file,reply?.id||null]);res.json({ok:1})}));
 app.put('/api/chat/messages/:id',auth(...ALL),wrap(async(req,res)=>{const body=String(req.body.body||'').trim().slice(0,4000);if(!body)fail('Message cannot be empty');
  if(!await one('UPDATE chat_messages SET body=$1,edited=1 WHERE id=$2 AND sender_id=$3 AND deleted=0 RETURNING id',[body,+req.params.id||0,req.user.id]))fail('You can edit only your own messages');res.json({ok:1})}));
 app.delete('/api/chat/messages/:id',auth(...ALL),wrap(async(req,res)=>{
  if(!await one("UPDATE chat_messages SET deleted=1,body='' WHERE id=$1 AND (sender_id=$2 OR $3) RETURNING id",[+req.params.id||0,req.user.id,req.user.role==='admin']))fail('You can delete only your own messages');res.json({ok:1})}));

 // ---- GST summary for one month
 app.get('/api/gst-report',auth('admin','accounts'),wrap(async(req,res)=>{const m=/^\d{4}-\d{2}$/.test(req.query.month||'')?req.query.month:today().slice(0,7);
  const sales=await q(`SELECT id,number,doc_date date,COALESCE(NULLIF(company,''),party_name) party,gstin,subtotal-discount+shipping taxable,cgst,sgst,igst,total FROM documents WHERE type='invoice' AND to_char(doc_date,'YYYY-MM')=$1 ORDER BY doc_date,id`,[m]);
  const purchases=await q(`SELECT id,bill_no number,bill_date date,supplier party,gstin,taxable,cgst,sgst,igst,total FROM purchases WHERE kind='bill' AND status='approved' AND to_char(bill_date,'YYYY-MM')=$1 ORDER BY bill_date,id`,[m]);
  res.json({month:m,sales,purchases})}));

 // ---- accounts reports (party wise)
 const days=d=>d?Math.floor((Date.now()+5.5*36e5-new Date(d+'T00:00:00Z').getTime())/864e5):0;
 const group=(rows,keyf,mk)=>{const m=new Map();rows.forEach(r=>{const k=keyf(r),g=m.get(k)||{party:k,gstin:r.gstin||'',total:0,paid:0,balance:0,overdue:0,items:[]};
  const bal=r2(r.total-r.paid),od=r.due_date&&r.due_date<today()?bal:0;g.total=r2(g.total+r.total);g.paid=r2(g.paid+r.paid);g.balance=r2(g.balance+bal);g.overdue=r2(g.overdue+od);g.items.push(mk(r,bal,od));m.set(k,g)});
  return[...m.values()].filter(g=>g.balance>0.005).map(g=>({...g,items:g.items.filter(i=>i.balance>0.005)})).sort((a,b)=>b.balance-a.balance)};
 app.get('/api/reports/receivable',auth('admin','accounts'),wrap(async(req,res)=>{
  const rows=await q(`SELECT d.id,d.number,d.doc_date,d.due_date,d.gstin,COALESCE(NULLIF(d.company,''),d.party_name) party,d.phone,d.total,COALESCE((SELECT SUM(amount) FROM payments p WHERE p.document_id=d.id),0) paid FROM documents d WHERE d.type='invoice' ORDER BY d.due_date NULLS LAST,d.id`);
  res.json(group(rows,r=>r.party,(r,bal,od)=>({id:r.id,number:r.number,date:r.doc_date,due_date:r.due_date,total:r.total,paid:r.paid,balance:bal,late:od?days(r.due_date):0,phone:r.phone}))) }));
 app.get('/api/reports/payable',auth('admin','accounts'),wrap(async(req,res)=>{
  const rows=await q(`SELECT p.id,p.bill_no number,p.bill_date doc_date,p.due_date,p.gstin,p.supplier party,p.phone,p.total,${PAID} paid FROM purchases p WHERE p.kind='bill' AND p.status='approved' AND p.legacy_id IS NULL ORDER BY p.due_date NULLS LAST,p.id`);
  res.json(group(rows,r=>r.party,(r,bal,od)=>({id:r.id,number:r.number,date:r.doc_date,due_date:r.due_date,total:r.total,paid:r.paid,balance:bal,late:od?days(r.due_date):0,phone:r.phone}))) }));
 app.get('/api/reports/purchase',auth('admin','accounts'),wrap(async(req,res)=>{const from=DATE.test(req.query.from||'')?req.query.from:today().slice(0,4)+'-01-01',to=DATE.test(req.query.to||'')?req.query.to:today();
  const rows=await q(`SELECT p.id,p.bill_no,p.bill_date,p.supplier,p.gstin,p.taxable,p.cgst+p.sgst+p.igst gst,p.total,${PAID} paid,p.items FROM purchases p WHERE p.kind='bill' AND p.status='approved' AND p.bill_date BETWEEN $1 AND $2 ORDER BY p.bill_date DESC,p.id DESC`,[from,to]);
  const by=(k)=>Object.values(rows.reduce((a,r)=>{const g=a[r[k]]||(a[r[k]]={name:r[k],bills:0,taxable:0,gst:0,total:0});g.bills++;g.taxable=r2(g.taxable+r.taxable);g.gst=r2(g.gst+r.gst);g.total=r2(g.total+r.total);a[r[k]]=g;return a},{})).sort((a,b)=>b.total-a.total);
  const cat={};rows.forEach(r=>r.items.forEach(i=>{const c=cat[i.category]||(cat[i.category]={name:i.category,bills:0,taxable:0,gst:0,total:0});c.bills++;const t=r2(i.qty*i.rate);c.taxable=r2(c.taxable+t);c.gst=r2(c.gst+t*(i.gst||0)/100);c.total=r2(c.taxable+c.gst)}));
  res.json({from,to,rows:rows.map(({items,...r})=>({...r,items:items.map(i=>i.name).join(', ')})),bySupplier:by('supplier'),byCategory:Object.values(cat).sort((a,b)=>b.total-a.total),
   totals:{bills:rows.length,taxable:r2(rows.reduce((a,r)=>a+r.taxable,0)),gst:r2(rows.reduce((a,r)=>a+r.gst,0)),total:r2(rows.reduce((a,r)=>a+r.total,0))}})}));
 app.get('/api/reports/departments',auth('admin','accounts','hr'),wrap(async(req,res)=>{
  const rows=await q(`SELECT COALESCE(s.department,'Not assigned') department,COUNT(*) staff,COUNT(*) FILTER(WHERE a.status IN('P','H')) present,
    COALESCE(SUM(CASE WHEN s.pay_type='monthly' THEN s.rate ELSE s.rate*26 END),0) monthly_pay,
    json_agg(json_build_object('name',s.name,'emp_no',s.emp_no,'position',s.position,'type',s.type) ORDER BY s.name) people
    FROM staff s LEFT JOIN attendance a ON a.staff_id=s.id AND a.date=$1 WHERE s.active=1 GROUP BY 1 ORDER BY 1`,[today()]);
  const paid=await q(`SELECT COALESCE(s.department,'Not assigned') d,SUM(w.amount) v FROM wage_payments w JOIN staff s ON s.id=w.staff_id WHERE to_char(w.paid_on,'YYYY-MM')=$1 GROUP BY 1`,[today().slice(0,7)]);
  res.json(rows.map(r=>({...r,paid_month:+(paid.find(x=>x.d===r.department)?.v||0)})))}));

 // ---- activity log: who added, changed or deleted what
 app.get('/api/audit',auth('admin'),wrap(async(req,res)=>{const p=[],w=[];
  if(+req.query.user_id){p.push(+req.query.user_id);w.push(`user_id=$${p.length}`)}
  if(req.query.entity){p.push(String(req.query.entity));w.push(`entity=$${p.length}`)}
  if(DATE.test(req.query.from||'')){p.push(req.query.from);w.push(`created_at>=$${p.length}::date`)}
  if(DATE.test(req.query.to||'')){p.push(req.query.to);w.push(`created_at<$${p.length}::date+1`)}
  p.push(Math.min(+req.query.limit||200,500));
  res.json(await q(`SELECT id,user_id,user_name,role,action,entity,message,link,created_at FROM audit_log ${w.length?'WHERE '+w.join(' AND '):''} ORDER BY id DESC LIMIT $${p.length}`,p))}));

 // ---- previous entries, used for the type-ahead lists
 app.get('/api/suggestions',auth('admin','accounts'),wrap(async(req,res)=>{const docs=await q('SELECT subject,items,meta FROM documents ORDER BY id DESC LIMIT 200');
  const uniq=a=>[...new Set(a.filter(Boolean))],items=new Map();docs.forEach(d=>(d.items||[]).forEach(i=>items.has(i.description)||items.set(i.description,{description:i.description,hsn:i.hsn,uom:i.uom||i.per,price:i.price})));
  const meta=k=>uniq(docs.map(d=>d.meta?.[k]));
  res.json({subjects:uniq(docs.map(d=>d.subject)),items:[...items.values()],specKeys:uniq(docs.flatMap(d=>(d.meta?.spec||[]).map(r=>r[0]))),mechKeys:uniq(docs.flatMap(d=>(d.meta?.mech||[]).map(r=>r[0]))),
   modes:meta('mode'),orderNos:meta('orderNo'),through:meta('through'),dest:meta('dest')})}));
};
