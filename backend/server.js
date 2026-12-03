require('dotenv').config();
const express=require('express'),cors=require('cors'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken');
const db=require('./pg-compat');
const app=express();app.use(cors(),express.json());
const PARTIES_TABLE="CREATE TABLE IF NOT EXISTS parties(id INT AUTO_INCREMENT PRIMARY KEY,name VARCHAR(150) NOT NULL,type ENUM('customer','supplier','both') NOT NULL DEFAULT 'customer',contact VARCHAR(120) NULL,phone VARCHAR(20) NULL,email VARCHAR(150) NULL,address VARCHAR(255) NULL,gstin VARCHAR(20) NULL,credit_days INT NOT NULL DEFAULT 30,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,INDEX idx_parties_name(name),INDEX idx_parties_type(type)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";
const MATERIAL_TABLE='CREATE TABLE IF NOT EXISTS raw_materials(id INT AUTO_INCREMENT PRIMARY KEY,purchase_date DATE,material_name VARCHAR(120),material_type VARCHAR(40),supplier VARCHAR(150),bill_no VARCHAR(50),quantity_kg DECIMAL(12,3),rate_per_kg DECIMAL(10,2),total_amount DECIMAL(12,2),created_by INT,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)';
const USAGE_TABLE='CREATE TABLE IF NOT EXISTS raw_material_usage(id INT AUTO_INCREMENT PRIMARY KEY,usage_date DATE,material_name VARCHAR(120),material_type VARCHAR(40),quantity_kg DECIMAL(12,3),used_for VARCHAR(150),created_by INT,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)';
const PS_SQL="SELECT COALESCE(SUM(LEAST(COALESCE(p.paid,0),d.total)),0) paid,COALESCE(SUM(IF(d.due_date IS NULL OR d.due_date>=CURDATE(),d.total-LEAST(COALESCE(p.paid,0),d.total),0)),0) pending,COALESCE(SUM(IF(d.due_date<CURDATE(),d.total-LEAST(COALESCE(p.paid,0),d.total),0)),0) overdue FROM documents d LEFT JOIN(SELECT document_id,SUM(amount) paid FROM payments GROUP BY document_id)p ON p.document_id=d.id WHERE d.type='invoice'";
const E=process.env,SECRET=E.JWT_SECRET;
const wrap=f=>(q,s)=>f(q,s).catch(e=>{const dup=e.code==='ER_DUP_ENTRY'||e.code==='23505';if(!e.status&&!dup)console.error(e);s.status(e.status||(dup?400:500)).json({error:dup?'This already exists (duplicate)':e.status?e.message:'Server error: '+e.message})});
const fail=m=>{const e=new Error(m);e.status=400;throw e};
const PHONE=/^[6-9]\d{9}$/,MAIL=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,GST=/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,DATE=/^\d{4}-\d{2}-\d{2}$/,MONTH=/^\d{4}-\d{2}$/;
const ROLES=['admin','accounts','hr','supervisor','production'],MAT_TYPES=['Mild Steel','Stainless Steel','Aluminium','Copper','Brass','Cast Iron','Plastic / PVC','Cable / Wire','Electrical parts','Other'];
const vContact=(b,req)=>{if(req&&!b.phone)fail('Mobile number is required');if(b.phone&&!PHONE.test(b.phone))fail('Mobile number must be 10 digits');if(b.email&&!MAIL.test(b.email))fail('Enter a valid email address, like name@company.com')};
const vStaff=b=>{if((b.name||'').trim().length<2)fail('Enter the person’s name');vContact({phone:b.phone},false);if(!['office','factory'].includes(b.type))fail('Choose office or factory');if(!['daily','monthly'].includes(b.pay_type))fail('Choose how this person is paid');if(!(+b.rate>0))fail('Pay rate must be more than 0')};
const auth=(...roles)=>(q,s,n)=>{try{q.user=jwt.verify((q.headers.authorization||'').slice(7),SECRET);if(roles.length&&!roles.includes(q.user.role))return s.status(403).json({error:'You do not have access to this'});n()}catch{s.status(401).json({error:'Please log in again'})}};
const ADM=['admin'],ACC=['admin','accounts'],HR=['admin','hr'],FLOOR=['admin','hr','supervisor','production'];
const scope=q=>['supervisor','production'].includes(q.user.role)?"AND s.type='factory'":'';
const r2=x=>Math.round(x*100)/100,r3=x=>Math.round(x*1000)/1000;
const stockOf=async()=>{const[stock]=await db.query("SELECT pu.material_name,pu.material_type,pu.kg purchased,pu.amount,COALESCE(us.kg,0) used FROM (SELECT material_name,material_type,SUM(quantity_kg) kg,SUM(total_amount) amount FROM raw_materials GROUP BY material_name,material_type) pu LEFT JOIN (SELECT material_name,material_type,SUM(quantity_kg) kg FROM raw_material_usage GROUP BY material_name,material_type) us ON us.material_name=pu.material_name AND us.material_type=pu.material_type ORDER BY pu.material_type,pu.material_name");
 stock.forEach(x=>{x.remaining=r3(x.purchased-x.used);x.value=r2(x.purchased?x.remaining*x.amount/x.purchased:0)});const t=k=>r3(stock.reduce((a,x)=>a+x[k],0));
 return{stock,totals:{purchased:t('purchased'),used:t('used'),remaining:t('remaining'),value:r2(stock.reduce((a,x)=>a+x.value,0))}}};
const calc=(items,discount,shipping,rate,intra)=>{const subtotal=items.reduce((a,i)=>a+i.qty*i.price,0);const taxable=subtotal-discount+shipping,gst=taxable*rate/100;
 return{subtotal:r2(subtotal),cgst:intra?r2(gst/2):0,sgst:intra?r2(gst/2):0,igst:intra?0:r2(gst),total:r2(taxable+gst)}};
const fy=d=>{const y=+d.slice(0,4),a=+d.slice(5,7)>=4?y:y-1;return`${String(a).slice(2)}-${String(a+1).slice(2)}`};
const nextNo=async(type,date)=>{const base=`${type==='invoice'?'INV':'QT'}/${fy(date)}/`;const[[{n}]]=await db.query('SELECT COUNT(*) n FROM documents WHERE number LIKE ?',[base+'%']);return base+String(Number(n)+1).padStart(3,'0')};
const DOC_FIELDS=['party_name','company','address','phone','email','gstin','subject','terms'];
const buildDoc=async(b,uid,loose)=>{
 if(!loose){if((b.party_name||'').trim().length<2)fail('Customer contact name is required');vContact(b,false);b.gstin=String(b.gstin||'').toUpperCase().trim();if(b.gstin&&!GST.test(b.gstin))fail('GSTIN must be 15 characters, like 27ABBFV0316Q1ZW');if(b.type==='quotation'&&!(b.subject||'').trim())fail('Subject is required')}
 if(!['quotation','invoice'].includes(b.type))fail('Invalid document type');if(!DATE.test(b.doc_date||''))fail('Enter a valid date');if(b.due_date&&b.due_date<b.doc_date)fail('Due / valid-until date cannot be before the document date');
 const items=(b.items||[]).filter(i=>String(i.description||'').trim()).map(i=>({...i,description:String(i.description).trim(),qty:+i.qty,price:+i.price}));
 if(!items.length)fail('Add at least one item');if(items.some(i=>!(i.qty>0)))fail('Quantity must be more than 0 for every item');if(items.some(i=>!(i.price>=0)))fail('Enter a valid price for every item');
 const disc=+b.discount||0,ship=+b.shipping||0,rate=Number(b.gst_rate??18),intra=b.intra?1:0;
 if(disc<0||ship<0)fail('Discount and shipping cannot be negative');if(!(rate>=0&&rate<=28))fail('GST rate must be between 0 and 28');if(disc>items.reduce((a,i)=>a+i.qty*i.price,0))fail('Discount cannot be more than the subtotal');
 const o={type:b.type,number:await nextNo(b.type,b.doc_date),doc_date:b.doc_date,due_date:b.due_date||null,items:JSON.stringify(items),discount:disc,shipping:ship,gst_rate:rate,intra,...calc(items,disc,ship,rate,intra),created_by:uid};
 DOC_FIELDS.forEach(k=>o[k]=b[k]||null);return o};

// ---- auth & users
app.post('/api/login',wrap(async(q,s)=>{const[[u]]=await db.query('SELECT * FROM users WHERE username=? AND active=1',[q.body.username]);
 if(!u||!bcrypt.compareSync(q.body.password||'',u.password_hash))return s.status(400).json({error:'Wrong username or password'});
 const user={id:u.id,name:u.name,role:u.role};s.json({token:jwt.sign(user,SECRET,{expiresIn:'12h'}),user})}));
app.get('/api/users',auth(...ADM),wrap(async(q,s)=>s.json((await db.query('SELECT id,name,username,role,active FROM users ORDER BY id'))[0])));
app.post('/api/users',auth(...ADM),wrap(async(q,s)=>{const b=q.body;if((b.name||'').trim().length<2)fail('Enter the full name');if(!/^[A-Za-z0-9_.]{3,30}$/.test(b.username||''))fail('Username: 3–30 letters, numbers, dot or underscore (no spaces)');if((b.password||'').length<6)fail('Password must be at least 6 characters');if(!ROLES.includes(b.role))fail('Choose a post');
 await db.query('INSERT INTO users SET ?',[{name:b.name.trim(),username:b.username,role:b.role,password_hash:bcrypt.hashSync(b.password,10)}]);s.json({ok:1})}));
app.put('/api/users/:id',auth(...ADM),wrap(async(q,s)=>{const b=q.body;if(b.password)await db.query('UPDATE users SET password_hash=? WHERE id=?',[bcrypt.hashSync(b.password,10),q.params.id]);
 if(b.active!==undefined&&+q.params.id!==q.user.id)await db.query('UPDATE users SET active=? WHERE id=?',[b.active?1:0,q.params.id]);s.json({ok:1})}));

app.delete('/api/users/:id',auth(...ADM),wrap(async(q,s)=>{if(+q.params.id===q.user.id)fail('You cannot remove your own login');const[[u]]=await db.query('SELECT role FROM users WHERE id=?',[q.params.id]);if(!u)fail('Login not found');
 if(u.role==='admin'){const[[{n}]]=await db.query("SELECT COUNT(*) n FROM users WHERE role='admin' AND active=1");if(n<2)fail('At least one admin login must remain')}await db.query('DELETE FROM users WHERE id=?',[q.params.id]);s.json({ok:1})}));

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
  (SELECT COUNT(*) FROM raw_materials m WHERE m.supplier=p.name) purchases
  FROM parties p ORDER BY p.name ASC,p.id DESC`);
 s.json(rows);
}));
app.post('/api/parties',auth(...ACC),wrap(async(q,s)=>{
 const party=partyInput(q.body||{});const [[dupe]]=await db.query('SELECT id FROM parties WHERE LOWER(name)=LOWER(?) LIMIT 1',[party.name]);if(dupe)fail('A party with this name already exists');const [r]=await db.query('INSERT INTO parties SET ?',[party]);
 const [[saved]]=await db.query('SELECT * FROM parties WHERE id=?',[r.insertId]);s.status(201).json(saved);
}));
app.put('/api/parties/:id',auth(...ACC),wrap(async(q,s)=>{
 const party=partyInput(q.body||{});const [[dupe]]=await db.query('SELECT id FROM parties WHERE LOWER(name)=LOWER(?) AND id<>? LIMIT 1',[party.name,q.params.id]);if(dupe)fail('A party with this name already exists');const [r]=await db.query('UPDATE parties SET ? WHERE id=?',[party,q.params.id]);
 if(!r.affectedRows)return s.status(404).json({error:'Party not found'});
 const [[saved]]=await db.query('SELECT * FROM parties WHERE id=?',[q.params.id]);s.json(saved);
}));
app.delete('/api/parties/:id',auth(...ACC),wrap(async(q,s)=>{
 const [r]=await db.query('DELETE FROM parties WHERE id=?',[q.params.id]);if(!r.affectedRows)return s.status(404).json({error:'Party not found'});s.json({ok:1});
}));

// ---- dashboard (owner view)
app.get('/api/dashboard',auth(...ACC),wrap(async(q,s)=>{const Q=async(sql,p)=>(await db.query(sql,p))[0];const M="DATE_FORMAT(DATE_SUB(CURDATE(),INTERVAL 11 MONTH),'%Y-%m-01')";
 const[[t]]=await db.query("SELECT COALESCE(SUM(total),0) billed FROM documents WHERE type='invoice'");const[[r]]=await db.query('SELECT COALESCE(SUM(amount),0) received FROM payments');
 const[[mr]]=await db.query("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE DATE_FORMAT(paid_on,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')");
 const[[w]]=await db.query("SELECT COALESCE(SUM(amount),0) v FROM wage_payments WHERE DATE_FORMAT(paid_on,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')");
 const[[en]]=await db.query("SELECT COUNT(*) v FROM enquiries WHERE status='new'");const[[oq]]=await db.query("SELECT COUNT(*) v FROM documents WHERE type='quotation' AND status='open'");
 const[[mm]]=await db.query("SELECT COALESCE(SUM(quantity_kg),0) kg,COALESCE(SUM(total_amount),0) amount FROM raw_materials WHERE DATE_FORMAT(purchase_date,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')");
 const[[ps]]=await db.query(PS_SQL);
 s.json({payment_status:ps,materials_stock:(await stockOf()).totals,materials_month:mm,materials_types:await Q("SELECT material_type,SUM(quantity_kg) kg,SUM(total_amount) amount FROM raw_materials WHERE DATE_FORMAT(purchase_date,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m') GROUP BY material_type ORDER BY amount DESC LIMIT 5"),billed:t.billed,received:r.received,outstanding:r2(t.billed-r.received),month_received:mr.v,wages_month:w.v,new_enquiries:en.v,open_quotes:oq.v,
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
 attendance:['Attendance today',[['Name','name'],['Place','place'],['Status','status'],['Night shift','night'],['Overtime hrs','ot_hours']],"SELECT s.id,s.name,IF(s.type='office','Office','Factory') place,CASE a.status WHEN 'P' THEN 'Present' WHEN 'H' THEN 'Half day' WHEN 'A' THEN 'Absent' ELSE 'Not marked' END status,IF(a.night,'Yes','') night,COALESCE(a.ot_hours,0) ot_hours FROM staff s LEFT JOIN attendance a ON a.staff_id=s.id AND a.date=CURDATE() WHERE s.active=1 ORDER BY s.type,s.name",null],
 enquiries:['New enquiries',[['Date','created_at','date'],['Name','name'],['Company','company'],['Mobile','phone'],['Message','message']],"SELECT id,created_at,name,company,phone,message FROM enquiries WHERE status='new' ORDER BY id DESC",null],
 quotes:['Open quotations',[['Quotation','number','doc'],['Date','doc_date','date'],['Valid until','due_date','date'],['Customer','customer'],['Total','total','money']],`SELECT d.id,d.number,d.doc_date,d.due_date,${CU} customer,d.total FROM documents d WHERE d.type='quotation' AND d.status='open' ORDER BY d.id DESC`,'total'],
 materials:['Raw material bought this month',[['Date','purchase_date','date'],['Material','material_name'],['Type','material_type'],['Supplier','supplier'],['Kg','quantity_kg','kg'],['Amount','total_amount','money']],"SELECT id,purchase_date,material_name,material_type,supplier,quantity_kg,total_amount FROM raw_materials WHERE DATE_FORMAT(purchase_date,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m') ORDER BY purchase_date DESC,id DESC",'total_amount']};
app.get('/api/details/:kind',auth(...ACC),wrap(async(q,s)=>{const d=DET[q.params.kind];if(!d)fail('Unknown report',404);const[rows]=await db.query(d[2]);const money=!!d[3]&&d[1].find(c=>c[1]===d[3])[2]==='money';
 s.json({title:d[0],cols:d[1],rows,total:d[3]?{label:'Total',value:r2(rows.reduce((a,r)=>a+(+r[d[3]]||0),0)),money}:{label:'People / records',value:rows.length}})}));

// ---- quotations & invoices
app.get('/api/documents',auth(...ACC),wrap(async(q,s)=>s.json((await db.query('SELECT d.*,COALESCE((SELECT SUM(amount) FROM payments p WHERE p.document_id=d.id),0) paid FROM documents d WHERE type=? ORDER BY id DESC',[q.query.type]))[0])));
app.get('/api/documents/:id',auth(...ACC),wrap(async(q,s)=>{const[[d]]=await db.query('SELECT * FROM documents WHERE id=?',[q.params.id]);if(!d)return s.status(404).json({error:'Not found'});
 d.payments=(await db.query('SELECT * FROM payments WHERE document_id=? ORDER BY paid_on',[d.id]))[0];s.json(d)}));
app.post('/api/documents',auth(...ACC),wrap(async(q,s)=>{const o=await buildDoc(q.body,q.user.id);const[r]=await db.query('INSERT INTO documents SET ?',[o]);s.json({id:r.insertId,number:o.number})}));
app.delete('/api/documents/:id',auth(...ADM),wrap(async(q,s)=>{await db.query('DELETE FROM documents WHERE id=?',[q.params.id]);s.json({ok:1})}));
app.post('/api/documents/:id/convert',auth(...ACC),wrap(async(q,s)=>{const[[d]]=await db.query("SELECT * FROM documents WHERE id=? AND type='quotation'",[q.params.id]);if(!d)return s.status(404).json({error:'Quotation not found'});
 const today=new Date().toISOString().slice(0,10),due=new Date(Date.now()+30*864e5).toISOString().slice(0,10);
 const o=await buildDoc({...d,type:'invoice',doc_date:today,due_date:due,terms:'Payment due as per invoice terms.\nGoods/services supplied as agreed.'},q.user.id,true);
 const[r]=await db.query('INSERT INTO documents SET ?',[o]);await db.query("UPDATE documents SET status='converted' WHERE id=?",[d.id]);s.json({id:r.insertId})}));
app.post('/api/documents/:id/payments',auth(...ACC),wrap(async(q,s)=>{const b=q.body;if(!(+b.amount>0))fail('Enter an amount more than 0');if(!DATE.test(b.paid_on||''))fail('Enter a valid payment date');if(!['Bank transfer','UPI','Cheque','Cash'].includes(b.mode))fail('Choose a payment mode');
 const[[d]]=await db.query('SELECT total,COALESCE((SELECT SUM(amount) FROM payments p WHERE p.document_id=documents.id),0) paid FROM documents WHERE id=? AND type=\'invoice\'',[q.params.id]);if(!d)fail('Invoice not found');if(+b.amount>d.total-d.paid+0.005)fail('Amount is more than the balance due (₹'+r2(d.total-d.paid)+')');
 await db.query('INSERT INTO payments SET ?',[{document_id:q.params.id,amount:+b.amount,mode:b.mode,paid_on:b.paid_on,reference:b.reference||null,created_by:q.user.id}]);s.json({ok:1})}));
app.delete('/api/payments/:id',auth(...ADM),wrap(async(q,s)=>{await db.query('DELETE FROM payments WHERE id=?',[q.params.id]);s.json({ok:1})}));

// ---- staff, attendance, wages
app.delete('/api/staff/:id',auth(...HR),wrap(async(q,s)=>{await db.query('DELETE FROM staff WHERE id=?',[q.params.id]);s.json({ok:1})}));
app.get('/api/staff',auth(...FLOOR),wrap(async(q,s)=>s.json((await db.query(`SELECT s.* FROM staff s WHERE 1=1 ${scope(q)} ORDER BY s.type,s.name`))[0])));
app.post('/api/staff',auth(...HR),wrap(async(q,s)=>{const b=q.body;vStaff(b);await db.query('INSERT INTO staff SET ?',[{name:b.name,phone:b.phone||null,type:b.type,pay_type:b.pay_type,rate:+b.rate||0}]);s.json({ok:1})}));
app.put('/api/staff/:id',auth(...HR),wrap(async(q,s)=>{const b=q.body;vStaff(b);await db.query('UPDATE staff SET name=?,phone=?,type=?,pay_type=?,rate=?,active=? WHERE id=?',[b.name,b.phone,b.type,b.pay_type,+b.rate,b.active?1:0,q.params.id]);s.json({ok:1})}));
const WAGE=['admin','accounts','hr','supervisor','production'],notFuture=d=>DATE.test(d||'')&&d<=new Date().toISOString().slice(0,10);
const staffIds=async q=>new Set((await db.query(`SELECT s.id FROM staff s WHERE 1=1 ${scope(q)}`))[0].map(x=>x.id));
app.get('/api/attendance',auth(...FLOOR),wrap(async(q,s)=>{if(!DATE.test(q.query.date||''))fail('Choose a valid date');s.json((await db.query(`SELECT s.id,s.name,s.type,s.pay_type,s.rate,a.status,COALESCE(a.night,0) night,COALESCE(a.ot_hours,0) ot_hours FROM staff s LEFT JOIN attendance a ON a.staff_id=s.id AND a.date=? WHERE s.active=1 ${scope(q)} ORDER BY s.type,s.name`,[q.query.date]))[0])}));
app.post('/api/attendance/mark',auth(...FLOOR),wrap(async(q,s)=>{const{date,staff_id}=q.body,status=q.body.status||null,night=q.body.night?1:0,ot=+q.body.ot_hours||0;
 if(!notFuture(date))fail('You cannot mark attendance for a future date');if(status&&!['P','H','A'].includes(status))fail('Invalid status');if(!(ot>=0&&ot<=24))fail('Overtime must be between 0 and 24 hours');
 if(!(await staffIds(q)).has(+staff_id))fail('You cannot mark this person',403);
 if(!status&&!night&&!ot)await db.query('DELETE FROM attendance WHERE staff_id=? AND date=?',[staff_id,date]);
 else await db.query('INSERT INTO attendance(staff_id,date,status,night,ot_hours,marked_by) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),night=VALUES(night),ot_hours=VALUES(ot_hours),marked_by=VALUES(marked_by)',[staff_id,date,status,night,ot,q.user.id]);s.json({ok:1})}));
app.post('/api/attendance/all-present',auth(...FLOOR),wrap(async(q,s)=>{const{date}=q.body;if(!notFuture(date))fail('You cannot mark attendance for a future date');
 for(const id of await staffIds(q))await db.query("INSERT INTO attendance(staff_id,date,status,marked_by) SELECT id,?,'P',? FROM staff WHERE id=? AND active=1 ON DUPLICATE KEY UPDATE status=COALESCE(attendance.status,'P')",[date,q.user.id,id]);s.json({ok:1})}));
app.get('/api/attendance/range',auth(...FLOOR),wrap(async(q,s)=>{const{from,to}=q.query;if(!DATE.test(from||'')||!DATE.test(to||'')||from>to)fail('Choose a valid date range');if((new Date(to)-new Date(from))/864e5>366)fail('Choose a range of up to one year');
 const staff=(await db.query(`SELECT s.id,s.name,s.type,s.pay_type,s.rate FROM staff s WHERE s.active=1 ${scope(q)} ORDER BY s.type,s.name`))[0];
 const records=(await db.query(`SELECT a.staff_id,a.date,a.status,a.night,a.ot_hours FROM attendance a JOIN staff s ON s.id=a.staff_id WHERE a.date BETWEEN ? AND ? ${scope(q)} ORDER BY a.date`,[from,to]))[0];s.json({staff,records})}));
const earn=(st,p,h,n,ot)=>{const d=p+h/2+n/2;return st.pay_type==='daily'?d*st.rate+ot*st.rate/8:Math.min(st.rate,st.rate/26*d)+ot*st.rate/208};
app.get('/api/wages',auth(...WAGE),wrap(async(q,s)=>{const{from,to}=q.query;if(!DATE.test(from||'')||!DATE.test(to||'')||from>to)fail('Choose a valid period');const A=async(sql,p)=>(await db.query(sql,p))[0];
 const list=await A(`SELECT s.id,s.name,s.type,s.pay_type,s.rate FROM staff s WHERE s.active=1 ${scope(q)} ORDER BY s.type,s.name`);
 const per=await A("SELECT staff_id,SUM(status='P') p,SUM(status='H') h,SUM(status='A') a,SUM(night) n,SUM(ot_hours) ot FROM attendance WHERE date BETWEEN ? AND ? GROUP BY staff_id",[from,to]);
 const all=await A("SELECT staff_id,DATE_FORMAT(date,'%Y-%m') m,SUM(status='P') p,SUM(status='H') h,SUM(night) n,SUM(ot_hours) ot FROM attendance GROUP BY staff_id,m");
 const paid=await A('SELECT staff_id,SUM(amount) v FROM wage_payments GROUP BY staff_id');const pm=Object.fromEntries(per.map(x=>[x.staff_id,x])),pd=Object.fromEntries(paid.map(x=>[x.staff_id,+x.v]));
 s.json(list.map(st=>{const x=pm[st.id]||{},p=+x.p||0,h=+x.h||0,n=+x.n||0,ot=+x.ot||0,et=all.filter(r=>r.staff_id===st.id).reduce((a,r)=>a+earn(st,+r.p,+r.h,+r.n,+r.ot),0);
  return{...st,p,h,a:+x.a||0,n,ot,days:p+h/2+n/2,earned:r2(earn(st,p,h,n,ot)),earned_total:r2(et),paid_total:pd[st.id]||0,balance:r2(et-(pd[st.id]||0))}}))}));
app.delete('/api/wage-payments/:id',auth(...ADM),wrap(async(q,s)=>{await db.query('DELETE FROM wage_payments WHERE id=?',[q.params.id]);s.json({ok:1})}));
app.get('/api/wage-payments',auth(...WAGE),wrap(async(q,s)=>s.json((await db.query(`SELECT w.*,s.name FROM wage_payments w JOIN staff s ON s.id=w.staff_id WHERE 1=1 ${scope(q)} ORDER BY w.paid_on DESC,w.id DESC LIMIT 60`))[0])));
app.post('/api/wage-payments',auth(...FLOOR,'accounts'),wrap(async(q,s)=>{const b=q.body;const[[st]]=await db.query('SELECT type FROM staff WHERE id=?',[b.staff_id]);
 if(!st||(q.user.role==='supervisor'&&st.type!=='factory'))return s.status(403).json({error:'Not allowed for this person'});if(!(+b.amount>0))fail('Enter an amount more than 0');if(!DATE.test(b.paid_on||'')||!['advance','salary'].includes(b.kind))fail('Check the month, date and payment type');
 await db.query('INSERT INTO wage_payments SET ?',[{staff_id:b.staff_id,amount:+b.amount,kind:b.kind,pay_month:b.paid_on.slice(0,7),paid_on:b.paid_on,note:b.note||null,created_by:q.user.id}]);s.json({ok:1})}));

// ---- enquiries (public form + internal list)
app.post('/api/public/enquiry',wrap(async(q,s)=>{const b=q.body;if((b.name||'').trim().length<2)fail('Please enter your name');vContact(b,true);if((b.message||'').trim().length<10)fail('Please describe your requirement (at least 10 characters)');
 await db.query('INSERT INTO enquiries SET ?',[{name:b.name,company:b.company||null,phone:b.phone,email:b.email||null,message:b.message}]);s.json({ok:1})}));
app.get('/api/enquiries',auth(...ACC),wrap(async(q,s)=>s.json((await db.query('SELECT * FROM enquiries ORDER BY id DESC'))[0])));
app.put('/api/enquiries/:id',auth(...ACC),wrap(async(q,s)=>{if(!['new','contacted','closed'].includes(q.body.status))fail('Invalid status');await db.query('UPDATE enquiries SET status=? WHERE id=?',[q.body.status,q.params.id]);s.json({ok:1})}));

// ---- raw material purchases
app.get('/api/materials',auth(...ADM,'accounts','production'),wrap(async(q,s)=>{const m=MONTH.test(q.query.month||'')?q.query.month:null,P=m?[m]:[],W=c=>m?`WHERE DATE_FORMAT(${c},'%Y-%m')=?`:'',MS="DATE_FORMAT(DATE_SUB(CURDATE(),INTERVAL 5 MONTH),'%Y-%m-01')";
 const[rows]=await db.query(`SELECT * FROM raw_materials ${W('purchase_date')} ORDER BY purchase_date DESC,id DESC`,P),[usage]=await db.query(`SELECT * FROM raw_material_usage ${W('usage_date')} ORDER BY usage_date DESC,id DESC`,P);
 const[by_type]=await db.query(`SELECT material_type,SUM(quantity_kg) kg,SUM(total_amount) amount,COUNT(*) entries FROM raw_materials ${W('purchase_date')} GROUP BY material_type ORDER BY amount DESC`,P);
 const[mp]=await db.query(`SELECT DATE_FORMAT(purchase_date,'%Y-%m') m,SUM(quantity_kg) v FROM raw_materials WHERE purchase_date>=${MS} GROUP BY m`),[mu]=await db.query(`SELECT DATE_FORMAT(usage_date,'%Y-%m') m,SUM(quantity_kg) v FROM raw_material_usage WHERE usage_date>=${MS} GROUP BY m`);
 s.json({rows,usage,by_type,kg:r3(rows.reduce((a,r)=>a+r.quantity_kg,0)),amount:r2(rows.reduce((a,r)=>a+r.total_amount,0)),used_kg:r3(usage.reduce((a,r)=>a+r.quantity_kg,0)),...await stockOf(),monthly_purchased:mp,monthly_used:mu})}));
app.post('/api/materials/usage',auth(...ADM,'production'),wrap(async(q,s)=>{const b=q.body;if(!notFuture(b.usage_date))fail('Enter a valid usage date (not in the future)');if(!MAT_TYPES.includes(b.material_type)||!(b.material_name||'').trim())fail('Choose the material');if(!(+b.quantity_kg>0))fail('Quantity (kg) must be more than 0');
 const[[p]]=await db.query('SELECT COALESCE(SUM(quantity_kg),0) v FROM raw_materials WHERE material_name=? AND material_type=?',[b.material_name,b.material_type]),[[u]]=await db.query('SELECT COALESCE(SUM(quantity_kg),0) v FROM raw_material_usage WHERE material_name=? AND material_type=?',[b.material_name,b.material_type]);
 const rem=r3(p.v-u.v);if(!p.v)fail('This material has not been purchased yet');if(+b.quantity_kg>rem+0.0005)fail(`Only ${rem} kg is available in stock`);
 await db.query('INSERT INTO raw_material_usage SET ?',[{usage_date:b.usage_date,material_name:b.material_name,material_type:b.material_type,quantity_kg:+b.quantity_kg,used_for:(b.used_for||'').trim()||null,created_by:q.user.id}]);s.json({ok:1})}));
app.delete('/api/materials/usage/:id',auth(...ADM),wrap(async(q,s)=>{await db.query('DELETE FROM raw_material_usage WHERE id=?',[q.params.id]);s.json({ok:1})}));
app.post('/api/materials',auth(...ADM,'production'),wrap(async(q,s)=>{const b=q.body;if(!DATE.test(b.purchase_date||'')||b.purchase_date>new Date().toISOString().slice(0,10))fail('Enter a valid purchase date (not in the future)');
 if((b.material_name||'').trim().length<2)fail('Enter the material name');if(!MAT_TYPES.includes(b.material_type))fail('Choose the material type');if((b.supplier||'').trim().length<2)fail('Enter the supplier name');
 if(!(+b.quantity_kg>0))fail('Quantity (kg) must be more than 0');if(!(+b.rate_per_kg>0))fail('Rate per kg must be more than 0');
 await db.query('INSERT INTO raw_materials SET ?',[{purchase_date:b.purchase_date,material_name:b.material_name.trim(),material_type:b.material_type,supplier:b.supplier.trim(),bill_no:b.bill_no||null,quantity_kg:+b.quantity_kg,rate_per_kg:+b.rate_per_kg,total_amount:r2(b.quantity_kg*b.rate_per_kg),created_by:q.user.id}]);s.json({ok:1})}));
app.delete('/api/materials/:id',auth(...ADM),wrap(async(q,s)=>{await db.query('DELETE FROM raw_materials WHERE id=?',[q.params.id]);s.json({ok:1})}));


module.exports=app;
