require('dotenv').config();
const express=require('express'),cors=require('cors'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken');
const db=require('./pg-compat');
const app=express();app.use(cors(),express.json({limit:'6mb'}));
const SKIP=/^\/api\/(chat|attendance|login|public|files)/,LINKS={staff:'/staff',users:'/users',parties:'/parties',enquiries:'/enquiries','wage-payments':'/wages',stock:'/purchase'};
app.use((req,res,next)=>{if(req.method==='GET'||SKIP.test(req.originalUrl))return next();const send=res.json.bind(res);
 res.json=d=>{if(res.statusCode>=400||!d||!d.msg||!req.user)return send(d);
  const path=req.originalUrl.split('?')[0],parts=path.split('/').filter(Boolean),entity=parts[1];
  let action=req.method==='DELETE'?'deleted':req.method==='PUT'?'updated':'created';
  if(/\/decision$/.test(path))action=String(req.body.decision||'decided');else if(/\/convert$/.test(path))action='converted';else if(/\/payments$/.test(path))action='payment';
  const link=d.link||(entity==='documents'?(req.method==='POST'&&d.id?'/doc/'+d.id:parts[2]&&req.method!=='DELETE'?'/doc/'+parts[2]:null):entity==='purchases'?(req.method==='DELETE'?'/purchase':'/purchase/'+(d.id||parts[2])):LINKS[entity]||null);
  db.pool.query('INSERT INTO audit_log(user_id,user_name,role,action,entity,message,link) VALUES($1,$2,$3,$4,$5,$6,$7)',[req.user.id,req.user.name,req.user.role,action,entity,String(d.msg).slice(0,400),link])
   .catch(e=>console.error('audit',e.message)).finally(()=>send(d));return res};next()});
const today=()=>new Date(Date.now()+5.5*36e5).toISOString().slice(0,10); // India date
const PS_SQL="SELECT COALESCE(SUM(LEAST(COALESCE(p.paid,0),d.total)),0) paid,COALESCE(SUM(IF(d.due_date IS NULL OR d.due_date>=CURDATE(),d.total-LEAST(COALESCE(p.paid,0),d.total),0)),0) pending,COALESCE(SUM(IF(d.due_date<CURDATE(),d.total-LEAST(COALESCE(p.paid,0),d.total),0)),0) overdue FROM documents d LEFT JOIN(SELECT document_id,SUM(amount) paid FROM payments GROUP BY document_id)p ON p.document_id=d.id WHERE d.type='invoice'";
const E=process.env,SECRET=E.JWT_SECRET;
const wrap=f=>(q,s)=>f(q,s).catch(e=>{const dup=e.code==='ER_DUP_ENTRY'||e.code==='23505';if(!e.status&&!dup)console.error(e);s.status(e.status||(dup?400:500)).json({error:dup?'This already exists (duplicate)':e.status?e.message:'Server error: '+e.message})});
app.get('/api/health',wrap(async(q,s)=>{
  await db.query('SELECT 1');
  s.json({ok:true,database:'connected'});
}));
const fail=m=>{const e=new Error(m);e.status=400;throw e};
const PHONE=/^[6-9]\d{9}$/,MAIL=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,GST=/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,DATE=/^\d{4}-\d{2}-\d{2}$/;
const ROLES=['admin','accounts','hr','supervisor','production'];
const vContact=(b,req)=>{if(req&&!b.phone)fail('Mobile number is required');if(b.phone&&!PHONE.test(b.phone))fail('Mobile number must be 10 digits');if(b.email&&!MAIL.test(b.email))fail('Enter a valid email address, like name@company.com')};
const vStaff=b=>{if((b.name||'').trim().length<2)fail('Enter the person’s name');vContact({phone:b.phone},false);if(!['office','factory'].includes(b.type))fail('Choose office or factory');if(!['daily','monthly'].includes(b.pay_type))fail('Choose how this person is paid');if(!(+b.rate>0))fail('Pay rate must be more than 0');
 if(b.photo&&(!/^data:image\/(jpeg|png|webp);base64,/.test(b.photo)||b.photo.length>200000))fail('Choose a smaller photo');if(b.joining_date&&!DATE.test(b.joining_date))fail('Enter a valid joining date')};
const staffRow=b=>({name:b.name.trim(),phone:b.phone||null,type:b.type,pay_type:b.pay_type,rate:+b.rate,position:String(b.position||'').trim()||null,department:String(b.department||'').trim().slice(0,40)||null,photo:b.photo||null,joining_date:b.joining_date||null});
const nextEmp=async()=>{const{rows}=await db.pool.query("SELECT COALESCE(MAX(substring(emp_no from '^VIL-(\\d+)$')::int),0) n FROM staff");return'VIL-'+String(rows[0].n+1).padStart(3,'0')};
const auth=(...roles)=>(q,s,n)=>{try{q.user=jwt.verify((q.headers.authorization||'').slice(7),SECRET);if(roles.length&&!roles.includes(q.user.role))return s.status(403).json({error:'You do not have access to this'});n()}catch{s.status(401).json({error:'Please log in again'})}};
const ADM=['admin'],ACC=['admin','accounts'],HR=['admin','hr'],FLOOR=['admin','hr','supervisor','production'];
const scope=q=>['supervisor','production'].includes(q.user.role)?"AND s.type='factory'":'';
const r2=x=>Math.round(x*100)/100,r3=x=>Math.round(x*1000)/1000;
const calc=(items,discount,shipping,rate,intra)=>{const subtotal=items.reduce((a,i)=>a+(i.qty===null?1:i.qty)*i.price,0);const taxable=subtotal-discount+shipping,gst=taxable*rate/100;
 const half=intra?r2(gst/2):0,igst=intra?0:r2(gst);return{subtotal:r2(subtotal),cgst:half,sgst:half,igst,total:r2(r2(taxable)+half*2+igst)}};
// numbers look like NOV/26-27/019; the serial runs through the whole financial year
const fy=d=>{const y=+d.slice(0,4),a=+d.slice(5,7)>=4?y:y-1;return`${String(a).slice(2)}-${String(a+1).slice(2)}`};
const MON=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const nextNo=async(type,date)=>{const{rows}=await db.pool.query("SELECT COALESCE(MAX(substring(number from '(\\d+)$')::int),0) n FROM documents WHERE type=$1 AND number LIKE $2",[type,`%/${fy(date)}/%`]);
 return`${MON[+date.slice(5,7)-1]}/${fy(date)}/${String(rows[0].n+1).padStart(3,'0')}`};
// A new GSTIN used on a document is saved as a party, so the next time it fills by itself.
const remember=async(p,type)=>{if(!p.gstin||!p.name)return;try{const x=await db.pool.query('SELECT 1 FROM parties WHERE UPPER(gstin)=$1 OR LOWER(name)=LOWER($2) LIMIT 1',[p.gstin,p.name]);if(x.rows.length)return;
 await db.pool.query('INSERT INTO parties(name,type,contact,phone,email,address,gstin,credit_days) VALUES($1,$2,$3,$4,$5,$6,$7,30)',[p.name,type,p.contact||null,/^[6-9]\d{9}$/.test(p.phone||'')?p.phone:null,p.email||null,p.address||null,p.gstin])}catch(e){console.error('remember party',e.message)}};
const DOC_FIELDS=['party_name','company','address','phone','email','gstin','subject','terms'];
const buildDoc=async(b,uid,loose)=>{
 if(!loose){if((b.party_name||'').trim().length<2)fail('Customer contact name is required');vContact(b,false);b.gstin=String(b.gstin||'').toUpperCase().trim();if(b.gstin&&!GST.test(b.gstin))fail('GSTIN must be 15 characters, like 27ABBFV0316Q1ZW');if(b.type==='quotation'&&!(b.subject||'').trim())fail('Subject is required')}
 if(!['quotation','invoice'].includes(b.type))fail('Invalid document type');if(!DATE.test(b.doc_date||''))fail('Enter a valid date');if(b.due_date&&b.due_date<b.doc_date)fail('Due / valid-until date cannot be before the document date');
 const items=(b.items||[]).filter(i=>String(i.description||'').trim()).map(i=>({...i,description:String(i.description).trim(),qty:b.type==='invoice'&&(i.qty===''||i.qty===null)?null:+i.qty,price:+i.price}));
 if(!items.length)fail('Add at least one item');if(items.some(i=>i.qty!==null&&!(i.qty>0)))fail('Quantity must be more than 0 for every item');if(items.some(i=>!(i.price>=0)))fail('Enter a valid price for every item');
 const pct=+b.discount_pct||0,disc=r2(items.reduce((a,i)=>a+(i.qty===null?1:i.qty)*i.price,0)*pct/100),ship=+b.shipping||0,rate=Number(b.gst_rate??18),intra=b.intra?1:0;
 if(!(pct>=0&&pct<=100))fail('Discount must be between 0 and 100 %');if(ship<0)fail('Shipping cannot be negative');if(!(rate>=0&&rate<=28))fail('GST rate must be between 0 and 28');
 const o={type:b.type,number:String(b.number||'').trim().slice(0,30)||await nextNo(b.type,b.doc_date),meta:JSON.stringify({...(b.meta||{}),discount_pct:pct}),doc_date:b.doc_date,due_date:b.due_date||null,items:JSON.stringify(items),discount:disc,shipping:ship,gst_rate:rate,intra,...calc(items,disc,ship,rate,intra),created_by:uid};
 DOC_FIELDS.forEach(k=>o[k]=b[k]||null);return o};

// ---- auth & users
app.post('/api/login',wrap(async(q,s)=>{const[[u]]=await db.query('SELECT * FROM users WHERE username=? AND active=1',[q.body.username]);
 if(!u||!bcrypt.compareSync(q.body.password||'',u.password_hash))return s.status(400).json({error:'Wrong username or password'});
 const user={id:u.id,name:u.name,role:u.role};s.json({token:jwt.sign(user,SECRET,{expiresIn:'12h'}),user})}));
app.post('/api/change-password',auth(),wrap(async(q,s)=>{
 const b=q.body||{},current=String(b.currentPassword||''),next=String(b.newPassword||'');
 if(next.length<8)fail('New password must be at least 8 characters');
 if(next===current)fail('New password must be different from the current password');
 const[[u]]=await db.query('SELECT password_hash FROM users WHERE id=? AND active=1',[q.user.id]);
 if(!u||!bcrypt.compareSync(current,u.password_hash))fail('Current password is incorrect',400);
 await db.query('UPDATE users SET password_hash=? WHERE id=?',[bcrypt.hashSync(next,10),q.user.id]);
 s.json({ok:1,msg:'Your password has been changed successfully.'});
}));
app.get('/api/users',auth(...ADM),wrap(async(q,s)=>s.json((await db.query('SELECT id,name,username,role,active FROM users ORDER BY id'))[0])));
app.post('/api/users',auth(...ADM),wrap(async(q,s)=>{const b=q.body;if((b.name||'').trim().length<2)fail('Enter the full name');if(!/^[A-Za-z0-9_.]{3,30}$/.test(b.username||''))fail('Username: 3–30 letters, numbers, dot or underscore (no spaces)');if((b.password||'').length<6)fail('Password must be at least 6 characters');if(!ROLES.includes(b.role))fail('Choose a post');
 await db.query('INSERT INTO users SET ?',[{name:b.name.trim(),username:b.username,role:b.role,password_hash:bcrypt.hashSync(b.password,10)}]);s.json({ok:1,msg:`Login “${b.username}” created for ${b.name.trim()}.`})}));
app.put('/api/users/:id',auth(...ADM),wrap(async(q,s)=>{const b=q.body;if(b.password)await db.query('UPDATE users SET password_hash=? WHERE id=?',[bcrypt.hashSync(b.password,10),q.params.id]);
 if(b.active!==undefined&&+q.params.id!==q.user.id)await db.query('UPDATE users SET active=? WHERE id=?',[b.active?1:0,q.params.id]);const[[x]]=await db.query('SELECT username FROM users WHERE id=?',[q.params.id]);s.json({ok:1,msg:`${b.password?'Password changed':b.active?'Login enabled':'Login disabled'} for “${x?.username}”.`})}));

app.delete('/api/users/:id',auth(...ADM),wrap(async(q,s)=>{if(+q.params.id===q.user.id)fail('You cannot remove your own login');const[[u]]=await db.query('SELECT role,username FROM users WHERE id=?',[q.params.id]);if(!u)fail('Login not found');
 if(u.role==='admin'){const[[{n}]]=await db.query("SELECT COUNT(*) n FROM users WHERE role='admin' AND active=1");if(n<2)fail('At least one admin login must remain')}await db.query('DELETE FROM users WHERE id=?',[q.params.id]);s.json({ok:1,msg:`Login “${u.username}” removed.`})}));

// ---- suppliers & customers (master party register)
const partyInput=b=>{
 const name=String(b.name||'').trim(),type=String(b.type||'customer');
 if(name.length<2)fail('Enter the party name');
 if(!['customer','supplier','both'].includes(type))fail('Choose customer, supplier or both');
 const phone=String(b.phone||'').replace(/\D/g,'');
 if(phone&&!PHONE.test(phone))fail('Mobile number must be 10 digits');
 const email=String(b.email||'').trim();if(email&&!MAIL.test(email))fail('Enter a valid email address');
 const gst=String(b.gstin||'').toUpperCase().trim();if(gst&&!GST.test(gst))fail('GSTIN must be 15 characters, like 27ABBFV0316Q1ZW');
 const credit=Number(b.credit_days??30);if(!Number.isInteger(credit)||credit<0||credit>3650)fail('Credit days must be a whole number between 0 and 3650');
 return{name,type,contact:String(b.contact||'').trim()||null,phone:phone||null,email:email||null,address:String(b.address||'').trim()||null,gstin:gst||null,credit_days:credit};
};
app.get('/api/parties',auth(...ACC),wrap(async(q,s)=>{
 const [rows]=await db.query(`SELECT p.*,
  (SELECT COUNT(*) FROM documents d WHERE d.type IN ('quotation','invoice') AND (d.company=p.name OR d.party_name=p.name)) sales,
  (SELECT COUNT(*) FROM purchases m WHERE m.supplier=p.name AND m.kind='bill') purchases
  FROM parties p ORDER BY p.name ASC,p.id DESC`);
 s.json(rows);
}));
app.post('/api/parties',auth(...ACC),wrap(async(q,s)=>{
 const party=partyInput(q.body||{});const [[dupe]]=await db.query('SELECT id FROM parties WHERE LOWER(name)=LOWER(?) LIMIT 1',[party.name]);if(dupe)fail('A party with this name already exists');const [r]=await db.query('INSERT INTO parties SET ?',[party]);
 const [[saved]]=await db.query('SELECT * FROM parties WHERE id=?',[r.insertId]);s.status(201).json({...saved,msg:`${saved.name} added to your parties.`});
}));
app.put('/api/parties/:id',auth(...ACC),wrap(async(q,s)=>{
 const party=partyInput(q.body||{});const [[dupe]]=await db.query('SELECT id FROM parties WHERE LOWER(name)=LOWER(?) AND id<>? LIMIT 1',[party.name,q.params.id]);if(dupe)fail('A party with this name already exists');const [r]=await db.query('UPDATE parties SET ? WHERE id=?',[party,q.params.id]);
 if(!r.affectedRows)return s.status(404).json({error:'Party not found'});
 const [[saved]]=await db.query('SELECT * FROM parties WHERE id=?',[q.params.id]);s.json({...saved,msg:`${saved.name} updated.`});
}));
app.delete('/api/parties/:id',auth(...ACC),wrap(async(q,s)=>{
 const [[x]]=await db.query('SELECT name FROM parties WHERE id=?',[q.params.id]);if(!x)return s.status(404).json({error:'Party not found'});await db.query('DELETE FROM parties WHERE id=?',[q.params.id]);s.json({ok:1,msg:`Party ${x.name} deleted.`});
}));

// ---- dashboard (owner view)
app.get('/api/dashboard',auth(...ACC),wrap(async(q,s)=>{const Q=async(sql,p)=>(await db.query(sql,p))[0];const M="(date_trunc('month', CURRENT_DATE - interval '11 months'))::date";
 const[[t]]=await db.query("SELECT COALESCE(SUM(total),0) billed FROM documents WHERE type='invoice'");const[[r]]=await db.query('SELECT COALESCE(SUM(amount),0) received FROM payments');
 const[[mr]]=await db.query("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE DATE_FORMAT(paid_on,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')");
 const[[w]]=await db.query("SELECT COALESCE(SUM(amount),0) v FROM wage_payments WHERE DATE_FORMAT(paid_on,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')");
 const[[en]]=await db.query("SELECT COUNT(*) v FROM enquiries WHERE status='new'");const[[oq]]=await db.query("SELECT COUNT(*) v FROM documents WHERE type='quotation' AND status='open'");
 const[[mm]]=await db.query("SELECT COALESCE(SUM(total),0) amount,COUNT(*) bills FROM purchases WHERE kind='bill' AND status='approved' AND DATE_FORMAT(bill_date,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')");
 const[[pend]]=await db.query("SELECT COUNT(*) v FROM purchases WHERE status='pending'");
 const[[pay]]=await db.query("SELECT COALESCE(SUM(p.total-COALESCE((SELECT SUM(amount) FROM purchase_payments x WHERE x.purchase_id=p.id),0)),0) v FROM purchases p WHERE p.kind='bill' AND p.status='approved' AND p.legacy_id IS NULL");
 const[[ps]]=await db.query(PS_SQL);
 s.json({payment_status:ps,purchase_month:mm,pending_approvals:pend.v,payables:pay.v,billed:t.billed,received:r.received,outstanding:r2(t.billed-r.received),month_received:mr.v,wages_month:w.v,new_enquiries:en.v,open_quotes:oq.v,
  monthly_billed:await Q(`SELECT DATE_FORMAT(doc_date,'%Y-%m') m,SUM(total) v FROM documents WHERE type='invoice' AND doc_date>=${M} GROUP BY m`),
  monthly_received:await Q(`SELECT DATE_FORMAT(paid_on,'%Y-%m') m,SUM(amount) v FROM payments WHERE paid_on>=${M} GROUP BY m`),
  present_today:await Q("SELECT s.type,COUNT(*) v FROM attendance a JOIN staff s ON s.id=a.staff_id WHERE a.date=CURDATE() AND a.status IN('P','H') GROUP BY s.type"),
  staff_count:await Q('SELECT type,COUNT(*) v FROM staff WHERE active=1 GROUP BY type'),
  pending:await Q("SELECT d.id,d.number,d.party_name,d.company,d.due_date,d.total,d.total-COALESCE(p.paid,0) balance FROM documents d LEFT JOIN(SELECT document_id,SUM(amount) paid FROM payments GROUP BY document_id)p ON p.document_id=d.id WHERE d.type='invoice' AND d.total-COALESCE(p.paid,0)>0.005 ORDER BY d.due_date LIMIT 10"),
  recent:await Q('SELECT p.amount,p.mode,p.paid_on,d.number,d.company,d.party_name FROM payments p JOIN documents d ON d.id=p.document_id ORDER BY p.id DESC LIMIT 8')})}));

const PD="(SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.document_id=d.id)",CU="COALESCE(NULLIF(d.company,''),d.party_name)";
const DET={
 billed:['Total billed – all invoices',[['Invoice','number','doc'],['Date','doc_date','date'],['Customer','customer'],['Total','total','money'],['Paid','paid','money'],['Balance','balance','money']],`SELECT d.id,d.number,d.doc_date,${CU} customer,d.total,${PD} paid,d.total-${PD} balance FROM documents d WHERE d.type='invoice' ORDER BY d.doc_date DESC,d.id DESC`,'total'],
 received:['Payments received',[['Date','paid_on','date'],['Invoice','number','doc'],['Customer','customer'],['Mode','mode'],['Reference','reference'],['Amount','amount','money']],`SELECT p.id,d.id doc_id,p.paid_on,d.number,${CU} customer,p.mode,p.reference,p.amount FROM payments p JOIN documents d ON d.id=p.document_id ORDER BY p.paid_on DESC,p.id DESC`,'amount'],
 outstanding:['Outstanding – money still to collect',[['Invoice','number','doc'],['Customer','customer'],['Due date','due_date','date'],['Status','status'],['Total','total','money'],['Paid','paid','money'],['Balance','balance','money']],`SELECT d.id,d.number,${CU} customer,d.due_date,IF(d.due_date<CURDATE(),CONCAT('Overdue ',DATEDIFF(CURDATE(),d.due_date),' days'),'Pending') status,d.total,${PD} paid,d.total-${PD} balance FROM documents d WHERE d.type='invoice' AND d.total-${PD}>0.005 ORDER BY d.due_date`,'balance'],
 wages:['Wages paid this month',[['Date','paid_on','date'],['Name','name'],['Type','kind'],['Note','note'],['Amount','amount','money']],"SELECT w.id,w.paid_on,s.name,IF(w.kind='advance','Advance','Wage') kind,w.note,w.amount FROM wage_payments w JOIN staff s ON s.id=w.staff_id WHERE DATE_FORMAT(w.paid_on,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m') ORDER BY w.paid_on DESC,w.id DESC",'amount'],
 attendance:['Attendance today',[['Name','name'],['Place','place'],['Status','status'],['Night shift','night'],['Overtime hrs','ot_hours']],"SELECT s.id,s.name,IF(s.type='office','Office','Factory') place,CASE a.status WHEN 'P' THEN 'Present' WHEN 'H' THEN 'Half day' WHEN 'A' THEN 'Absent' ELSE 'Not marked' END status,IF(a.night=1,'Yes','') night,COALESCE(a.ot_hours,0) ot_hours FROM staff s LEFT JOIN attendance a ON a.staff_id=s.id AND a.date=CURDATE() WHERE s.active=1 ORDER BY s.type,s.name",null],
 enquiries:['New enquiries',[['Date','created_at','date'],['Name','name'],['Company','company'],['Mobile','phone'],['Message','message']],"SELECT id,created_at,name,company,phone,message FROM enquiries WHERE status='new' ORDER BY id DESC",null],
 quotes:['Open quotations',[['Quotation','number','doc'],['Date','doc_date','date'],['Valid until','due_date','date'],['Customer','customer'],['Total','total','money']],`SELECT d.id,d.number,d.doc_date,d.due_date,${CU} customer,d.total FROM documents d WHERE d.type='quotation' AND d.status='open' ORDER BY d.id DESC`,'total'],
 purchases:['Purchases this month',[['Date','bill_date','date'],['Bill no.','bill_no'],['Supplier','supplier'],['Amount','total','money']],"SELECT id,bill_date,bill_no,supplier,total FROM purchases WHERE kind='bill' AND status='approved' AND DATE_FORMAT(bill_date,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m') ORDER BY bill_date DESC,id DESC",'total'],
 payables:['To pay to suppliers',[['Date','bill_date','date'],['Bill no.','bill_no'],['Supplier','supplier'],['Due','due_date','date'],['Balance','balance','money']],"SELECT p.id,p.bill_date,p.bill_no,p.supplier,p.due_date,p.total-COALESCE((SELECT SUM(amount) FROM purchase_payments x WHERE x.purchase_id=p.id),0) balance FROM purchases p WHERE p.kind='bill' AND p.status='approved' AND p.legacy_id IS NULL AND p.total>COALESCE((SELECT SUM(amount) FROM purchase_payments x WHERE x.purchase_id=p.id),0) ORDER BY p.due_date",'balance']};
// ---- party-wise receivable and payable reports
// Read-only report endpoints. They aggregate existing invoices/bills and payments.
app.get('/api/reports/:kind',auth(...ACC),wrap(async(q,s)=>{
 const kind=q.params.kind;
 if(kind==='purchase'){
  const from=String(q.query.from||''),to=String(q.query.to||'');
  if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(from)||!/^\\d{4}-\\d{2}-\\d{2}$/.test(to)||from>to)fail('Choose a valid purchase report date range');
  const [purchases]=(await db.query(`SELECT p.id,p.bill_date,p.bill_no,p.supplier,p.gstin,p.total,p.items,
    COALESCE((SELECT SUM(x.amount) FROM purchase_payments x WHERE x.purchase_id=p.id),0) paid
    FROM purchases p WHERE p.kind='bill' AND p.status='approved' AND p.bill_date BETWEEN $1 AND $2
    ORDER BY p.bill_date DESC,p.id DESC`,[from,to]));
  const bySupplier=new Map(),byCategory=new Map();let taxable=0,gst=0,total=0;
  const rows=purchases.map(p=>{
   const items=Array.isArray(p.items)?p.items:JSON.parse(p.items||'[]');
   let billTaxable=0,billGst=0;const categories=new Set();
   for(const it of items){
    const base=(+it.qty||0)*(+it.rate||0),tax=base*(+it.gst||0)/100,cat=String(it.category||'Other');
    billTaxable+=base;billGst+=tax;categories.add(cat);
    const c=byCategory.get(cat)||{name:cat,bills:0,taxable:0,gst:0,total:0};
    c.taxable+=base;c.gst+=tax;byCategory.set(cat,c);
   }
   for(const cat of categories)byCategory.get(cat).bills++;
   const name=String(p.supplier||'Unknown'),g=bySupplier.get(name)||{name,bills:0,taxable:0,gst:0,total:0};
   g.bills++;g.taxable+=billTaxable;g.gst+=billGst;g.total+=billTaxable+billGst;bySupplier.set(name,g);
   taxable+=billTaxable;gst+=billGst;total+=+p.total||0;
   return {...p,items:items.map(i=>i.name).filter(Boolean).join(', '),taxable:r2(billTaxable),gst:r2(billGst),paid:r2(+p.paid||0)};
  });
  const roundGroups=m=>[...m.values()].map(x=>({...x,taxable:r2(x.taxable),gst:r2(x.gst),total:r2(x.total)}));
  return s.json({rows,totals:{bills:rows.length,taxable:r2(taxable),gst:r2(gst),total:r2(total)},bySupplier:roundGroups(bySupplier),byCategory:roundGroups(byCategory)});
 }
 if(!['receivable','payable'].includes(kind))fail('Unknown report',404);
 let rows;
 if(kind==='receivable'){
  rows=(await db.query(`SELECT d.id,d.number,COALESCE(NULLIF(d.company,''),d.party_name) party,d.gstin,
   d.doc_date date,d.due_date,d.total,COALESCE(p.paid,0) paid,
   d.total-COALESCE(p.paid,0) balance,
   IF(d.due_date<CURDATE(),GREATEST(d.total-COALESCE(p.paid,0),0),0) overdue,
   IF(d.due_date<CURDATE(),DATEDIFF(CURDATE(),d.due_date),0) late
   FROM documents d
   LEFT JOIN (SELECT document_id,SUM(amount) paid FROM payments GROUP BY document_id) p ON p.document_id=d.id
   WHERE d.type='invoice' AND d.total-COALESCE(p.paid,0)>0.005
   ORDER BY party,d.due_date,d.doc_date,d.id`))[0];
 }else{
  rows=(await db.query(`SELECT p.id,p.bill_no number,p.supplier party,p.gstin,p.bill_date date,p.due_date,p.total,
   COALESCE(x.paid,0) paid,p.total-COALESCE(x.paid,0) balance,
   IF(p.due_date<CURDATE(),GREATEST(p.total-COALESCE(x.paid,0),0),0) overdue,
   IF(p.due_date<CURDATE(),DATEDIFF(CURDATE(),p.due_date),0) late
   FROM purchases p
   LEFT JOIN (SELECT purchase_id,SUM(amount) paid FROM purchase_payments GROUP BY purchase_id) x ON x.purchase_id=p.id
   WHERE p.kind='bill' AND p.status='approved' AND p.legacy_id IS NULL
    AND p.total-COALESCE(x.paid,0)>0.005
   ORDER BY party,p.due_date,p.bill_date,p.id`))[0];
 }
 const groups=new Map();
 for(const r of rows){
  const party=String(r.party||'Unknown');
  if(!groups.has(party))groups.set(party,{party,gstin:r.gstin||'',total:0,paid:0,balance:0,overdue:0,items:[]});
  const g=groups.get(party),item={id:r.id,number:r.number||'',date:r.date,due_date:r.due_date,total:+r.total||0,paid:+r.paid||0,balance:+r.balance||0,late:+r.late||0};
  g.total+=item.total;g.paid+=item.paid;g.balance+=item.balance;g.overdue+=+r.overdue||0;g.items.push(item);
 }
 s.json([...groups.values()].map(g=>({...g,total:r2(g.total),paid:r2(g.paid),balance:r2(g.balance),overdue:r2(g.overdue)})));
}));

app.get('/api/details/:kind',auth(...ACC),wrap(async(q,s)=>{const d=DET[q.params.kind];if(!d)fail('Unknown report',404);const[rows]=await db.query(d[2]);const money=!!d[3]&&d[1].find(c=>c[1]===d[3])[2]==='money';
 s.json({title:d[0],cols:d[1],rows,total:d[3]?{label:'Total',value:r2(rows.reduce((a,r)=>a+(+r[d[3]]||0),0)),money}:{label:'People / records',value:rows.length}})}));

// ---- quotations & invoices
app.get('/api/documents',auth(...ACC),wrap(async(q,s)=>s.json((await db.query('SELECT d.*,(SELECT name FROM users u WHERE u.id=d.created_by) created_name,COALESCE((SELECT SUM(amount) FROM payments p WHERE p.document_id=d.id),0) paid FROM documents d WHERE type=? ORDER BY id DESC',[q.query.type]))[0])));
app.get('/api/documents/:id',auth(...ACC),wrap(async(q,s)=>{const[[d]]=await db.query('SELECT * FROM documents WHERE id=?',[q.params.id]);if(!d)return s.status(404).json({error:'Not found'});
 d.payments=(await db.query('SELECT * FROM payments WHERE document_id=? ORDER BY paid_on',[d.id]))[0];d.created_name=((await db.query('SELECT name FROM users WHERE id=?',[d.created_by]))[0][0]||{}).name;s.json(d)}));
app.post('/api/documents',auth(...ACC),wrap(async(q,s)=>{const o=await buildDoc(q.body,q.user.id);const[r]=await db.query('INSERT INTO documents SET ?',[o]);await remember({name:o.company||o.party_name,contact:o.party_name,gstin:o.gstin,address:o.address,phone:o.phone,email:o.email},'customer');s.json({id:r.insertId,number:o.number,msg:`${o.type==='invoice'?'Invoice':'Quotation'} ${o.number} saved for ${o.company||o.party_name}.`})}));
app.post('/api/documents/import',auth(...ACC),wrap(async(q,s)=>{const type=q.body?.type,docs=q.body?.documents;if(!['quotation','invoice'].includes(type))fail('Choose quotations or invoices to import');if(!Array.isArray(docs)||!docs.length)fail('The JSON file contains no documents');if(docs.length>200)fail('Import up to 200 documents at a time');const imported=[],failed=[];for(let i=0;i<docs.length;i++){try{const raw=docs[i]||{},b={...raw,type,meta:typeof raw.meta==='string'?JSON.parse(raw.meta||'{}'):(raw.meta||{}),items:typeof raw.items==='string'?JSON.parse(raw.items||'[]'):(raw.items||[])};if(b.number){const [exists]=await db.query('SELECT id FROM documents WHERE type=? AND number=? LIMIT 1',[type,String(b.number)]);if(exists?.length)throw new Error('Document number already exists: '+b.number)}const o=await buildDoc(b,q.user.id,false);const r=await db.query('INSERT INTO documents SET ?',[o]);await remember({name:o.company||o.party_name,contact:o.party_name,gstin:o.gstin,address:o.address,phone:o.phone,email:o.email},'customer');imported.push({row:i+1,id:r.insertId,number:o.number})}catch(e){failed.push({row:i+1,number:docs[i]?.number||'',error:e.message||'Invalid document'})}}s.json({ok:failed.length===0,imported:imported.length,failed,msg:`${imported.length} ${type}(s) imported${failed.length?' · '+failed.length+' row(s) need correction':''}.`})}));
app.delete('/api/documents/:id',auth(...ADM),wrap(async(q,s)=>{const[[x]]=await db.query("SELECT number,type,COALESCE(NULLIF(company,''),party_name) who FROM documents WHERE id=?",[q.params.id]);if(!x)fail('Document not found');await db.query('DELETE FROM documents WHERE id=?',[q.params.id]);s.json({ok:1,msg:`${x.type==='invoice'?'Invoice':'Quotation'} ${x.number} (${x.who}) deleted.`})}));
app.post('/api/documents/:id/convert',auth(...ACC),wrap(async(q,s)=>{const[[d]]=await db.query("SELECT * FROM documents WHERE id=? AND type='quotation'",[q.params.id]);if(!d)return s.status(404).json({error:'Quotation not found'});
 const due=new Date(Date.now()+30*864e5).toISOString().slice(0,10),intra=!d.gstin||String(d.gstin).startsWith('27');
 const o=await buildDoc({...d,number:'',type:'invoice',doc_date:today(),due_date:due,gst_rate:+d.gst_rate||18,intra,items:(d.items||[]).map(i=>({...i,per:i.uom||'NOS'})),meta:{mode:'IMMEDIATE',same:true},terms:'Payment due as per invoice terms.\nGoods/services supplied as agreed.'},q.user.id,true);
 const[r]=await db.query('INSERT INTO documents SET ?',[o]);await db.query("UPDATE documents SET status='converted' WHERE id=?",[d.id]);s.json({id:r.insertId,msg:`Invoice ${o.number} created from quotation ${d.number}.`})}));
app.post('/api/documents/:id/payments',auth(...ACC),wrap(async(q,s)=>{const b=q.body;if(!(+b.amount>0))fail('Enter an amount more than 0');if(!DATE.test(b.paid_on||''))fail('Enter a valid payment date');if(!['Bank transfer','UPI','Cheque','Cash'].includes(b.mode))fail('Choose a payment mode');
 const[[d]]=await db.query('SELECT total,COALESCE((SELECT SUM(amount) FROM payments p WHERE p.document_id=documents.id),0) paid FROM documents WHERE id=? AND type=\'invoice\'',[q.params.id]);if(!d)fail('Invoice not found');if(+b.amount>d.total-d.paid+0.005)fail('Amount is more than the balance due (₹'+r2(d.total-d.paid)+')');
 await db.query('INSERT INTO payments SET ?',[{document_id:q.params.id,amount:+b.amount,mode:b.mode,paid_on:b.paid_on,reference:b.reference||null,created_by:q.user.id}]);s.json({ok:1,msg:`Payment of ₹${(+b.amount).toLocaleString('en-IN')} recorded.`})}));
app.delete('/api/payments/:id',auth(...ADM),wrap(async(q,s)=>{const[[x]]=await db.query('SELECT p.amount,d.number FROM payments p JOIN documents d ON d.id=p.document_id WHERE p.id=?',[q.params.id]);if(!x)fail('Payment not found');await db.query('DELETE FROM payments WHERE id=?',[q.params.id]);s.json({ok:1,msg:`Payment of ₹${(+x.amount).toLocaleString('en-IN')} on invoice ${x.number} removed.`})}));

// ---- staff, attendance, wages
app.delete('/api/staff/:id',auth(...HR),wrap(async(q,s)=>{const[[x]]=await db.query('SELECT name,emp_no FROM staff WHERE id=?',[q.params.id]);if(!x)fail('Employee not found');await db.query('DELETE FROM staff WHERE id=?',[q.params.id]);s.json({ok:1,msg:`Employee ${x.name} (${x.emp_no}) removed.`})}));
app.get('/api/staff',auth(...FLOOR),wrap(async(q,s)=>s.json((await db.query(`SELECT s.* FROM staff s WHERE 1=1 ${scope(q)} ORDER BY s.type,s.name`))[0])));
app.post('/api/staff',auth(...HR),wrap(async(q,s)=>{const b=q.body;vStaff(b);const emp_no=String(b.emp_no||'').trim().toUpperCase()||await nextEmp();
 await db.query('INSERT INTO staff SET ?',[{...staffRow(b),emp_no}]);s.json({ok:1,msg:`${b.name.trim()} added as employee ${emp_no}.`})}));
app.put('/api/staff/:id',auth(...HR),wrap(async(q,s)=>{const b=q.body;vStaff(b);const emp_no=String(b.emp_no||'').trim().toUpperCase()||await nextEmp();
 await db.query('UPDATE staff SET ? WHERE id=?',[{...staffRow(b),emp_no,active:b.active?1:0},q.params.id]);s.json({ok:1,msg:`${b.name.trim()} (${emp_no}) updated.`})}));
const WAGE=['admin','accounts','hr','supervisor','production'],notFuture=d=>DATE.test(d||'')&&d<=today();
const staffIds=async q=>new Set((await db.query(`SELECT s.id FROM staff s WHERE 1=1 ${scope(q)}`))[0].map(x=>x.id));
app.get('/api/attendance',auth(...FLOOR),wrap(async(q,s)=>{if(!DATE.test(q.query.date||''))fail('Choose a valid date');s.json((await db.query(`SELECT s.id,s.emp_no,s.photo,s.position,s.name,s.type,s.pay_type,s.rate,a.status,COALESCE(a.night,0) night,COALESCE(a.ot_hours,0) ot_hours FROM staff s LEFT JOIN attendance a ON a.staff_id=s.id AND a.date=? WHERE s.active=1 ${scope(q)} ORDER BY s.type,s.name`,[q.query.date]))[0])}));
app.post('/api/attendance/mark',auth(...FLOOR),wrap(async(q,s)=>{const{date,staff_id}=q.body,status=q.body.status||null,night=q.body.night?1:0,ot=+q.body.ot_hours||0;
 if(!notFuture(date))fail('You cannot mark attendance for a future date');if(status&&!['P','H','A'].includes(status))fail('Invalid status');if(!(ot>=0&&ot<=24))fail('Overtime must be between 0 and 24 hours');
 if(!(await staffIds(q)).has(+staff_id))fail('You cannot mark this person',403);
 if(!status&&!night&&!ot)await db.query('DELETE FROM attendance WHERE staff_id=? AND date=?',[staff_id,date]);
 else await db.query('INSERT INTO attendance(staff_id,date,status,night,ot_hours,marked_by) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),night=VALUES(night),ot_hours=VALUES(ot_hours),marked_by=VALUES(marked_by)',[staff_id,date,status,night,ot,q.user.id]);s.json({ok:1})}));
app.post('/api/attendance/all-present',auth(...FLOOR),wrap(async(q,s)=>{const{date}=q.body;if(!notFuture(date))fail('You cannot mark attendance for a future date');
 for(const id of await staffIds(q))await db.query("INSERT INTO attendance(staff_id,date,status,marked_by) SELECT id,?,'P',? FROM staff WHERE id=? AND active=1 ON DUPLICATE KEY UPDATE status=COALESCE(attendance.status,'P')",[date,q.user.id,id]);s.json({ok:1})}));
app.get('/api/attendance/range',auth(...FLOOR),wrap(async(q,s)=>{const{from,to}=q.query;if(!DATE.test(from||'')||!DATE.test(to||'')||from>to)fail('Choose a valid date range');if((new Date(to)-new Date(from))/864e5>366)fail('Choose a range of up to one year');
 const staff=(await db.query(`SELECT s.id,s.emp_no,s.name,s.position,s.type,s.pay_type,s.rate FROM staff s WHERE s.active=1 ${scope(q)} ORDER BY s.type,s.name`))[0];
 const records=(await db.query(`SELECT a.staff_id,a.date,a.status,a.night,a.ot_hours FROM attendance a JOIN staff s ON s.id=a.staff_id WHERE a.date BETWEEN ? AND ? ${scope(q)} ORDER BY a.date`,[from,to]))[0];s.json({staff,records})}));
const earn=(st,p,h,n,ot)=>{const d=p+h/2+n/2;return st.pay_type==='daily'?d*st.rate+ot*st.rate/8:Math.min(st.rate,st.rate/26*d)+ot*st.rate/208};
app.get('/api/wages',auth(...WAGE),wrap(async(q,s)=>{const{from,to}=q.query;if(!DATE.test(from||'')||!DATE.test(to||'')||from>to)fail('Choose a valid period');const A=async(sql,p)=>(await db.query(sql,p))[0];
 const list=await A(`SELECT s.id,s.emp_no,s.photo,s.position,s.name,s.type,s.pay_type,s.rate FROM staff s WHERE s.active=1 ${scope(q)} ORDER BY s.type,s.name`);
 const per=await A("SELECT staff_id,SUM(status='P') p,SUM(status='H') h,SUM(status='A') a,SUM(night) n,SUM(ot_hours) ot FROM attendance WHERE date BETWEEN ? AND ? GROUP BY staff_id",[from,to]);
 const all=await A("SELECT staff_id,DATE_FORMAT(date,'%Y-%m') m,SUM(status='P') p,SUM(status='H') h,SUM(night) n,SUM(ot_hours) ot FROM attendance GROUP BY staff_id,m");
 const paid=await A('SELECT staff_id,SUM(amount) v FROM wage_payments GROUP BY staff_id');const pm=Object.fromEntries(per.map(x=>[x.staff_id,x])),pd=Object.fromEntries(paid.map(x=>[x.staff_id,+x.v]));
 s.json(list.map(st=>{const x=pm[st.id]||{},p=+x.p||0,h=+x.h||0,n=+x.n||0,ot=+x.ot||0,et=all.filter(r=>r.staff_id===st.id).reduce((a,r)=>a+earn(st,+r.p,+r.h,+r.n,+r.ot),0);
  return{...st,p,h,a:+x.a||0,n,ot,days:p+h/2+n/2,earned:r2(earn(st,p,h,n,ot)),earned_total:r2(et),paid_total:pd[st.id]||0,balance:r2(et-(pd[st.id]||0))}}))}));
app.delete('/api/wage-payments/:id',auth(...ADM),wrap(async(q,s)=>{const[[x]]=await db.query('SELECT w.amount,s.name FROM wage_payments w JOIN staff s ON s.id=w.staff_id WHERE w.id=?',[q.params.id]);if(!x)fail('Entry not found');await db.query('DELETE FROM wage_payments WHERE id=?',[q.params.id]);s.json({ok:1,msg:`Payment of ₹${(+x.amount).toLocaleString('en-IN')} to ${x.name} deleted.`})}));
app.get('/api/wage-payments',auth(...WAGE),wrap(async(q,s)=>s.json((await db.query(`SELECT w.*,s.name FROM wage_payments w JOIN staff s ON s.id=w.staff_id WHERE 1=1 ${scope(q)} ORDER BY w.paid_on DESC,w.id DESC LIMIT 60`))[0])));
app.post('/api/wage-payments',auth(...FLOOR,'accounts'),wrap(async(q,s)=>{const b=q.body;const[[st]]=await db.query('SELECT type FROM staff WHERE id=?',[b.staff_id]);
 if(!st||(q.user.role==='supervisor'&&st.type!=='factory'))return s.status(403).json({error:'Not allowed for this person'});if(!(+b.amount>0))fail('Enter an amount more than 0');if(!DATE.test(b.paid_on||'')||!['advance','salary'].includes(b.kind))fail('Check the month, date and payment type');
 await db.query('INSERT INTO wage_payments SET ?',[{staff_id:b.staff_id,amount:+b.amount,kind:b.kind,pay_month:b.paid_on.slice(0,7),paid_on:b.paid_on,note:b.note||null,created_by:q.user.id}]);s.json({ok:1,msg:`${b.kind==='advance'?'Advance':'Wage'} of ₹${(+b.amount).toLocaleString('en-IN')} recorded.`})}));

// ---- enquiries (public form + internal list)
app.post('/api/public/enquiry',wrap(async(q,s)=>{const b=q.body;if((b.name||'').trim().length<2)fail('Please enter your name');vContact(b,true);if((b.message||'').trim().length<10)fail('Please describe your requirement (at least 10 characters)');
 await db.query('INSERT INTO enquiries SET ?',[{name:b.name,company:b.company||null,phone:b.phone,email:b.email||null,message:b.message}]);s.json({ok:1})}));
app.get('/api/enquiries',auth(...ACC),wrap(async(q,s)=>s.json((await db.query('SELECT * FROM enquiries ORDER BY id DESC'))[0])));
app.put('/api/enquiries/:id',auth(...ACC),wrap(async(q,s)=>{if(!['new','contacted','closed'].includes(q.body.status))fail('Invalid status');await db.query('UPDATE enquiries SET status=? WHERE id=?',[q.body.status,q.params.id]);s.json({ok:1,msg:`Enquiry marked as ${q.body.status}.`})}));

require('./features')(app,{db,auth,wrap,fail,today,GST,DATE,remember});
require('./indiamart')(app,{db,auth,wrap});
require('./iris')(app,{auth,wrap});

module.exports=app;
// local development: node backend/server.js
if(require.main===module)app.listen(E.PORT||4000,()=>console.log('API on http://localhost:'+(E.PORT||4000)));
