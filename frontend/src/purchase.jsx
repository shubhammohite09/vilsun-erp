import{useState}from'react';import{Link,useNavigate,useParams,useLocation}from'react-router-dom';
import{api,inr,today,dmy}from'./lib.js';import{Card,Err,Field,useLoad,AB}from'./ui.jsx';import{ask,notify,toUpload,FileView,done}from'./ui_extra.jsx';
import{GstinInput}from'./gst.jsx';import{Suggest}from'./suggest.jsx';import{UOMS,CATEGORIES}from'./defaults.js';import{createWorker}from'tesseract.js';

const r2=x=>Math.round(x*100)/100;
function parseBillText(text){
 const lines=text.split(/\r?\n/).map(x=>x.replace(/[|¦]/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
 const upper=text.toUpperCase();
 const gstins=[...new Set(upper.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g)||[])];
 const gstin=gstins[0]||'';
 const findDate=value=>{
  const m=String(value||'').match(/\b(\d{1,2})[\s./-]+(\d{1,2})[\s./-]+(\d{2,4})\b|\b(20\d{2})-(\d{1,2})-(\d{1,2})\b|\b(\d{1,2})[-\s]+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[-\s,]+(\d{2,4})\b/i);
  if(!m)return '';
  let y,mo,d;
  if(m[4]){y=+m[4];mo=+m[5];d=+m[6]}
  else if(m[7]){d=+m[7];mo=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[8].slice(0,3).toLowerCase())+1;y=+m[9]}
  else{d=+m[1];mo=+m[2];y=+m[3]}
  if(y<100)y+=2000;
  const dt=new Date(y,mo-1,d);
  return mo>=1&&mo<=12&&dt.getFullYear()===y&&dt.getMonth()===mo-1&&dt.getDate()===d?String(y)+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0'):'';
 };
 // Tally invoices often put "Invoice No." and "Dated" in adjacent table cells.
 const invoiceLine=lines.find(x=>/invoice\s*(?:no\.?|number|#)/i.test(x))||'';
 let bill_no='';
 const noMatch=invoiceLine.match(/invoice\s*(?:no\.?|number|#)\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\/_.-]{2,30})/i);
 if(noMatch)bill_no=noMatch[1].replace(/[.,:]$/,'');
 if(!bill_no){
  const m=text.match(/(?:invoice|bill)\s*(?:no\.?|number|#)\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\/_.-]{2,30})/i);
  if(m)bill_no=m[1].replace(/[.,:]$/,'');
 }
 let bill_date='';
 // Prefer the invoice's own "Dated" field; acknowledgement date is metadata, not bill date.
 const dateCandidates=lines.filter(x=>/\b(?:invoice\s*date|bill\s*date|dated)\b/i.test(x)&&!/ack\s*date/i.test(x));
 for(const x of dateCandidates){bill_date=findDate(x);if(bill_date)break}
 if(!bill_date){for(const x of lines){if(!/ack\s*date/i.test(x)&&/\b\d{1,2}[-\s]+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)/i.test(x)){bill_date=findDate(x);if(bill_date)break}}}
 // Supplier is the issuer block before the buyer/consignee block, not the IRN/acknowledgement header.
 let supplier='';
 const buyerIndex=lines.findIndex(x=>/^(?:buyer|bill\s*to|ship\s*to|consignee)\b/i.test(x));
 const issuerEnd=buyerIndex>=0?buyerIndex:Math.min(lines.length,35);
 const issuer=lines.slice(0,issuerEnd);
 const gstLine=issuer.findIndex(x=>/GSTIN\s*\/?\s*UIN/i.test(x));
 const issuerBeforeGst=gstLine>0?issuer.slice(0,gstLine):issuer;
 const skipSupplier=/^(?:tax invoice|original|duplicate|triplicate|e-?invoice|irn\b|ack\s*(?:no|date)|invoice\s*(?:no|date)|dated\b|delivery note|reference no|buyer|gstin|state\s*name|udyam|pan\b|email\b|phone\b|mobile\b|address\b)/i;
 supplier=issuerBeforeGst.find(x=>x.length>3&&!skipSupplier.test(x)&&!/^\d/.test(x)&&!/\b\d{10,}\b/.test(x)&&!/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(x)&&!/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/i.test(x))||'';
 const pan=(upper.match(/\b[A-Z]{5}\d{4}[A-Z]\b/)||[])[0]||'';
 // Never treat acknowledgement numbers as phone numbers; only accept explicitly labelled phone/mobile fields.
 const phoneLine=lines.find(x=>/\b(?:phone|mobile|contact|tel)\b\s*[:.\-]/i.test(x)&&!/ack/i.test(x))||'';
 const phoneMatch=phoneLine.match(/(?:\+91[\s-]?)?[6-9]\d{9}\b/);
 const phone=phoneMatch?phoneMatch[0]:'';
 const rateMatches=[...text.matchAll(/(?:GST|IGST|CGST|SGST|TAX)[^\n]{0,30}?(\d{1,2}(?:\.\d+)?)\s*%/gi)].map(m=>+m[1]).filter(n=>[0,5,12,18,28,40].includes(n));
 const defaultGst=rateMatches.length?rateMatches[0]:18;
 const items=[];
 const unitPattern='NOS|NO|PCS|PC|KG|KGS|G|GM|LTR|L|MTR|SQMTR|SQM|SQFT|M|SET|BOX|BAG|BAGS|ROLL|PKT|TON|MT';
 for(const original of lines){
  if(/^(subtotal|sub total|grand total|total|taxable|cgst|sgst|igst|cess|round off|discount|freight|shipping|amount in words|hsn|description|particulars|item description|output)/i.test(original))continue;
  let raw=original.replace(/[₹]/g,' ').replace(/\s+/g,' ').trim();
  raw=raw.replace(/^\s*\d{1,3}[.)]?\s+/,'');
  let m=raw.match(new RegExp('^(.+?)\\s+(\\d{4,8})\\s+([\\d,]+(?:\\.\\d+)?)\\s+('+unitPattern+')\\s+([\\d,]+(?:\\.\\d+)?)\\s*(?:(?:per)\\s*)?(?:('+unitPattern+')\\s+)?([\\d,]+(?:\\.\\d{1,2})?)$','i'));
  let name,hsn='',qty,unit,rate,amount;
  if(m){name=m[1];hsn=m[2];qty=m[3];unit=m[4];rate=m[5];amount=m[7]}
  else{
   m=raw.match(new RegExp('^(.+?)\\s+([\\d,]+(?:\\.\\d+)?)\\s*('+unitPattern+')\\s+([\\d,]+(?:\\.\\d+)?)\\s*(?:(?:per)\\s*)?(?:('+unitPattern+')\\s+)?([\\d,]+(?:\\.\\d{1,2})?)$','i'));
   if(m){name=m[1];qty=m[2];unit=m[3];rate=m[4];amount=m[6]}
  }
  name=name.replace(/^[\d.)-]+\s*/,'').replace(/\s{2,}/g,' ').trim();
  if(name.length<2||/^(total|tax|discount|round off)$/i.test(name))continue;
  const unitMap={NO:'NOS',PC:'PCS',KGS:'KG',GM:'G',L:'LTR',M:'MTR',SQM:'SQMTR',BAGS:'BAG'};
  unit=unitMap[unit.toUpperCase()]||unit.toUpperCase();
  const rowGst=defaultGst;
  const numeric=(v)=>String(v||'').replace(/,/g,'');
  const q=+numeric(qty),r=+numeric(rate),amt=+numeric(amount);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(r)||r<0)continue;
  // Some invoice formats print amount before rate; prefer the value that reconciles with qty × rate.
  if(amt>0&&Math.abs(q*r-amt)>Math.max(2,amt*.03)&&Math.abs(q*amt-r)<Math.max(2,r*.03)){const swap=rate;rate=amount;amount=swap}
  items.push({name,category:CATEGORIES[0],hsn,qty:numeric(qty),unit,rate:numeric(rate),gst:rowGst});
 }
 return{gstin,bill_date,bill_no,supplier,pan,phone,items,detected:{gstin:!!gstin,bill_date:!!bill_date,bill_no:!!bill_no,supplier:!!supplier,items:items.length>0,pan:!!pan,phone:!!phone},gstins};
}
async function prepareBillImage(file){
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const scale=Math.min(1,2800/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data;
  for(let i=0;i<px.length;i+=4){const gray=px[i]*.299+px[i+1]*.587+px[i+2]*.114,contrast=Math.max(0,Math.min(255,(gray-128)*1.28+128));px[i]=px[i+1]=px[i+2]=contrast}
  ctx.putImageData(data,0,0);return canvas;
 }finally{URL.revokeObjectURL(url)}
}

const Status=({s})=><span className={'tag '+(s==='approved'?'good':s==='rejected'?'bad':'warn')}>{s==='approved'?'Approved':s==='rejected'?'Rejected':'Waiting approval'}</span>;
const qtyText=items=>Object.entries(items.reduce((a,i)=>(a[i.unit]=r2((a[i.unit]||0)+i.qty),a),{})).map(([u,q])=>q+' '+u).join(', ');

async function decide(p,decision,after){
 let note='';if(decision==='rejected'){note=await ask({title:'Reject this purchase?',text:`${p.supplier} · ${inr(p.total)}`,input:'Reason for rejecting',ok:'Reject',danger:true,check:v=>v?'':'Write the reason'});if(note===null)return}
 else if(!await ask({title:'Approve this purchase?',text:`${p.supplier} · ${inr(p.total)} · ${qtyText(p.items)}`,ok:'Approve'}))return;
 try{await api(`/purchases/${p.id}/decision`,{method:'POST',body:{decision,note}});window.dispatchEvent(new Event('vilsun:badges'));after()}catch(e){notify(e.message,true)}}

export function Purchase({u}){const[tab,setTab]=useState('bill');
 return<><div className="ph"><h1>Purchase</h1><div className="row"><Link className="btn ghost" to="/purchase/new/request">New purchase request</Link><Link className="btn" to="/purchase/new/bill">Enter purchase bill</Link></div></div>
  <div className="tabs">{[['bill','Purchase bills'],['request','Purchase requests'],['stock','Stock & issue']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
  {tab==='stock'?<Stock u={u}/>:<Register kind={tab} u={u}/>}</>}

function Register({kind}){const[l,,e]=useLoad(()=>api('/purchases'),[]),[q,setQ]=useState(''),[st,setSt]=useState('');
 const rows=(l||[]).filter(p=>p.kind===kind&&(!st||p.status===st)&&(!q||(p.supplier+p.bill_no+p.gstin+p.items.map(i=>i.name).join()).toLowerCase().includes(q.toLowerCase())));
 const ok=rows.filter(p=>p.status==='approved'),total=ok.reduce((a,p)=>a+p.total,0),due=ok.reduce((a,p)=>a+(p.legacy_id?0:p.total-p.paid),0);
 return<><Err e={e}/>{kind==='bill'&&<div className="kpis three"><div className="kpi"><span>Approved purchases</span><b>{inr(total)}</b></div><div className="kpi bad"><span>To pay to suppliers</span><b>{inr(due)}</b></div><div className="kpi"><span>Waiting for approval</span><b>{(l||[]).filter(p=>p.status==='pending').length}</b></div></div>}
  <Card><div className="row filters"><input placeholder="Search supplier, bill no., GSTIN or item" value={q} onChange={x=>setQ(x.target.value)}/><select value={st} onChange={x=>setSt(x.target.value)}><option value="">All statuses</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
  <div className="tw"><table><thead><tr><th>Date</th><th>{kind==='bill'?'Bill no.':'Reference'}</th><th>Supplier</th><th>Quantity</th><th className="r">Amount</th><th>Status</th><th>Proof</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td>{dmy(p.bill_date)}</td><td><b>{p.bill_no||'PR-'+p.id}</b></td><td>{p.supplier}<small className="blk">{p.items.map(i=>i.name).join(', ')}</small></td><td>{qtyText(p.items)}</td><td className="r"><b>{inr(p.total)}</b></td><td><Status s={p.status}/></td><td>{p.proof_file_id?'📎':'—'}</td><td className="r"><Link className="ab edit" to={'/purchase/'+p.id}>Open</Link></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="8" className="muted">{kind==='bill'?'No purchase bills here yet.':'No purchase requests here yet.'}</td></tr>}</tbody></table></div></Card></>}

export function Approvals(){const[l,go,e]=useLoad(()=>api('/purchases'),[]),rows=(l||[]).filter(p=>p.status==='pending');
 return<><div className="ph"><h1>Approvals</h1></div><p className="muted">Purchases sent by your team. Nothing is added to stock until you approve it.</p><Err e={e}/>
  {rows.map(p=><Card key={p.id}><div className="ch"><h3>{p.kind==='request'?'Purchase request':'Bill '+p.bill_no} · {p.supplier}</h3><b>{inr(p.total)}</b></div>
   <p>{p.items.map(i=>`${i.name} – ${i.qty} ${i.unit} × ${inr(i.rate)}`).join('; ')}</p><p className="muted tiny">Sent by {p.created_name||'—'} · dated {dmy(p.bill_date)}{p.note&&' · '+p.note}{p.proof_file_id?' · proof attached':p.kind==='bill'?' · no proof attached':''}</p>
   <div className="row"><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button><Link className="ab edit" to={'/purchase/'+p.id}>View details</Link></div></Card>)}
  {l&&!rows.length&&<Card><p className="muted">Nothing is waiting for your approval.</p></Card>}</>}

const blankItem={name:'',category:CATEGORIES[0],hsn:'',qty:'',unit:'NOS',rate:'',gst:18};
export function PurchaseForm(){const{kind,id}=useParams(),nav=useNavigate(),from=useLocation().state?.from;
 const[old,,oe]=useLoad(()=>id?api('/purchases/'+id):Promise.resolve(null),[id]);
 if(oe)return<Err e={oe}/>;if(id&&!old)return<p>Loading…</p>;
 return<Form kind={kind||old.kind} old={old} from={from} nav={nav}/>}
function Form({kind,old,from,nav}){const src=old||from;
 const[f,setF]=useState(()=>({kind,supplier:src?.supplier||'',address:src?.address||'',gstin:src?.gstin||'',pan:src?.pan||'',phone:src?.phone||'',email:src?.email||'',bill_no:old?.bill_no||'',bill_date:old?.bill_date||today(),due_date:old?.due_date||'',
  place_of_supply:src?.place_of_supply||'Maharashtra (27)',intra:src?!!src.intra:true,bank:src?.bank||{},note:src?.note||'',request_id:from?.id||old?.request_id||null,items:src?.items||[blankItem]}));
 const[proof,setProof]=useState(null),[e,setE]=useState(),[busy,setBusy]=useState(false),[scanning,setScanning]=useState(false),[ocrText,setOcrText]=useState(''),[parties]=useLoad(()=>api('/parties').catch(()=>[]),[]);
 const set=(k,v)=>setF(p=>({...p,[k]:v})),it=(i,k,v)=>set('items',f.items.map((x,n)=>n===i?{...x,[k]:v}:x)),bk=(k,v)=>set('bank',{...f.bank,[k]:v});
 const taxable=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0)),0)),tax=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0))*(+i.gst||0)/100,0)),total=r2(taxable+tax);
 const fill=r=>setF(p=>{const d=r.details||{};return{...p,pan:r.pan,place_of_supply:`${r.state} (${r.state_code})`,intra:r.state_code==='27',supplier:d.name||p.supplier,address:d.address||p.address,phone:d.phone||p.phone,email:d.email||p.email}});
 const save=async()=>{if(!f.supplier.trim())return setE('Enter the supplier name');if(kind==='bill'&&!f.bill_no.trim())return setE('Enter the supplier’s bill number');
  if(!f.items.some(i=>i.name.trim()&&+i.qty>0&&i.rate!==''))return setE('Add at least one item with quantity and rate');
  setBusy(true);try{const r=await api(old?'/purchases/'+old.id:'/purchases',{method:old?'PUT':'POST',body:{...f,proof},quiet:true});window.dispatchEvent(new Event('vilsun:badges'));await done(kind==='request'?'Purchase request saved successfully':'Purchase bill saved successfully',r.msg);nav('/purchase')}catch(x){setE(x.message);setBusy(false)}};
 const pick=async file=>{if(!file)return;try{setProof(await toUpload(file));setE()}catch(x){setE(x.message)}}; const scanBill=async file=>{if(!file)return;if(!file.type.startsWith('image/'))return setE('Choose a bill photo (JPG, PNG or WEBP) for automatic reading.');setE();setScanning(true);try{setProof(await toUpload(file));const image=await prepareBillImage(file),worker=await createWorker('eng');try{const passes=[];for(const mode of ['6','4','11']){await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});passes.push(await worker.recognize(image))}const ranked=passes.sort((a,b)=>(b.data.confidence||0)-(a.data.confidence||0)),text=ranked[0]?.data.text||'';setOcrText(text);const v=parseBillText(text),known=(parties||[]).find(p=>v.gstin&&String(p.gstin||'').replace(/\s/g,'').toUpperCase()===v.gstin.replace(/\s/g,'').toUpperCase());setF(p=>({...p,supplier:p.supplier||known?.name||v.supplier,gstin:p.gstin||v.gstin,address:p.address||known?.address||'',phone:p.phone||known?.phone||v.phone,email:p.email||known?.email||'',pan:p.pan||known?.pan||v.pan,bill_no:p.bill_no||v.bill_no,bill_date:v.bill_date||p.bill_date,items:v.items.length?[...v.items,...(p.items||[]).filter(old=>old.name&&!v.items.some(n=>n.name.toLowerCase()===old.name.toLowerCase()))]:p.items,intra:v.gstin?v.gstin.startsWith('27'):p.intra}));const found=Object.values(v.detected).filter(Boolean).length;const missing=Object.entries(v.detected).filter(([,ok])=>!ok).map(([k])=>({gstin:'GSTIN',bill_date:'bill date',bill_no:'bill number',supplier:'supplier name',items:'item rows',pan:'PAN',phone:'phone'}[k]));if(v.items.length)notify('Read '+found+'/7 bill fields and found '+v.items.length+' item row(s). Please verify all values and taxes before saving.');else notify('Read '+found+'/7 bill fields. Item rows were not clear enough; add or correct them manually.');if(missing.length)notify('Not detected: '+missing.join(', ')+'. Please complete these fields manually.')}finally{await worker.terminate()}}catch(x){setE('Could not read this image. Use a clear, straight, well-lit photo showing the full bill. '+x.message)}finally{setScanning(false)}};
 const I=(l,k,p={})=><label>{l}<input value={f[k]||''} onChange={x=>set(k,x.target.value)} {...p}/></label>;
 return<><div className="ph"><h1>{old?'Edit':'New'} {kind==='request'?'purchase request':'purchase bill'}</h1></div>
  <Card t="Scan supplier bill" ><div className="fg"><label className="upload full">Take a photo or choose a bill image<input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={x=>scanBill(x.target.files[0])}/></label><p className="muted tiny full">{scanning?"Reading bill image…":"We will try to detect supplier, GSTIN, bill number, date and item lines. Check every extracted value before saving."}</p>{proof?.data?.startsWith('data:image')&&<div className="full"><p className="tiny muted">Original invoice preview — compare every extracted field with this document before saving.</p><img className="preview" src={proof.data} alt="Original supplier invoice"/></div>}{ocrText&&<details className="full"><summary>View scanned text</summary><textarea rows="5" readOnly value={ocrText}/></details>}</div></Card><Card t="Supplier"><div className="fg"><label>Supplier GSTIN<GstinInput value={f.gstin} onChange={v=>set('gstin',v)} onFill={fill}/></label>
   <label>Supplier name *<Suggest title="LIST OF SUPPLIERS" value={f.supplier} onChange={v=>set('supplier',v)} list={q=>(parties||[]).filter(p=>p.type!=='customer'&&(!q||p.name.toLowerCase().includes(q))).map(p=>({t:p.name,s:p.gstin||'',p}))} onPick={({p})=>setF(x=>({...x,supplier:p.name,address:p.address||'',gstin:p.gstin||'',phone:p.phone||'',email:p.email||'',intra:p.gstin?p.gstin.startsWith('27'):x.intra}))}/></label>
   {I('Address','address')}{I('PAN','pan')}{I('Phone','phone')}{I('Email','email')}{I('Place of supply','place_of_supply')}</div></Card>
  <Card t="Bill details"><div className="fg">{I(kind==='bill'?'Supplier bill / invoice no. *':'Reference (optional)','bill_no')}{I(kind==='bill'?'Bill date *':'Request date *','bill_date',{type:'date',max:today()})}{I(kind==='bill'?'Due date':'Needed by','due_date',{type:'date'})}
   <label>Tax type<select value={f.intra?1:0} onChange={x=>set('intra',x.target.value==='1')}><option value="1">Same state (CGST + SGST)</option><option value="0">Other state (IGST)</option></select></label></div></Card>
  <Card t="Items" right={<button className="btn ghost sm" onClick={()=>set('items',[...f.items,blankItem])}>Add item</button>}><div className="tw"><table className="edit items-edit"><thead><tr><th>Item / material *</th><th>Category</th><th>HSN/SAC</th><th>Qty *</th><th>Unit</th><th>Rate (₹) *</th><th>GST %</th><th className="r">Amount</th><th/></tr></thead><tbody>
   {f.items.map((x,i)=><tr key={i}><td><input value={x.name} onChange={v=>it(i,'name',v.target.value)}/></td><td><select value={x.category} onChange={v=>it(i,'category',v.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input value={x.hsn} onChange={v=>it(i,'hsn',v.target.value.replace(/\D/g,'').slice(0,8))}/></td><td><input type="number" min="0" value={x.qty} onChange={v=>it(i,'qty',v.target.value)}/></td><td><select value={x.unit} onChange={v=>it(i,'unit',v.target.value)}>{UOMS.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input type="number" min="0" value={x.rate} onChange={v=>it(i,'rate',v.target.value)}/></td><td><select value={x.gst} onChange={v=>it(i,'gst',+v.target.value)}>{[0,5,12,18,28,40].map(g=><option key={g}>{g}</option>)}</select></td><td className="r">{inr((+x.qty||0)*(+x.rate||0))}</td><td>{f.items.length>1&&<button className="x" aria-label="Remove item" onClick={()=>set('items',f.items.filter((_,n)=>n!==i))}>✕</button>}</td></tr>)}</tbody></table></div></Card>
  <div className="grid2"><Card t="Supplier bank details and note"><div className="fg">{[['Bank name','name'],['Branch','branch'],['Account name','holder'],['Account number','account'],['IFSC','ifsc']].map(([l,k])=><label key={k}>{l}<input value={f.bank[k]||''} onChange={x=>bk(k,x.target.value)}/></label>)}</div>
    <label className="full">Note / terms<textarea rows="2" value={f.note} onChange={x=>set('note',x.target.value)}/></label>
    <label className="upload">{kind==='bill'?'Proof photo or PDF of the bill':'Attach quotation or photo (optional)'}<input type="file" accept="image/*,application/pdf" onChange={x=>pick(x.target.files[0])}/></label>
    {proof?<p className="ok">✓ {proof.name} ready to upload</p>:old?.proof_file_id?<p className="muted tiny">A proof is already attached. Choose a file only to replace it.</p>:null}
    {proof?.data.startsWith('data:image')&&<img className="preview" src={proof.data} alt="Bill proof preview"/>}</Card>
   <Card t="Summary">{[['Taxable value',taxable],...(f.intra?[['CGST',tax/2],['SGST',tax/2]]:[['IGST',tax]])].map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(total)}</b></div><Err e={e}/><button className="btn wide" disabled={busy} onClick={save}>{busy?'Saving…':'Save'}</button></Card></div></>}

export function PurchaseView({u}){const{id}=useParams(),nav=useNavigate(),[p,go,e]=useLoad(()=>api('/purchases/'+id),[id]);const[pay,setPay]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!p)return<p>Loading…</p>;const bal=p.total-p.paid,admin=u.role==='admin';
 const record=async()=>{try{await api(`/purchases/${p.id}/payments`,{method:'POST',body:pay});setPay({...pay,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 const del=async()=>{if(!await ask({title:'Delete this purchase entry?',text:'It is removed from stock and reports. This cannot be undone.',ok:'Delete',danger:true}))return;await api('/purchases/'+p.id,{method:'DELETE'});nav('/purchase')};
 const F=(l,v)=>v?<div><b>{l}</b><span>{v}</span></div>:null;
 return<><Link className="back" to="/purchase">← Back to purchase</Link><div className="ph"><h1>{p.kind==='request'?'Purchase request PR-'+p.id:'Bill '+p.bill_no}</h1><div className="row"><Status s={p.status}/>
   {admin&&p.status==='pending'&&<><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button></>}
   {(admin||p.status!=='approved')&&<Link className="btn ghost" to={`/purchase/${p.id}/edit`}>Edit</Link>}
   {p.kind==='request'&&p.status==='approved'&&<Link className="btn" to="/purchase/new/bill" state={{from:p}}>Enter the bill for this</Link>}{admin&&<AB k="danger" i="trash" onClick={del}>Delete</AB>}</div></div>
  {p.status==='rejected'&&<p className="note">Rejected by {p.decided_name}: {p.decision_note}. Edit and save to send it again.</p>}
  <Card t="Supplier and bill"><div className="facts">{F('Supplier',p.supplier)}{F('GSTIN',p.gstin)}{F('PAN',p.pan)}{F('Address',p.address)}{F('Phone',p.phone)}{F('Email',p.email)}{F('Place of supply',p.place_of_supply)}{F('Date',dmy(p.bill_date))}{F('Due date',dmy(p.due_date))}{F('Entered by',p.created_name)}{F(p.status==='rejected'?'Rejected by':'Approved by',p.status!=='pending'&&p.decided_name)}
   {F('Bank',[p.bank?.name,p.bank?.branch].filter(Boolean).join(', '))}{F('Account',[p.bank?.holder,p.bank?.account].filter(Boolean).join(' · '))}{F('IFSC',p.bank?.ifsc)}{F('Note',p.note)}</div></Card>
  <Card t="Items"><div className="tw"><table><thead><tr><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST %</th></tr></thead><tbody>{p.items.map((i,n)=><tr key={n}><td><b>{i.name}</b><small className="blk">{i.category}</small></td><td>{i.hsn}</td><td className="r">{i.qty} {i.unit}</td><td className="r">{inr(i.rate)}</td><td className="r">{inr(i.qty*i.rate)}</td><td className="r">{i.gst}%</td></tr>)}</tbody></table></div>
   {[['Taxable value',p.taxable],['CGST',p.cgst],['SGST',p.sgst],['IGST',p.igst]].filter(x=>x[1]).map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(p.total)}</b></div></Card>
  <Card t="Proof">{p.proof_file_id?<FileView id={p.proof_file_id} name="Purchase bill proof" mime="image/jpeg"/>:<p className="muted">No photo or PDF attached. Use Edit to add one.</p>}</Card>
  {p.kind==='bill'&&p.status==='approved'&&!p.legacy_id&&<Card t={`Payments to supplier · balance ${inr(bal)}`}>{p.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div></div>)}
   {bal>.005&&['admin','accounts'].includes(u.role)&&<div className="fg pay"><label>Amount<input type="number" value={pay.amount} placeholder={r2(bal)} onChange={x=>setPay({...pay,amount:x.target.value})}/></label><label>Mode<select value={pay.mode} onChange={x=>setPay({...pay,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label><label>Date<input type="date" max={today()} value={pay.paid_on} onChange={x=>setPay({...pay,paid_on:x.target.value})}/></label><label>Reference<input value={pay.reference} onChange={x=>setPay({...pay,reference:x.target.value})}/></label><button className="btn" onClick={record}>Record payment</button></div>}<Err e={pe}/></Card>}</>}

function Stock({u}){const[d,go,e]=useLoad(()=>api('/stock'),[]),[g,setG]=useState({usage_date:today(),item:'',qty:'',used_for:''}),[er,setEr]=useState();
 const can=['admin','production'].includes(u.role),key=x=>[x.name,x.category,x.unit].join('||'),avail=(d?.stock||[]).filter(x=>x.remaining>0),it=avail.find(x=>key(x)===g.item);
 const use=async()=>{if(!it)return setEr('Choose the material used');try{await api('/stock/usage',{method:'POST',body:{usage_date:g.usage_date,name:it.name,category:it.category,unit:it.unit,qty:g.qty,used_for:g.used_for}});setG({...g,item:'',qty:'',used_for:''});setEr();go()}catch(x){setEr(x.message)}};
 return<><Err e={e}/><Card t="Stock in hand"><div className="tw"><table><thead><tr><th>Material</th><th>Category</th><th className="r">Purchased</th><th className="r">Used</th><th className="r">In stock</th><th className="r">Value</th><th>Level</th></tr></thead><tbody>
   {d?.stock.map(x=>{const[l,c]=x.remaining<=0?['Out of stock','bad']:x.remaining<=x.purchased*.15?['Low','warn']:['In stock','good'];return<tr key={key(x)}><td><b>{x.name}</b></td><td>{x.category}</td><td className="r">{x.purchased} {x.unit}</td><td className="r">{x.used} {x.unit}</td><td className="r"><b>{x.remaining} {x.unit}</b></td><td className="r">{inr(x.value)}</td><td><span className={'tag '+c}>{l}</span></td></tr>})}
   {d&&!d.stock.length&&<tr><td colSpan="7" className="muted">Stock appears here after a purchase bill is approved.</td></tr>}</tbody></table></div></Card>
  {can&&<Card t="Issue material to production"><div className="fg"><label>Date<input type="date" max={today()} value={g.usage_date} onChange={x=>setG({...g,usage_date:x.target.value})}/></label><label>Material<select value={g.item} onChange={x=>setG({...g,item:x.target.value})}><option value="">Choose…</option>{avail.map(x=><option key={key(x)} value={key(x)}>{x.name} – {x.remaining} {x.unit} left</option>)}</select></label>
    <Field l={'Quantity'+(it?` (${it.unit})`:'')}><input type="number" min="0" value={g.qty} onChange={x=>setG({...g,qty:x.target.value})}/></Field><label>Used for (job / order)<input value={g.used_for} onChange={x=>setG({...g,used_for:x.target.value})}/></label></div><Err e={er}/><button className="btn" onClick={use}>Save issue</button></Card>}
  <Card t="Issue history"><div className="tw"><table><thead><tr><th>Date</th><th>Material</th><th>Used for</th><th className="r">Quantity</th>{u.role==='admin'&&<th/>}</tr></thead><tbody>{d?.usage.map(r=><tr key={r.id}><td>{dmy(r.usage_date)}</td><td>{r.material_name}</td><td>{r.used_for}</td><td className="r">{r.quantity_kg} {r.unit}</td>
   {u.role==='admin'&&<td className="r"><AB k="danger" i="trash" onClick={async()=>{if(await ask({title:'Delete this issue entry?',text:'The material goes back into stock.',ok:'Delete',danger:true})){await api('/stock/usage/'+r.id,{method:'DELETE'});go()}}}>Delete</AB></td>}</tr>)}{d&&!d.usage.length&&<tr><td colSpan="5" className="muted">Nothing issued yet.</td></tr>}</tbody></table></div></Card></>}
,'i'));
  let name,hsn='',qty,unit,rate,amount;
  if(m){name=m[1];hsn=m[2];qty=m[3];unit=m[4];rate=m[5];amount=m[7]}
  else{
   m=raw.match(new RegExp('^(.+?)\\s+([\\d,]+(?:\\.\\d+)?)\\s*('+unitPattern+')\\s+([\\d,]+(?:\\.\\d+)?)\\s+(?:('+unitPattern+')\\s+)?([\\d,]+(?:\\.\\d{1,2})?)$','i'));
   if(!m)continue;name=m[1];qty=m[2];unit=m[3];rate=m[4];amount=m[6];
  }
  name=name.replace(/^[\d.)-]+\s*/,'').replace(/\s{2,}/g,' ').trim();
  if(name.length<2||/^(total|tax|discount|round off)$/i.test(name))continue;
  const unitMap={NO:'NOS',PC:'PCS',KGS:'KG',GM:'G',L:'LTR',M:'MTR',SQM:'SQMTR',BAGS:'BAG'};
  unit=unitMap[unit.toUpperCase()]||unit.toUpperCase();
  const rowGst=defaultGst;
  const numeric=(v)=>String(v||'').replace(/,/g,'');
  const q=+numeric(qty),r=+numeric(rate),amt=+numeric(amount);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(r)||r<0)continue;
  // Some invoice formats print amount before rate; prefer the value that reconciles with qty × rate.
  if(amt>0&&Math.abs(q*r-amt)>Math.max(2,amt*.03)&&Math.abs(q*amt-r)<Math.max(2,r*.03)){const swap=rate;rate=amount;amount=swap}
  items.push({name,category:CATEGORIES[0],hsn,qty:numeric(qty),unit,rate:numeric(rate),gst:rowGst});
 }
 return{gstin,bill_date,bill_no,supplier,pan,phone,items,detected:{gstin:!!gstin,bill_date:!!bill_date,bill_no:!!bill_no,supplier:!!supplier,items:items.length>0,pan:!!pan,phone:!!phone},gstins};
}
async function prepareBillImage(file){
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const scale=Math.min(1,2800/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data;
  for(let i=0;i<px.length;i+=4){const gray=px[i]*.299+px[i+1]*.587+px[i+2]*.114,contrast=Math.max(0,Math.min(255,(gray-128)*1.28+128));px[i]=px[i+1]=px[i+2]=contrast}
  ctx.putImageData(data,0,0);return canvas;
 }finally{URL.revokeObjectURL(url)}
}

const Status=({s})=><span className={'tag '+(s==='approved'?'good':s==='rejected'?'bad':'warn')}>{s==='approved'?'Approved':s==='rejected'?'Rejected':'Waiting approval'}</span>;
const qtyText=items=>Object.entries(items.reduce((a,i)=>(a[i.unit]=r2((a[i.unit]||0)+i.qty),a),{})).map(([u,q])=>q+' '+u).join(', ');

async function decide(p,decision,after){
 let note='';if(decision==='rejected'){note=await ask({title:'Reject this purchase?',text:`${p.supplier} · ${inr(p.total)}`,input:'Reason for rejecting',ok:'Reject',danger:true,check:v=>v?'':'Write the reason'});if(note===null)return}
 else if(!await ask({title:'Approve this purchase?',text:`${p.supplier} · ${inr(p.total)} · ${qtyText(p.items)}`,ok:'Approve'}))return;
 try{await api(`/purchases/${p.id}/decision`,{method:'POST',body:{decision,note}});window.dispatchEvent(new Event('vilsun:badges'));after()}catch(e){notify(e.message,true)}}

export function Purchase({u}){const[tab,setTab]=useState('bill');
 return<><div className="ph"><h1>Purchase</h1><div className="row"><Link className="btn ghost" to="/purchase/new/request">New purchase request</Link><Link className="btn" to="/purchase/new/bill">Enter purchase bill</Link></div></div>
  <div className="tabs">{[['bill','Purchase bills'],['request','Purchase requests'],['stock','Stock & issue']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
  {tab==='stock'?<Stock u={u}/>:<Register kind={tab} u={u}/>}</>}

function Register({kind}){const[l,,e]=useLoad(()=>api('/purchases'),[]),[q,setQ]=useState(''),[st,setSt]=useState('');
 const rows=(l||[]).filter(p=>p.kind===kind&&(!st||p.status===st)&&(!q||(p.supplier+p.bill_no+p.gstin+p.items.map(i=>i.name).join()).toLowerCase().includes(q.toLowerCase())));
 const ok=rows.filter(p=>p.status==='approved'),total=ok.reduce((a,p)=>a+p.total,0),due=ok.reduce((a,p)=>a+(p.legacy_id?0:p.total-p.paid),0);
 return<><Err e={e}/>{kind==='bill'&&<div className="kpis three"><div className="kpi"><span>Approved purchases</span><b>{inr(total)}</b></div><div className="kpi bad"><span>To pay to suppliers</span><b>{inr(due)}</b></div><div className="kpi"><span>Waiting for approval</span><b>{(l||[]).filter(p=>p.status==='pending').length}</b></div></div>}
  <Card><div className="row filters"><input placeholder="Search supplier, bill no., GSTIN or item" value={q} onChange={x=>setQ(x.target.value)}/><select value={st} onChange={x=>setSt(x.target.value)}><option value="">All statuses</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
  <div className="tw"><table><thead><tr><th>Date</th><th>{kind==='bill'?'Bill no.':'Reference'}</th><th>Supplier</th><th>Quantity</th><th className="r">Amount</th><th>Status</th><th>Proof</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td>{dmy(p.bill_date)}</td><td><b>{p.bill_no||'PR-'+p.id}</b></td><td>{p.supplier}<small className="blk">{p.items.map(i=>i.name).join(', ')}</small></td><td>{qtyText(p.items)}</td><td className="r"><b>{inr(p.total)}</b></td><td><Status s={p.status}/></td><td>{p.proof_file_id?'📎':'—'}</td><td className="r"><Link className="ab edit" to={'/purchase/'+p.id}>Open</Link></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="8" className="muted">{kind==='bill'?'No purchase bills here yet.':'No purchase requests here yet.'}</td></tr>}</tbody></table></div></Card></>}

export function Approvals(){const[l,go,e]=useLoad(()=>api('/purchases'),[]),rows=(l||[]).filter(p=>p.status==='pending');
 return<><div className="ph"><h1>Approvals</h1></div><p className="muted">Purchases sent by your team. Nothing is added to stock until you approve it.</p><Err e={e}/>
  {rows.map(p=><Card key={p.id}><div className="ch"><h3>{p.kind==='request'?'Purchase request':'Bill '+p.bill_no} · {p.supplier}</h3><b>{inr(p.total)}</b></div>
   <p>{p.items.map(i=>`${i.name} – ${i.qty} ${i.unit} × ${inr(i.rate)}`).join('; ')}</p><p className="muted tiny">Sent by {p.created_name||'—'} · dated {dmy(p.bill_date)}{p.note&&' · '+p.note}{p.proof_file_id?' · proof attached':p.kind==='bill'?' · no proof attached':''}</p>
   <div className="row"><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button><Link className="ab edit" to={'/purchase/'+p.id}>View details</Link></div></Card>)}
  {l&&!rows.length&&<Card><p className="muted">Nothing is waiting for your approval.</p></Card>}</>}

const blankItem={name:'',category:CATEGORIES[0],hsn:'',qty:'',unit:'NOS',rate:'',gst:18};
export function PurchaseForm(){const{kind,id}=useParams(),nav=useNavigate(),from=useLocation().state?.from;
 const[old,,oe]=useLoad(()=>id?api('/purchases/'+id):Promise.resolve(null),[id]);
 if(oe)return<Err e={oe}/>;if(id&&!old)return<p>Loading…</p>;
 return<Form kind={kind||old.kind} old={old} from={from} nav={nav}/>}
function Form({kind,old,from,nav}){const src=old||from;
 const[f,setF]=useState(()=>({kind,supplier:src?.supplier||'',address:src?.address||'',gstin:src?.gstin||'',pan:src?.pan||'',phone:src?.phone||'',email:src?.email||'',bill_no:old?.bill_no||'',bill_date:old?.bill_date||today(),due_date:old?.due_date||'',
  place_of_supply:src?.place_of_supply||'Maharashtra (27)',intra:src?!!src.intra:true,bank:src?.bank||{},note:src?.note||'',request_id:from?.id||old?.request_id||null,items:src?.items||[blankItem]}));
 const[proof,setProof]=useState(null),[e,setE]=useState(),[busy,setBusy]=useState(false),[scanning,setScanning]=useState(false),[ocrText,setOcrText]=useState(''),[parties]=useLoad(()=>api('/parties').catch(()=>[]),[]);
 const set=(k,v)=>setF(p=>({...p,[k]:v})),it=(i,k,v)=>set('items',f.items.map((x,n)=>n===i?{...x,[k]:v}:x)),bk=(k,v)=>set('bank',{...f.bank,[k]:v});
 const taxable=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0)),0)),tax=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0))*(+i.gst||0)/100,0)),total=r2(taxable+tax);
 const fill=r=>setF(p=>{const d=r.details||{};return{...p,pan:r.pan,place_of_supply:`${r.state} (${r.state_code})`,intra:r.state_code==='27',supplier:d.name||p.supplier,address:d.address||p.address,phone:d.phone||p.phone,email:d.email||p.email}});
 const save=async()=>{if(!f.supplier.trim())return setE('Enter the supplier name');if(kind==='bill'&&!f.bill_no.trim())return setE('Enter the supplier’s bill number');
  if(!f.items.some(i=>i.name.trim()&&+i.qty>0&&i.rate!==''))return setE('Add at least one item with quantity and rate');
  setBusy(true);try{const r=await api(old?'/purchases/'+old.id:'/purchases',{method:old?'PUT':'POST',body:{...f,proof},quiet:true});window.dispatchEvent(new Event('vilsun:badges'));await done(kind==='request'?'Purchase request saved successfully':'Purchase bill saved successfully',r.msg);nav('/purchase')}catch(x){setE(x.message);setBusy(false)}};
 const pick=async file=>{if(!file)return;try{setProof(await toUpload(file));setE()}catch(x){setE(x.message)}}; const scanBill=async file=>{if(!file)return;if(!file.type.startsWith('image/'))return setE('Choose a bill photo (JPG, PNG or WEBP) for automatic reading.');setE();setScanning(true);try{setProof(await toUpload(file));const image=await prepareBillImage(file),worker=await createWorker('eng');try{const passes=[];for(const mode of ['6','4','11']){await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});passes.push(await worker.recognize(image))}const ranked=passes.sort((a,b)=>(b.data.confidence||0)-(a.data.confidence||0)),text=[...new Set(ranked.map(x=>x.data.text||'').flatMap(t=>t.split(/\r?\n/).map(z=>z.trim()).filter(Boolean)))].join('\n');setOcrText(text);const v=parseBillText(text),known=(parties||[]).find(p=>v.gstin&&String(p.gstin||'').replace(/\s/g,'').toUpperCase()===v.gstin.replace(/\s/g,'').toUpperCase());setF(p=>({...p,supplier:p.supplier||known?.name||v.supplier,gstin:p.gstin||v.gstin,address:p.address||known?.address||'',phone:p.phone||known?.phone||v.phone,email:p.email||known?.email||'',pan:p.pan||known?.pan||v.pan,bill_no:p.bill_no||v.bill_no,bill_date:v.bill_date||p.bill_date,items:v.items.length?[...v.items,...(p.items||[]).filter(old=>old.name&&!v.items.some(n=>n.name.toLowerCase()===old.name.toLowerCase()))]:p.items,intra:v.gstin?v.gstin.startsWith('27'):p.intra}));const found=Object.values(v.detected).filter(Boolean).length;const missing=Object.entries(v.detected).filter(([,ok])=>!ok).map(([k])=>({gstin:'GSTIN',bill_date:'bill date',bill_no:'bill number',supplier:'supplier name',items:'item rows',pan:'PAN',phone:'phone'}[k]));if(v.items.length)notify('Read '+found+'/7 bill fields and found '+v.items.length+' item row(s). Please verify all values and taxes before saving.');else notify('Read '+found+'/7 bill fields. Item rows were not clear enough; add or correct them manually.');if(missing.length)notify('Not detected: '+missing.join(', ')+'. Please complete these fields manually.')}finally{await worker.terminate()}}catch(x){setE('Could not read this image. Use a clear, straight, well-lit photo showing the full bill. '+x.message)}finally{setScanning(false)}};
 const I=(l,k,p={})=><label>{l}<input value={f[k]||''} onChange={x=>set(k,x.target.value)} {...p}/></label>;
 return<><div className="ph"><h1>{old?'Edit':'New'} {kind==='request'?'purchase request':'purchase bill'}</h1></div>
  <Card t="Scan supplier bill" ><div className="fg"><label className="upload full">Take a photo or choose a bill image<input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={x=>scanBill(x.target.files[0])}/></label><p className="muted tiny full">{scanning?"Reading bill image…":"We will try to detect supplier, GSTIN, bill number, date and item lines. Check every extracted value before saving."}</p>{ocrText&&<details className="full"><summary>View scanned text</summary><textarea rows="5" readOnly value={ocrText}/></details>}</div></Card><Card t="Supplier"><div className="fg"><label>Supplier GSTIN<GstinInput value={f.gstin} onChange={v=>set('gstin',v)} onFill={fill}/></label>
   <label>Supplier name *<Suggest title="LIST OF SUPPLIERS" value={f.supplier} onChange={v=>set('supplier',v)} list={q=>(parties||[]).filter(p=>p.type!=='customer'&&(!q||p.name.toLowerCase().includes(q))).map(p=>({t:p.name,s:p.gstin||'',p}))} onPick={({p})=>setF(x=>({...x,supplier:p.name,address:p.address||'',gstin:p.gstin||'',phone:p.phone||'',email:p.email||'',intra:p.gstin?p.gstin.startsWith('27'):x.intra}))}/></label>
   {I('Address','address')}{I('PAN','pan')}{I('Phone','phone')}{I('Email','email')}{I('Place of supply','place_of_supply')}</div></Card>
  <Card t="Bill details"><div className="fg">{I(kind==='bill'?'Supplier bill / invoice no. *':'Reference (optional)','bill_no')}{I(kind==='bill'?'Bill date *':'Request date *','bill_date',{type:'date',max:today()})}{I(kind==='bill'?'Due date':'Needed by','due_date',{type:'date'})}
   <label>Tax type<select value={f.intra?1:0} onChange={x=>set('intra',x.target.value==='1')}><option value="1">Same state (CGST + SGST)</option><option value="0">Other state (IGST)</option></select></label></div></Card>
  <Card t="Items" right={<button className="btn ghost sm" onClick={()=>set('items',[...f.items,blankItem])}>Add item</button>}><div className="tw"><table className="edit items-edit"><thead><tr><th>Item / material *</th><th>Category</th><th>HSN/SAC</th><th>Qty *</th><th>Unit</th><th>Rate (₹) *</th><th>GST %</th><th className="r">Amount</th><th/></tr></thead><tbody>
   {f.items.map((x,i)=><tr key={i}><td><input value={x.name} onChange={v=>it(i,'name',v.target.value)}/></td><td><select value={x.category} onChange={v=>it(i,'category',v.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input value={x.hsn} onChange={v=>it(i,'hsn',v.target.value.replace(/\D/g,'').slice(0,8))}/></td><td><input type="number" min="0" value={x.qty} onChange={v=>it(i,'qty',v.target.value)}/></td><td><select value={x.unit} onChange={v=>it(i,'unit',v.target.value)}>{UOMS.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input type="number" min="0" value={x.rate} onChange={v=>it(i,'rate',v.target.value)}/></td><td><select value={x.gst} onChange={v=>it(i,'gst',+v.target.value)}>{[0,5,12,18,28,40].map(g=><option key={g}>{g}</option>)}</select></td><td className="r">{inr((+x.qty||0)*(+x.rate||0))}</td><td>{f.items.length>1&&<button className="x" aria-label="Remove item" onClick={()=>set('items',f.items.filter((_,n)=>n!==i))}>✕</button>}</td></tr>)}</tbody></table></div></Card>
  <div className="grid2"><Card t="Supplier bank details and note"><div className="fg">{[['Bank name','name'],['Branch','branch'],['Account name','holder'],['Account number','account'],['IFSC','ifsc']].map(([l,k])=><label key={k}>{l}<input value={f.bank[k]||''} onChange={x=>bk(k,x.target.value)}/></label>)}</div>
    <label className="full">Note / terms<textarea rows="2" value={f.note} onChange={x=>set('note',x.target.value)}/></label>
    <label className="upload">{kind==='bill'?'Proof photo or PDF of the bill':'Attach quotation or photo (optional)'}<input type="file" accept="image/*,application/pdf" onChange={x=>pick(x.target.files[0])}/></label>
    {proof?<p className="ok">✓ {proof.name} ready to upload</p>:old?.proof_file_id?<p className="muted tiny">A proof is already attached. Choose a file only to replace it.</p>:null}
    {proof?.data.startsWith('data:image')&&<img className="preview" src={proof.data} alt="Bill proof preview"/>}</Card>
   <Card t="Summary">{[['Taxable value',taxable],...(f.intra?[['CGST',tax/2],['SGST',tax/2]]:[['IGST',tax]])].map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(total)}</b></div><Err e={e}/><button className="btn wide" disabled={busy} onClick={save}>{busy?'Saving…':'Save'}</button></Card></div></>}

export function PurchaseView({u}){const{id}=useParams(),nav=useNavigate(),[p,go,e]=useLoad(()=>api('/purchases/'+id),[id]);const[pay,setPay]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!p)return<p>Loading…</p>;const bal=p.total-p.paid,admin=u.role==='admin';
 const record=async()=>{try{await api(`/purchases/${p.id}/payments`,{method:'POST',body:pay});setPay({...pay,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 const del=async()=>{if(!await ask({title:'Delete this purchase entry?',text:'It is removed from stock and reports. This cannot be undone.',ok:'Delete',danger:true}))return;await api('/purchases/'+p.id,{method:'DELETE'});nav('/purchase')};
 const F=(l,v)=>v?<div><b>{l}</b><span>{v}</span></div>:null;
 return<><Link className="back" to="/purchase">← Back to purchase</Link><div className="ph"><h1>{p.kind==='request'?'Purchase request PR-'+p.id:'Bill '+p.bill_no}</h1><div className="row"><Status s={p.status}/>
   {admin&&p.status==='pending'&&<><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button></>}
   {(admin||p.status!=='approved')&&<Link className="btn ghost" to={`/purchase/${p.id}/edit`}>Edit</Link>}
   {p.kind==='request'&&p.status==='approved'&&<Link className="btn" to="/purchase/new/bill" state={{from:p}}>Enter the bill for this</Link>}{admin&&<AB k="danger" i="trash" onClick={del}>Delete</AB>}</div></div>
  {p.status==='rejected'&&<p className="note">Rejected by {p.decided_name}: {p.decision_note}. Edit and save to send it again.</p>}
  <Card t="Supplier and bill"><div className="facts">{F('Supplier',p.supplier)}{F('GSTIN',p.gstin)}{F('PAN',p.pan)}{F('Address',p.address)}{F('Phone',p.phone)}{F('Email',p.email)}{F('Place of supply',p.place_of_supply)}{F('Date',dmy(p.bill_date))}{F('Due date',dmy(p.due_date))}{F('Entered by',p.created_name)}{F(p.status==='rejected'?'Rejected by':'Approved by',p.status!=='pending'&&p.decided_name)}
   {F('Bank',[p.bank?.name,p.bank?.branch].filter(Boolean).join(', '))}{F('Account',[p.bank?.holder,p.bank?.account].filter(Boolean).join(' · '))}{F('IFSC',p.bank?.ifsc)}{F('Note',p.note)}</div></Card>
  <Card t="Items"><div className="tw"><table><thead><tr><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST %</th></tr></thead><tbody>{p.items.map((i,n)=><tr key={n}><td><b>{i.name}</b><small className="blk">{i.category}</small></td><td>{i.hsn}</td><td className="r">{i.qty} {i.unit}</td><td className="r">{inr(i.rate)}</td><td className="r">{inr(i.qty*i.rate)}</td><td className="r">{i.gst}%</td></tr>)}</tbody></table></div>
   {[['Taxable value',p.taxable],['CGST',p.cgst],['SGST',p.sgst],['IGST',p.igst]].filter(x=>x[1]).map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(p.total)}</b></div></Card>
  <Card t="Proof">{p.proof_file_id?<FileView id={p.proof_file_id} name="Purchase bill proof" mime="image/jpeg"/>:<p className="muted">No photo or PDF attached. Use Edit to add one.</p>}</Card>
  {p.kind==='bill'&&p.status==='approved'&&!p.legacy_id&&<Card t={`Payments to supplier · balance ${inr(bal)}`}>{p.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div></div>)}
   {bal>.005&&['admin','accounts'].includes(u.role)&&<div className="fg pay"><label>Amount<input type="number" value={pay.amount} placeholder={r2(bal)} onChange={x=>setPay({...pay,amount:x.target.value})}/></label><label>Mode<select value={pay.mode} onChange={x=>setPay({...pay,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label><label>Date<input type="date" max={today()} value={pay.paid_on} onChange={x=>setPay({...pay,paid_on:x.target.value})}/></label><label>Reference<input value={pay.reference} onChange={x=>setPay({...pay,reference:x.target.value})}/></label><button className="btn" onClick={record}>Record payment</button></div>}<Err e={pe}/></Card>}</>}

function Stock({u}){const[d,go,e]=useLoad(()=>api('/stock'),[]),[g,setG]=useState({usage_date:today(),item:'',qty:'',used_for:''}),[er,setEr]=useState();
 const can=['admin','production'].includes(u.role),key=x=>[x.name,x.category,x.unit].join('||'),avail=(d?.stock||[]).filter(x=>x.remaining>0),it=avail.find(x=>key(x)===g.item);
 const use=async()=>{if(!it)return setEr('Choose the material used');try{await api('/stock/usage',{method:'POST',body:{usage_date:g.usage_date,name:it.name,category:it.category,unit:it.unit,qty:g.qty,used_for:g.used_for}});setG({...g,item:'',qty:'',used_for:''});setEr();go()}catch(x){setEr(x.message)}};
 return<><Err e={e}/><Card t="Stock in hand"><div className="tw"><table><thead><tr><th>Material</th><th>Category</th><th className="r">Purchased</th><th className="r">Used</th><th className="r">In stock</th><th className="r">Value</th><th>Level</th></tr></thead><tbody>
   {d?.stock.map(x=>{const[l,c]=x.remaining<=0?['Out of stock','bad']:x.remaining<=x.purchased*.15?['Low','warn']:['In stock','good'];return<tr key={key(x)}><td><b>{x.name}</b></td><td>{x.category}</td><td className="r">{x.purchased} {x.unit}</td><td className="r">{x.used} {x.unit}</td><td className="r"><b>{x.remaining} {x.unit}</b></td><td className="r">{inr(x.value)}</td><td><span className={'tag '+c}>{l}</span></td></tr>})}
   {d&&!d.stock.length&&<tr><td colSpan="7" className="muted">Stock appears here after a purchase bill is approved.</td></tr>}</tbody></table></div></Card>
  {can&&<Card t="Issue material to production"><div className="fg"><label>Date<input type="date" max={today()} value={g.usage_date} onChange={x=>setG({...g,usage_date:x.target.value})}/></label><label>Material<select value={g.item} onChange={x=>setG({...g,item:x.target.value})}><option value="">Choose…</option>{avail.map(x=><option key={key(x)} value={key(x)}>{x.name} – {x.remaining} {x.unit} left</option>)}</select></label>
    <Field l={'Quantity'+(it?` (${it.unit})`:'')}><input type="number" min="0" value={g.qty} onChange={x=>setG({...g,qty:x.target.value})}/></Field><label>Used for (job / order)<input value={g.used_for} onChange={x=>setG({...g,used_for:x.target.value})}/></label></div><Err e={er}/><button className="btn" onClick={use}>Save issue</button></Card>}
  <Card t="Issue history"><div className="tw"><table><thead><tr><th>Date</th><th>Material</th><th>Used for</th><th className="r">Quantity</th>{u.role==='admin'&&<th/>}</tr></thead><tbody>{d?.usage.map(r=><tr key={r.id}><td>{dmy(r.usage_date)}</td><td>{r.material_name}</td><td>{r.used_for}</td><td className="r">{r.quantity_kg} {r.unit}</td>
   {u.role==='admin'&&<td className="r"><AB k="danger" i="trash" onClick={async()=>{if(await ask({title:'Delete this issue entry?',text:'The material goes back into stock.',ok:'Delete',danger:true})){await api('/stock/usage/'+r.id,{method:'DELETE'});go()}}}>Delete</AB></td>}</tr>)}{d&&!d.usage.length&&<tr><td colSpan="5" className="muted">Nothing issued yet.</td></tr>}</tbody></table></div></Card></>}
,'i'));
   if(!m)continue;name=m[1];qty=m[2];unit=m[3];rate=m[4];amount=m[6];
  }
  name=name.replace(/^[\d.)-]+\s*/,'').replace(/\s{2,}/g,' ').trim();
  if(name.length<2||/^(total|tax|discount|round off)$/i.test(name))continue;
  const unitMap={NO:'NOS',PC:'PCS',KGS:'KG',GM:'G',L:'LTR',M:'MTR',SQM:'SQMTR',BAGS:'BAG'};
  unit=unitMap[unit.toUpperCase()]||unit.toUpperCase();
  const rowGst=defaultGst;
  const numeric=(v)=>String(v||'').replace(/,/g,'');
  const q=+numeric(qty),r=+numeric(rate),amt=+numeric(amount);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(r)||r<0)continue;
  // Some invoice formats print amount before rate; prefer the value that reconciles with qty × rate.
  if(amt>0&&Math.abs(q*r-amt)>Math.max(2,amt*.03)&&Math.abs(q*amt-r)<Math.max(2,r*.03)){const swap=rate;rate=amount;amount=swap}
  items.push({name,category:CATEGORIES[0],hsn,qty:numeric(qty),unit,rate:numeric(rate),gst:rowGst});
 }
 return{gstin,bill_date,bill_no,supplier,pan,phone,items,detected:{gstin:!!gstin,bill_date:!!bill_date,bill_no:!!bill_no,supplier:!!supplier,items:items.length>0,pan:!!pan,phone:!!phone},gstins};
}
async function prepareBillImage(file){
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const scale=Math.min(1,2800/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data;
  for(let i=0;i<px.length;i+=4){const gray=px[i]*.299+px[i+1]*.587+px[i+2]*.114,contrast=Math.max(0,Math.min(255,(gray-128)*1.28+128));px[i]=px[i+1]=px[i+2]=contrast}
  ctx.putImageData(data,0,0);return canvas;
 }finally{URL.revokeObjectURL(url)}
}

const Status=({s})=><span className={'tag '+(s==='approved'?'good':s==='rejected'?'bad':'warn')}>{s==='approved'?'Approved':s==='rejected'?'Rejected':'Waiting approval'}</span>;
const qtyText=items=>Object.entries(items.reduce((a,i)=>(a[i.unit]=r2((a[i.unit]||0)+i.qty),a),{})).map(([u,q])=>q+' '+u).join(', ');

async function decide(p,decision,after){
 let note='';if(decision==='rejected'){note=await ask({title:'Reject this purchase?',text:`${p.supplier} · ${inr(p.total)}`,input:'Reason for rejecting',ok:'Reject',danger:true,check:v=>v?'':'Write the reason'});if(note===null)return}
 else if(!await ask({title:'Approve this purchase?',text:`${p.supplier} · ${inr(p.total)} · ${qtyText(p.items)}`,ok:'Approve'}))return;
 try{await api(`/purchases/${p.id}/decision`,{method:'POST',body:{decision,note}});window.dispatchEvent(new Event('vilsun:badges'));after()}catch(e){notify(e.message,true)}}

export function Purchase({u}){const[tab,setTab]=useState('bill');
 return<><div className="ph"><h1>Purchase</h1><div className="row"><Link className="btn ghost" to="/purchase/new/request">New purchase request</Link><Link className="btn" to="/purchase/new/bill">Enter purchase bill</Link></div></div>
  <div className="tabs">{[['bill','Purchase bills'],['request','Purchase requests'],['stock','Stock & issue']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
  {tab==='stock'?<Stock u={u}/>:<Register kind={tab} u={u}/>}</>}

function Register({kind}){const[l,,e]=useLoad(()=>api('/purchases'),[]),[q,setQ]=useState(''),[st,setSt]=useState('');
 const rows=(l||[]).filter(p=>p.kind===kind&&(!st||p.status===st)&&(!q||(p.supplier+p.bill_no+p.gstin+p.items.map(i=>i.name).join()).toLowerCase().includes(q.toLowerCase())));
 const ok=rows.filter(p=>p.status==='approved'),total=ok.reduce((a,p)=>a+p.total,0),due=ok.reduce((a,p)=>a+(p.legacy_id?0:p.total-p.paid),0);
 return<><Err e={e}/>{kind==='bill'&&<div className="kpis three"><div className="kpi"><span>Approved purchases</span><b>{inr(total)}</b></div><div className="kpi bad"><span>To pay to suppliers</span><b>{inr(due)}</b></div><div className="kpi"><span>Waiting for approval</span><b>{(l||[]).filter(p=>p.status==='pending').length}</b></div></div>}
  <Card><div className="row filters"><input placeholder="Search supplier, bill no., GSTIN or item" value={q} onChange={x=>setQ(x.target.value)}/><select value={st} onChange={x=>setSt(x.target.value)}><option value="">All statuses</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
  <div className="tw"><table><thead><tr><th>Date</th><th>{kind==='bill'?'Bill no.':'Reference'}</th><th>Supplier</th><th>Quantity</th><th className="r">Amount</th><th>Status</th><th>Proof</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td>{dmy(p.bill_date)}</td><td><b>{p.bill_no||'PR-'+p.id}</b></td><td>{p.supplier}<small className="blk">{p.items.map(i=>i.name).join(', ')}</small></td><td>{qtyText(p.items)}</td><td className="r"><b>{inr(p.total)}</b></td><td><Status s={p.status}/></td><td>{p.proof_file_id?'📎':'—'}</td><td className="r"><Link className="ab edit" to={'/purchase/'+p.id}>Open</Link></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="8" className="muted">{kind==='bill'?'No purchase bills here yet.':'No purchase requests here yet.'}</td></tr>}</tbody></table></div></Card></>}

export function Approvals(){const[l,go,e]=useLoad(()=>api('/purchases'),[]),rows=(l||[]).filter(p=>p.status==='pending');
 return<><div className="ph"><h1>Approvals</h1></div><p className="muted">Purchases sent by your team. Nothing is added to stock until you approve it.</p><Err e={e}/>
  {rows.map(p=><Card key={p.id}><div className="ch"><h3>{p.kind==='request'?'Purchase request':'Bill '+p.bill_no} · {p.supplier}</h3><b>{inr(p.total)}</b></div>
   <p>{p.items.map(i=>`${i.name} – ${i.qty} ${i.unit} × ${inr(i.rate)}`).join('; ')}</p><p className="muted tiny">Sent by {p.created_name||'—'} · dated {dmy(p.bill_date)}{p.note&&' · '+p.note}{p.proof_file_id?' · proof attached':p.kind==='bill'?' · no proof attached':''}</p>
   <div className="row"><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button><Link className="ab edit" to={'/purchase/'+p.id}>View details</Link></div></Card>)}
  {l&&!rows.length&&<Card><p className="muted">Nothing is waiting for your approval.</p></Card>}</>}

const blankItem={name:'',category:CATEGORIES[0],hsn:'',qty:'',unit:'NOS',rate:'',gst:18};
export function PurchaseForm(){const{kind,id}=useParams(),nav=useNavigate(),from=useLocation().state?.from;
 const[old,,oe]=useLoad(()=>id?api('/purchases/'+id):Promise.resolve(null),[id]);
 if(oe)return<Err e={oe}/>;if(id&&!old)return<p>Loading…</p>;
 return<Form kind={kind||old.kind} old={old} from={from} nav={nav}/>}
function Form({kind,old,from,nav}){const src=old||from;
 const[f,setF]=useState(()=>({kind,supplier:src?.supplier||'',address:src?.address||'',gstin:src?.gstin||'',pan:src?.pan||'',phone:src?.phone||'',email:src?.email||'',bill_no:old?.bill_no||'',bill_date:old?.bill_date||today(),due_date:old?.due_date||'',
  place_of_supply:src?.place_of_supply||'Maharashtra (27)',intra:src?!!src.intra:true,bank:src?.bank||{},note:src?.note||'',request_id:from?.id||old?.request_id||null,items:src?.items||[blankItem]}));
 const[proof,setProof]=useState(null),[e,setE]=useState(),[busy,setBusy]=useState(false),[scanning,setScanning]=useState(false),[ocrText,setOcrText]=useState(''),[parties]=useLoad(()=>api('/parties').catch(()=>[]),[]);
 const set=(k,v)=>setF(p=>({...p,[k]:v})),it=(i,k,v)=>set('items',f.items.map((x,n)=>n===i?{...x,[k]:v}:x)),bk=(k,v)=>set('bank',{...f.bank,[k]:v});
 const taxable=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0)),0)),tax=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0))*(+i.gst||0)/100,0)),total=r2(taxable+tax);
 const fill=r=>setF(p=>{const d=r.details||{};return{...p,pan:r.pan,place_of_supply:`${r.state} (${r.state_code})`,intra:r.state_code==='27',supplier:d.name||p.supplier,address:d.address||p.address,phone:d.phone||p.phone,email:d.email||p.email}});
 const save=async()=>{if(!f.supplier.trim())return setE('Enter the supplier name');if(kind==='bill'&&!f.bill_no.trim())return setE('Enter the supplier’s bill number');
  if(!f.items.some(i=>i.name.trim()&&+i.qty>0&&i.rate!==''))return setE('Add at least one item with quantity and rate');
  setBusy(true);try{const r=await api(old?'/purchases/'+old.id:'/purchases',{method:old?'PUT':'POST',body:{...f,proof},quiet:true});window.dispatchEvent(new Event('vilsun:badges'));await done(kind==='request'?'Purchase request saved successfully':'Purchase bill saved successfully',r.msg);nav('/purchase')}catch(x){setE(x.message);setBusy(false)}};
 const pick=async file=>{if(!file)return;try{setProof(await toUpload(file));setE()}catch(x){setE(x.message)}}; const scanBill=async file=>{if(!file)return;if(!file.type.startsWith('image/'))return setE('Choose a bill photo (JPG, PNG or WEBP) for automatic reading.');setE();setScanning(true);try{setProof(await toUpload(file));const image=await prepareBillImage(file),worker=await createWorker('eng');try{const passes=[];for(const mode of ['6','4','11']){await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});passes.push(await worker.recognize(image))}const ranked=passes.sort((a,b)=>(b.data.confidence||0)-(a.data.confidence||0)),text=[...new Set(ranked.map(x=>x.data.text||'').flatMap(t=>t.split(/\r?\n/).map(z=>z.trim()).filter(Boolean)))].join('\n');setOcrText(text);const v=parseBillText(text),known=(parties||[]).find(p=>v.gstin&&String(p.gstin||'').replace(/\s/g,'').toUpperCase()===v.gstin.replace(/\s/g,'').toUpperCase());setF(p=>({...p,supplier:p.supplier||known?.name||v.supplier,gstin:p.gstin||v.gstin,address:p.address||known?.address||'',phone:p.phone||known?.phone||v.phone,email:p.email||known?.email||'',pan:p.pan||known?.pan||v.pan,bill_no:p.bill_no||v.bill_no,bill_date:v.bill_date||p.bill_date,items:v.items.length?[...v.items,...(p.items||[]).filter(old=>old.name&&!v.items.some(n=>n.name.toLowerCase()===old.name.toLowerCase()))]:p.items,intra:v.gstin?v.gstin.startsWith('27'):p.intra}));const found=Object.values(v.detected).filter(Boolean).length;const missing=Object.entries(v.detected).filter(([,ok])=>!ok).map(([k])=>({gstin:'GSTIN',bill_date:'bill date',bill_no:'bill number',supplier:'supplier name',items:'item rows',pan:'PAN',phone:'phone'}[k]));if(v.items.length)notify('Read '+found+'/7 bill fields and found '+v.items.length+' item row(s). Please verify all values and taxes before saving.');else notify('Read '+found+'/7 bill fields. Item rows were not clear enough; add or correct them manually.');if(missing.length)notify('Not detected: '+missing.join(', ')+'. Please complete these fields manually.')}finally{await worker.terminate()}}catch(x){setE('Could not read this image. Use a clear, straight, well-lit photo showing the full bill. '+x.message)}finally{setScanning(false)}};
 const I=(l,k,p={})=><label>{l}<input value={f[k]||''} onChange={x=>set(k,x.target.value)} {...p}/></label>;
 return<><div className="ph"><h1>{old?'Edit':'New'} {kind==='request'?'purchase request':'purchase bill'}</h1></div>
  <Card t="Scan supplier bill" ><div className="fg"><label className="upload full">Take a photo or choose a bill image<input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={x=>scanBill(x.target.files[0])}/></label><p className="muted tiny full">{scanning?"Reading bill image…":"We will try to detect supplier, GSTIN, bill number, date and item lines. Check every extracted value before saving."}</p>{ocrText&&<details className="full"><summary>View scanned text</summary><textarea rows="5" readOnly value={ocrText}/></details>}</div></Card><Card t="Supplier"><div className="fg"><label>Supplier GSTIN<GstinInput value={f.gstin} onChange={v=>set('gstin',v)} onFill={fill}/></label>
   <label>Supplier name *<Suggest title="LIST OF SUPPLIERS" value={f.supplier} onChange={v=>set('supplier',v)} list={q=>(parties||[]).filter(p=>p.type!=='customer'&&(!q||p.name.toLowerCase().includes(q))).map(p=>({t:p.name,s:p.gstin||'',p}))} onPick={({p})=>setF(x=>({...x,supplier:p.name,address:p.address||'',gstin:p.gstin||'',phone:p.phone||'',email:p.email||'',intra:p.gstin?p.gstin.startsWith('27'):x.intra}))}/></label>
   {I('Address','address')}{I('PAN','pan')}{I('Phone','phone')}{I('Email','email')}{I('Place of supply','place_of_supply')}</div></Card>
  <Card t="Bill details"><div className="fg">{I(kind==='bill'?'Supplier bill / invoice no. *':'Reference (optional)','bill_no')}{I(kind==='bill'?'Bill date *':'Request date *','bill_date',{type:'date',max:today()})}{I(kind==='bill'?'Due date':'Needed by','due_date',{type:'date'})}
   <label>Tax type<select value={f.intra?1:0} onChange={x=>set('intra',x.target.value==='1')}><option value="1">Same state (CGST + SGST)</option><option value="0">Other state (IGST)</option></select></label></div></Card>
  <Card t="Items" right={<button className="btn ghost sm" onClick={()=>set('items',[...f.items,blankItem])}>Add item</button>}><div className="tw"><table className="edit items-edit"><thead><tr><th>Item / material *</th><th>Category</th><th>HSN/SAC</th><th>Qty *</th><th>Unit</th><th>Rate (₹) *</th><th>GST %</th><th className="r">Amount</th><th/></tr></thead><tbody>
   {f.items.map((x,i)=><tr key={i}><td><input value={x.name} onChange={v=>it(i,'name',v.target.value)}/></td><td><select value={x.category} onChange={v=>it(i,'category',v.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input value={x.hsn} onChange={v=>it(i,'hsn',v.target.value.replace(/\D/g,'').slice(0,8))}/></td><td><input type="number" min="0" value={x.qty} onChange={v=>it(i,'qty',v.target.value)}/></td><td><select value={x.unit} onChange={v=>it(i,'unit',v.target.value)}>{UOMS.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input type="number" min="0" value={x.rate} onChange={v=>it(i,'rate',v.target.value)}/></td><td><select value={x.gst} onChange={v=>it(i,'gst',+v.target.value)}>{[0,5,12,18,28,40].map(g=><option key={g}>{g}</option>)}</select></td><td className="r">{inr((+x.qty||0)*(+x.rate||0))}</td><td>{f.items.length>1&&<button className="x" aria-label="Remove item" onClick={()=>set('items',f.items.filter((_,n)=>n!==i))}>✕</button>}</td></tr>)}</tbody></table></div></Card>
  <div className="grid2"><Card t="Supplier bank details and note"><div className="fg">{[['Bank name','name'],['Branch','branch'],['Account name','holder'],['Account number','account'],['IFSC','ifsc']].map(([l,k])=><label key={k}>{l}<input value={f.bank[k]||''} onChange={x=>bk(k,x.target.value)}/></label>)}</div>
    <label className="full">Note / terms<textarea rows="2" value={f.note} onChange={x=>set('note',x.target.value)}/></label>
    <label className="upload">{kind==='bill'?'Proof photo or PDF of the bill':'Attach quotation or photo (optional)'}<input type="file" accept="image/*,application/pdf" onChange={x=>pick(x.target.files[0])}/></label>
    {proof?<p className="ok">✓ {proof.name} ready to upload</p>:old?.proof_file_id?<p className="muted tiny">A proof is already attached. Choose a file only to replace it.</p>:null}
    {proof?.data.startsWith('data:image')&&<img className="preview" src={proof.data} alt="Bill proof preview"/>}</Card>
   <Card t="Summary">{[['Taxable value',taxable],...(f.intra?[['CGST',tax/2],['SGST',tax/2]]:[['IGST',tax]])].map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(total)}</b></div><Err e={e}/><button className="btn wide" disabled={busy} onClick={save}>{busy?'Saving…':'Save'}</button></Card></div></>}

export function PurchaseView({u}){const{id}=useParams(),nav=useNavigate(),[p,go,e]=useLoad(()=>api('/purchases/'+id),[id]);const[pay,setPay]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!p)return<p>Loading…</p>;const bal=p.total-p.paid,admin=u.role==='admin';
 const record=async()=>{try{await api(`/purchases/${p.id}/payments`,{method:'POST',body:pay});setPay({...pay,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 const del=async()=>{if(!await ask({title:'Delete this purchase entry?',text:'It is removed from stock and reports. This cannot be undone.',ok:'Delete',danger:true}))return;await api('/purchases/'+p.id,{method:'DELETE'});nav('/purchase')};
 const F=(l,v)=>v?<div><b>{l}</b><span>{v}</span></div>:null;
 return<><Link className="back" to="/purchase">← Back to purchase</Link><div className="ph"><h1>{p.kind==='request'?'Purchase request PR-'+p.id:'Bill '+p.bill_no}</h1><div className="row"><Status s={p.status}/>
   {admin&&p.status==='pending'&&<><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button></>}
   {(admin||p.status!=='approved')&&<Link className="btn ghost" to={`/purchase/${p.id}/edit`}>Edit</Link>}
   {p.kind==='request'&&p.status==='approved'&&<Link className="btn" to="/purchase/new/bill" state={{from:p}}>Enter the bill for this</Link>}{admin&&<AB k="danger" i="trash" onClick={del}>Delete</AB>}</div></div>
  {p.status==='rejected'&&<p className="note">Rejected by {p.decided_name}: {p.decision_note}. Edit and save to send it again.</p>}
  <Card t="Supplier and bill"><div className="facts">{F('Supplier',p.supplier)}{F('GSTIN',p.gstin)}{F('PAN',p.pan)}{F('Address',p.address)}{F('Phone',p.phone)}{F('Email',p.email)}{F('Place of supply',p.place_of_supply)}{F('Date',dmy(p.bill_date))}{F('Due date',dmy(p.due_date))}{F('Entered by',p.created_name)}{F(p.status==='rejected'?'Rejected by':'Approved by',p.status!=='pending'&&p.decided_name)}
   {F('Bank',[p.bank?.name,p.bank?.branch].filter(Boolean).join(', '))}{F('Account',[p.bank?.holder,p.bank?.account].filter(Boolean).join(' · '))}{F('IFSC',p.bank?.ifsc)}{F('Note',p.note)}</div></Card>
  <Card t="Items"><div className="tw"><table><thead><tr><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST %</th></tr></thead><tbody>{p.items.map((i,n)=><tr key={n}><td><b>{i.name}</b><small className="blk">{i.category}</small></td><td>{i.hsn}</td><td className="r">{i.qty} {i.unit}</td><td className="r">{inr(i.rate)}</td><td className="r">{inr(i.qty*i.rate)}</td><td className="r">{i.gst}%</td></tr>)}</tbody></table></div>
   {[['Taxable value',p.taxable],['CGST',p.cgst],['SGST',p.sgst],['IGST',p.igst]].filter(x=>x[1]).map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(p.total)}</b></div></Card>
  <Card t="Proof">{p.proof_file_id?<FileView id={p.proof_file_id} name="Purchase bill proof" mime="image/jpeg"/>:<p className="muted">No photo or PDF attached. Use Edit to add one.</p>}</Card>
  {p.kind==='bill'&&p.status==='approved'&&!p.legacy_id&&<Card t={`Payments to supplier · balance ${inr(bal)}`}>{p.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div></div>)}
   {bal>.005&&['admin','accounts'].includes(u.role)&&<div className="fg pay"><label>Amount<input type="number" value={pay.amount} placeholder={r2(bal)} onChange={x=>setPay({...pay,amount:x.target.value})}/></label><label>Mode<select value={pay.mode} onChange={x=>setPay({...pay,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label><label>Date<input type="date" max={today()} value={pay.paid_on} onChange={x=>setPay({...pay,paid_on:x.target.value})}/></label><label>Reference<input value={pay.reference} onChange={x=>setPay({...pay,reference:x.target.value})}/></label><button className="btn" onClick={record}>Record payment</button></div>}<Err e={pe}/></Card>}</>}

function Stock({u}){const[d,go,e]=useLoad(()=>api('/stock'),[]),[g,setG]=useState({usage_date:today(),item:'',qty:'',used_for:''}),[er,setEr]=useState();
 const can=['admin','production'].includes(u.role),key=x=>[x.name,x.category,x.unit].join('||'),avail=(d?.stock||[]).filter(x=>x.remaining>0),it=avail.find(x=>key(x)===g.item);
 const use=async()=>{if(!it)return setEr('Choose the material used');try{await api('/stock/usage',{method:'POST',body:{usage_date:g.usage_date,name:it.name,category:it.category,unit:it.unit,qty:g.qty,used_for:g.used_for}});setG({...g,item:'',qty:'',used_for:''});setEr();go()}catch(x){setEr(x.message)}};
 return<><Err e={e}/><Card t="Stock in hand"><div className="tw"><table><thead><tr><th>Material</th><th>Category</th><th className="r">Purchased</th><th className="r">Used</th><th className="r">In stock</th><th className="r">Value</th><th>Level</th></tr></thead><tbody>
   {d?.stock.map(x=>{const[l,c]=x.remaining<=0?['Out of stock','bad']:x.remaining<=x.purchased*.15?['Low','warn']:['In stock','good'];return<tr key={key(x)}><td><b>{x.name}</b></td><td>{x.category}</td><td className="r">{x.purchased} {x.unit}</td><td className="r">{x.used} {x.unit}</td><td className="r"><b>{x.remaining} {x.unit}</b></td><td className="r">{inr(x.value)}</td><td><span className={'tag '+c}>{l}</span></td></tr>})}
   {d&&!d.stock.length&&<tr><td colSpan="7" className="muted">Stock appears here after a purchase bill is approved.</td></tr>}</tbody></table></div></Card>
  {can&&<Card t="Issue material to production"><div className="fg"><label>Date<input type="date" max={today()} value={g.usage_date} onChange={x=>setG({...g,usage_date:x.target.value})}/></label><label>Material<select value={g.item} onChange={x=>setG({...g,item:x.target.value})}><option value="">Choose…</option>{avail.map(x=><option key={key(x)} value={key(x)}>{x.name} – {x.remaining} {x.unit} left</option>)}</select></label>
    <Field l={'Quantity'+(it?` (${it.unit})`:'')}><input type="number" min="0" value={g.qty} onChange={x=>setG({...g,qty:x.target.value})}/></Field><label>Used for (job / order)<input value={g.used_for} onChange={x=>setG({...g,used_for:x.target.value})}/></label></div><Err e={er}/><button className="btn" onClick={use}>Save issue</button></Card>}
  <Card t="Issue history"><div className="tw"><table><thead><tr><th>Date</th><th>Material</th><th>Used for</th><th className="r">Quantity</th>{u.role==='admin'&&<th/>}</tr></thead><tbody>{d?.usage.map(r=><tr key={r.id}><td>{dmy(r.usage_date)}</td><td>{r.material_name}</td><td>{r.used_for}</td><td className="r">{r.quantity_kg} {r.unit}</td>
   {u.role==='admin'&&<td className="r"><AB k="danger" i="trash" onClick={async()=>{if(await ask({title:'Delete this issue entry?',text:'The material goes back into stock.',ok:'Delete',danger:true})){await api('/stock/usage/'+r.id,{method:'DELETE'});go()}}}>Delete</AB></td>}</tr>)}{d&&!d.usage.length&&<tr><td colSpan="5" className="muted">Nothing issued yet.</td></tr>}</tbody></table></div></Card></>}
,'i'));
  let name,hsn='',qty,unit,rate,amount;
  if(m){name=m[1];hsn=m[2];qty=m[3];unit=m[4];rate=m[5];amount=m[7]}
  else{
   m=raw.match(new RegExp('^(.+?)\\s+([\\d,]+(?:\\.\\d+)?)\\s*('+unitPattern+')\\s+([\\d,]+(?:\\.\\d+)?)\\s+(?:('+unitPattern+')\\s+)?([\\d,]+(?:\\.\\d{1,2})?)$','i'));
   if(!m)continue;name=m[1];qty=m[2];unit=m[3];rate=m[4];amount=m[6];
  }
  name=name.replace(/^[\d.)-]+\s*/,'').replace(/\s{2,}/g,' ').trim();
  if(name.length<2||/^(total|tax|discount|round off)$/i.test(name))continue;
  const unitMap={NO:'NOS',PC:'PCS',KGS:'KG',GM:'G',L:'LTR',M:'MTR',SQM:'SQMTR',BAGS:'BAG'};
  unit=unitMap[unit.toUpperCase()]||unit.toUpperCase();
  const rowGst=defaultGst;
  const numeric=(v)=>String(v||'').replace(/,/g,'');
  const q=+numeric(qty),r=+numeric(rate),amt=+numeric(amount);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(r)||r<0)continue;
  // Some invoice formats print amount before rate; prefer the value that reconciles with qty × rate.
  if(amt>0&&Math.abs(q*r-amt)>Math.max(2,amt*.03)&&Math.abs(q*amt-r)<Math.max(2,r*.03)){const swap=rate;rate=amount;amount=swap}
  items.push({name,category:CATEGORIES[0],hsn,qty:numeric(qty),unit,rate:numeric(rate),gst:rowGst});
 }
 return{gstin,bill_date,bill_no,supplier,pan,phone,items,detected:{gstin:!!gstin,bill_date:!!bill_date,bill_no:!!bill_no,supplier:!!supplier,items:items.length>0,pan:!!pan,phone:!!phone},gstins};
}
async function prepareBillImage(file){
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const scale=Math.min(1,2800/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data;
  for(let i=0;i<px.length;i+=4){const gray=px[i]*.299+px[i+1]*.587+px[i+2]*.114,contrast=Math.max(0,Math.min(255,(gray-128)*1.28+128));px[i]=px[i+1]=px[i+2]=contrast}
  ctx.putImageData(data,0,0);return canvas;
 }finally{URL.revokeObjectURL(url)}
}

const Status=({s})=><span className={'tag '+(s==='approved'?'good':s==='rejected'?'bad':'warn')}>{s==='approved'?'Approved':s==='rejected'?'Rejected':'Waiting approval'}</span>;
const qtyText=items=>Object.entries(items.reduce((a,i)=>(a[i.unit]=r2((a[i.unit]||0)+i.qty),a),{})).map(([u,q])=>q+' '+u).join(', ');

async function decide(p,decision,after){
 let note='';if(decision==='rejected'){note=await ask({title:'Reject this purchase?',text:`${p.supplier} · ${inr(p.total)}`,input:'Reason for rejecting',ok:'Reject',danger:true,check:v=>v?'':'Write the reason'});if(note===null)return}
 else if(!await ask({title:'Approve this purchase?',text:`${p.supplier} · ${inr(p.total)} · ${qtyText(p.items)}`,ok:'Approve'}))return;
 try{await api(`/purchases/${p.id}/decision`,{method:'POST',body:{decision,note}});window.dispatchEvent(new Event('vilsun:badges'));after()}catch(e){notify(e.message,true)}}

export function Purchase({u}){const[tab,setTab]=useState('bill');
 return<><div className="ph"><h1>Purchase</h1><div className="row"><Link className="btn ghost" to="/purchase/new/request">New purchase request</Link><Link className="btn" to="/purchase/new/bill">Enter purchase bill</Link></div></div>
  <div className="tabs">{[['bill','Purchase bills'],['request','Purchase requests'],['stock','Stock & issue']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
  {tab==='stock'?<Stock u={u}/>:<Register kind={tab} u={u}/>}</>}

function Register({kind}){const[l,,e]=useLoad(()=>api('/purchases'),[]),[q,setQ]=useState(''),[st,setSt]=useState('');
 const rows=(l||[]).filter(p=>p.kind===kind&&(!st||p.status===st)&&(!q||(p.supplier+p.bill_no+p.gstin+p.items.map(i=>i.name).join()).toLowerCase().includes(q.toLowerCase())));
 const ok=rows.filter(p=>p.status==='approved'),total=ok.reduce((a,p)=>a+p.total,0),due=ok.reduce((a,p)=>a+(p.legacy_id?0:p.total-p.paid),0);
 return<><Err e={e}/>{kind==='bill'&&<div className="kpis three"><div className="kpi"><span>Approved purchases</span><b>{inr(total)}</b></div><div className="kpi bad"><span>To pay to suppliers</span><b>{inr(due)}</b></div><div className="kpi"><span>Waiting for approval</span><b>{(l||[]).filter(p=>p.status==='pending').length}</b></div></div>}
  <Card><div className="row filters"><input placeholder="Search supplier, bill no., GSTIN or item" value={q} onChange={x=>setQ(x.target.value)}/><select value={st} onChange={x=>setSt(x.target.value)}><option value="">All statuses</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
  <div className="tw"><table><thead><tr><th>Date</th><th>{kind==='bill'?'Bill no.':'Reference'}</th><th>Supplier</th><th>Quantity</th><th className="r">Amount</th><th>Status</th><th>Proof</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td>{dmy(p.bill_date)}</td><td><b>{p.bill_no||'PR-'+p.id}</b></td><td>{p.supplier}<small className="blk">{p.items.map(i=>i.name).join(', ')}</small></td><td>{qtyText(p.items)}</td><td className="r"><b>{inr(p.total)}</b></td><td><Status s={p.status}/></td><td>{p.proof_file_id?'📎':'—'}</td><td className="r"><Link className="ab edit" to={'/purchase/'+p.id}>Open</Link></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="8" className="muted">{kind==='bill'?'No purchase bills here yet.':'No purchase requests here yet.'}</td></tr>}</tbody></table></div></Card></>}

export function Approvals(){const[l,go,e]=useLoad(()=>api('/purchases'),[]),rows=(l||[]).filter(p=>p.status==='pending');
 return<><div className="ph"><h1>Approvals</h1></div><p className="muted">Purchases sent by your team. Nothing is added to stock until you approve it.</p><Err e={e}/>
  {rows.map(p=><Card key={p.id}><div className="ch"><h3>{p.kind==='request'?'Purchase request':'Bill '+p.bill_no} · {p.supplier}</h3><b>{inr(p.total)}</b></div>
   <p>{p.items.map(i=>`${i.name} – ${i.qty} ${i.unit} × ${inr(i.rate)}`).join('; ')}</p><p className="muted tiny">Sent by {p.created_name||'—'} · dated {dmy(p.bill_date)}{p.note&&' · '+p.note}{p.proof_file_id?' · proof attached':p.kind==='bill'?' · no proof attached':''}</p>
   <div className="row"><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button><Link className="ab edit" to={'/purchase/'+p.id}>View details</Link></div></Card>)}
  {l&&!rows.length&&<Card><p className="muted">Nothing is waiting for your approval.</p></Card>}</>}

const blankItem={name:'',category:CATEGORIES[0],hsn:'',qty:'',unit:'NOS',rate:'',gst:18};
export function PurchaseForm(){const{kind,id}=useParams(),nav=useNavigate(),from=useLocation().state?.from;
 const[old,,oe]=useLoad(()=>id?api('/purchases/'+id):Promise.resolve(null),[id]);
 if(oe)return<Err e={oe}/>;if(id&&!old)return<p>Loading…</p>;
 return<Form kind={kind||old.kind} old={old} from={from} nav={nav}/>}
function Form({kind,old,from,nav}){const src=old||from;
 const[f,setF]=useState(()=>({kind,supplier:src?.supplier||'',address:src?.address||'',gstin:src?.gstin||'',pan:src?.pan||'',phone:src?.phone||'',email:src?.email||'',bill_no:old?.bill_no||'',bill_date:old?.bill_date||today(),due_date:old?.due_date||'',
  place_of_supply:src?.place_of_supply||'Maharashtra (27)',intra:src?!!src.intra:true,bank:src?.bank||{},note:src?.note||'',request_id:from?.id||old?.request_id||null,items:src?.items||[blankItem]}));
 const[proof,setProof]=useState(null),[e,setE]=useState(),[busy,setBusy]=useState(false),[scanning,setScanning]=useState(false),[ocrText,setOcrText]=useState(''),[parties]=useLoad(()=>api('/parties').catch(()=>[]),[]);
 const set=(k,v)=>setF(p=>({...p,[k]:v})),it=(i,k,v)=>set('items',f.items.map((x,n)=>n===i?{...x,[k]:v}:x)),bk=(k,v)=>set('bank',{...f.bank,[k]:v});
 const taxable=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0)),0)),tax=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0))*(+i.gst||0)/100,0)),total=r2(taxable+tax);
 const fill=r=>setF(p=>{const d=r.details||{};return{...p,pan:r.pan,place_of_supply:`${r.state} (${r.state_code})`,intra:r.state_code==='27',supplier:d.name||p.supplier,address:d.address||p.address,phone:d.phone||p.phone,email:d.email||p.email}});
 const save=async()=>{if(!f.supplier.trim())return setE('Enter the supplier name');if(kind==='bill'&&!f.bill_no.trim())return setE('Enter the supplier’s bill number');
  if(!f.items.some(i=>i.name.trim()&&+i.qty>0&&i.rate!==''))return setE('Add at least one item with quantity and rate');
  setBusy(true);try{const r=await api(old?'/purchases/'+old.id:'/purchases',{method:old?'PUT':'POST',body:{...f,proof},quiet:true});window.dispatchEvent(new Event('vilsun:badges'));await done(kind==='request'?'Purchase request saved successfully':'Purchase bill saved successfully',r.msg);nav('/purchase')}catch(x){setE(x.message);setBusy(false)}};
 const pick=async file=>{if(!file)return;try{setProof(await toUpload(file));setE()}catch(x){setE(x.message)}}; const scanBill=async file=>{if(!file)return;if(!file.type.startsWith('image/'))return setE('Choose a bill photo (JPG, PNG or WEBP) for automatic reading.');setE();setScanning(true);try{setProof(await toUpload(file));const image=await prepareBillImage(file),worker=await createWorker('eng');try{const passes=[];for(const mode of ['6','4','11']){await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});passes.push(await worker.recognize(image))}const ranked=passes.sort((a,b)=>(b.data.confidence||0)-(a.data.confidence||0)),text=[...new Set(ranked.map(x=>x.data.text||'').flatMap(t=>t.split(/\r?\n/).map(z=>z.trim()).filter(Boolean)))].join('\n');setOcrText(text);const v=parseBillText(text),known=(parties||[]).find(p=>v.gstin&&String(p.gstin||'').replace(/\s/g,'').toUpperCase()===v.gstin.replace(/\s/g,'').toUpperCase());setF(p=>({...p,supplier:p.supplier||known?.name||v.supplier,gstin:p.gstin||v.gstin,address:p.address||known?.address||'',phone:p.phone||known?.phone||v.phone,email:p.email||known?.email||'',pan:p.pan||known?.pan||v.pan,bill_no:p.bill_no||v.bill_no,bill_date:v.bill_date||p.bill_date,items:v.items.length?[...v.items,...(p.items||[]).filter(old=>old.name&&!v.items.some(n=>n.name.toLowerCase()===old.name.toLowerCase()))]:p.items,intra:v.gstin?v.gstin.startsWith('27'):p.intra}));const found=Object.values(v.detected).filter(Boolean).length;const missing=Object.entries(v.detected).filter(([,ok])=>!ok).map(([k])=>({gstin:'GSTIN',bill_date:'bill date',bill_no:'bill number',supplier:'supplier name',items:'item rows',pan:'PAN',phone:'phone'}[k]));if(v.items.length)notify('Read '+found+'/7 bill fields and found '+v.items.length+' item row(s). Please verify all values and taxes before saving.');else notify('Read '+found+'/7 bill fields. Item rows were not clear enough; add or correct them manually.');if(missing.length)notify('Not detected: '+missing.join(', ')+'. Please complete these fields manually.')}finally{await worker.terminate()}}catch(x){setE('Could not read this image. Use a clear, straight, well-lit photo showing the full bill. '+x.message)}finally{setScanning(false)}};
 const I=(l,k,p={})=><label>{l}<input value={f[k]||''} onChange={x=>set(k,x.target.value)} {...p}/></label>;
 return<><div className="ph"><h1>{old?'Edit':'New'} {kind==='request'?'purchase request':'purchase bill'}</h1></div>
  <Card t="Scan supplier bill" ><div className="fg"><label className="upload full">Take a photo or choose a bill image<input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={x=>scanBill(x.target.files[0])}/></label><p className="muted tiny full">{scanning?"Reading bill image…":"We will try to detect supplier, GSTIN, bill number, date and item lines. Check every extracted value before saving."}</p>{ocrText&&<details className="full"><summary>View scanned text</summary><textarea rows="5" readOnly value={ocrText}/></details>}</div></Card><Card t="Supplier"><div className="fg"><label>Supplier GSTIN<GstinInput value={f.gstin} onChange={v=>set('gstin',v)} onFill={fill}/></label>
   <label>Supplier name *<Suggest title="LIST OF SUPPLIERS" value={f.supplier} onChange={v=>set('supplier',v)} list={q=>(parties||[]).filter(p=>p.type!=='customer'&&(!q||p.name.toLowerCase().includes(q))).map(p=>({t:p.name,s:p.gstin||'',p}))} onPick={({p})=>setF(x=>({...x,supplier:p.name,address:p.address||'',gstin:p.gstin||'',phone:p.phone||'',email:p.email||'',intra:p.gstin?p.gstin.startsWith('27'):x.intra}))}/></label>
   {I('Address','address')}{I('PAN','pan')}{I('Phone','phone')}{I('Email','email')}{I('Place of supply','place_of_supply')}</div></Card>
  <Card t="Bill details"><div className="fg">{I(kind==='bill'?'Supplier bill / invoice no. *':'Reference (optional)','bill_no')}{I(kind==='bill'?'Bill date *':'Request date *','bill_date',{type:'date',max:today()})}{I(kind==='bill'?'Due date':'Needed by','due_date',{type:'date'})}
   <label>Tax type<select value={f.intra?1:0} onChange={x=>set('intra',x.target.value==='1')}><option value="1">Same state (CGST + SGST)</option><option value="0">Other state (IGST)</option></select></label></div></Card>
  <Card t="Items" right={<button className="btn ghost sm" onClick={()=>set('items',[...f.items,blankItem])}>Add item</button>}><div className="tw"><table className="edit items-edit"><thead><tr><th>Item / material *</th><th>Category</th><th>HSN/SAC</th><th>Qty *</th><th>Unit</th><th>Rate (₹) *</th><th>GST %</th><th className="r">Amount</th><th/></tr></thead><tbody>
   {f.items.map((x,i)=><tr key={i}><td><input value={x.name} onChange={v=>it(i,'name',v.target.value)}/></td><td><select value={x.category} onChange={v=>it(i,'category',v.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input value={x.hsn} onChange={v=>it(i,'hsn',v.target.value.replace(/\D/g,'').slice(0,8))}/></td><td><input type="number" min="0" value={x.qty} onChange={v=>it(i,'qty',v.target.value)}/></td><td><select value={x.unit} onChange={v=>it(i,'unit',v.target.value)}>{UOMS.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input type="number" min="0" value={x.rate} onChange={v=>it(i,'rate',v.target.value)}/></td><td><select value={x.gst} onChange={v=>it(i,'gst',+v.target.value)}>{[0,5,12,18,28,40].map(g=><option key={g}>{g}</option>)}</select></td><td className="r">{inr((+x.qty||0)*(+x.rate||0))}</td><td>{f.items.length>1&&<button className="x" aria-label="Remove item" onClick={()=>set('items',f.items.filter((_,n)=>n!==i))}>✕</button>}</td></tr>)}</tbody></table></div></Card>
  <div className="grid2"><Card t="Supplier bank details and note"><div className="fg">{[['Bank name','name'],['Branch','branch'],['Account name','holder'],['Account number','account'],['IFSC','ifsc']].map(([l,k])=><label key={k}>{l}<input value={f.bank[k]||''} onChange={x=>bk(k,x.target.value)}/></label>)}</div>
    <label className="full">Note / terms<textarea rows="2" value={f.note} onChange={x=>set('note',x.target.value)}/></label>
    <label className="upload">{kind==='bill'?'Proof photo or PDF of the bill':'Attach quotation or photo (optional)'}<input type="file" accept="image/*,application/pdf" onChange={x=>pick(x.target.files[0])}/></label>
    {proof?<p className="ok">✓ {proof.name} ready to upload</p>:old?.proof_file_id?<p className="muted tiny">A proof is already attached. Choose a file only to replace it.</p>:null}
    {proof?.data.startsWith('data:image')&&<img className="preview" src={proof.data} alt="Bill proof preview"/>}</Card>
   <Card t="Summary">{[['Taxable value',taxable],...(f.intra?[['CGST',tax/2],['SGST',tax/2]]:[['IGST',tax]])].map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(total)}</b></div><Err e={e}/><button className="btn wide" disabled={busy} onClick={save}>{busy?'Saving…':'Save'}</button></Card></div></>}

export function PurchaseView({u}){const{id}=useParams(),nav=useNavigate(),[p,go,e]=useLoad(()=>api('/purchases/'+id),[id]);const[pay,setPay]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!p)return<p>Loading…</p>;const bal=p.total-p.paid,admin=u.role==='admin';
 const record=async()=>{try{await api(`/purchases/${p.id}/payments`,{method:'POST',body:pay});setPay({...pay,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 const del=async()=>{if(!await ask({title:'Delete this purchase entry?',text:'It is removed from stock and reports. This cannot be undone.',ok:'Delete',danger:true}))return;await api('/purchases/'+p.id,{method:'DELETE'});nav('/purchase')};
 const F=(l,v)=>v?<div><b>{l}</b><span>{v}</span></div>:null;
 return<><Link className="back" to="/purchase">← Back to purchase</Link><div className="ph"><h1>{p.kind==='request'?'Purchase request PR-'+p.id:'Bill '+p.bill_no}</h1><div className="row"><Status s={p.status}/>
   {admin&&p.status==='pending'&&<><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button></>}
   {(admin||p.status!=='approved')&&<Link className="btn ghost" to={`/purchase/${p.id}/edit`}>Edit</Link>}
   {p.kind==='request'&&p.status==='approved'&&<Link className="btn" to="/purchase/new/bill" state={{from:p}}>Enter the bill for this</Link>}{admin&&<AB k="danger" i="trash" onClick={del}>Delete</AB>}</div></div>
  {p.status==='rejected'&&<p className="note">Rejected by {p.decided_name}: {p.decision_note}. Edit and save to send it again.</p>}
  <Card t="Supplier and bill"><div className="facts">{F('Supplier',p.supplier)}{F('GSTIN',p.gstin)}{F('PAN',p.pan)}{F('Address',p.address)}{F('Phone',p.phone)}{F('Email',p.email)}{F('Place of supply',p.place_of_supply)}{F('Date',dmy(p.bill_date))}{F('Due date',dmy(p.due_date))}{F('Entered by',p.created_name)}{F(p.status==='rejected'?'Rejected by':'Approved by',p.status!=='pending'&&p.decided_name)}
   {F('Bank',[p.bank?.name,p.bank?.branch].filter(Boolean).join(', '))}{F('Account',[p.bank?.holder,p.bank?.account].filter(Boolean).join(' · '))}{F('IFSC',p.bank?.ifsc)}{F('Note',p.note)}</div></Card>
  <Card t="Items"><div className="tw"><table><thead><tr><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST %</th></tr></thead><tbody>{p.items.map((i,n)=><tr key={n}><td><b>{i.name}</b><small className="blk">{i.category}</small></td><td>{i.hsn}</td><td className="r">{i.qty} {i.unit}</td><td className="r">{inr(i.rate)}</td><td className="r">{inr(i.qty*i.rate)}</td><td className="r">{i.gst}%</td></tr>)}</tbody></table></div>
   {[['Taxable value',p.taxable],['CGST',p.cgst],['SGST',p.sgst],['IGST',p.igst]].filter(x=>x[1]).map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(p.total)}</b></div></Card>
  <Card t="Proof">{p.proof_file_id?<FileView id={p.proof_file_id} name="Purchase bill proof" mime="image/jpeg"/>:<p className="muted">No photo or PDF attached. Use Edit to add one.</p>}</Card>
  {p.kind==='bill'&&p.status==='approved'&&!p.legacy_id&&<Card t={`Payments to supplier · balance ${inr(bal)}`}>{p.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div></div>)}
   {bal>.005&&['admin','accounts'].includes(u.role)&&<div className="fg pay"><label>Amount<input type="number" value={pay.amount} placeholder={r2(bal)} onChange={x=>setPay({...pay,amount:x.target.value})}/></label><label>Mode<select value={pay.mode} onChange={x=>setPay({...pay,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label><label>Date<input type="date" max={today()} value={pay.paid_on} onChange={x=>setPay({...pay,paid_on:x.target.value})}/></label><label>Reference<input value={pay.reference} onChange={x=>setPay({...pay,reference:x.target.value})}/></label><button className="btn" onClick={record}>Record payment</button></div>}<Err e={pe}/></Card>}</>}

function Stock({u}){const[d,go,e]=useLoad(()=>api('/stock'),[]),[g,setG]=useState({usage_date:today(),item:'',qty:'',used_for:''}),[er,setEr]=useState();
 const can=['admin','production'].includes(u.role),key=x=>[x.name,x.category,x.unit].join('||'),avail=(d?.stock||[]).filter(x=>x.remaining>0),it=avail.find(x=>key(x)===g.item);
 const use=async()=>{if(!it)return setEr('Choose the material used');try{await api('/stock/usage',{method:'POST',body:{usage_date:g.usage_date,name:it.name,category:it.category,unit:it.unit,qty:g.qty,used_for:g.used_for}});setG({...g,item:'',qty:'',used_for:''});setEr();go()}catch(x){setEr(x.message)}};
 return<><Err e={e}/><Card t="Stock in hand"><div className="tw"><table><thead><tr><th>Material</th><th>Category</th><th className="r">Purchased</th><th className="r">Used</th><th className="r">In stock</th><th className="r">Value</th><th>Level</th></tr></thead><tbody>
   {d?.stock.map(x=>{const[l,c]=x.remaining<=0?['Out of stock','bad']:x.remaining<=x.purchased*.15?['Low','warn']:['In stock','good'];return<tr key={key(x)}><td><b>{x.name}</b></td><td>{x.category}</td><td className="r">{x.purchased} {x.unit}</td><td className="r">{x.used} {x.unit}</td><td className="r"><b>{x.remaining} {x.unit}</b></td><td className="r">{inr(x.value)}</td><td><span className={'tag '+c}>{l}</span></td></tr>})}
   {d&&!d.stock.length&&<tr><td colSpan="7" className="muted">Stock appears here after a purchase bill is approved.</td></tr>}</tbody></table></div></Card>
  {can&&<Card t="Issue material to production"><div className="fg"><label>Date<input type="date" max={today()} value={g.usage_date} onChange={x=>setG({...g,usage_date:x.target.value})}/></label><label>Material<select value={g.item} onChange={x=>setG({...g,item:x.target.value})}><option value="">Choose…</option>{avail.map(x=><option key={key(x)} value={key(x)}>{x.name} – {x.remaining} {x.unit} left</option>)}</select></label>
    <Field l={'Quantity'+(it?` (${it.unit})`:'')}><input type="number" min="0" value={g.qty} onChange={x=>setG({...g,qty:x.target.value})}/></Field><label>Used for (job / order)<input value={g.used_for} onChange={x=>setG({...g,used_for:x.target.value})}/></label></div><Err e={er}/><button className="btn" onClick={use}>Save issue</button></Card>}
  <Card t="Issue history"><div className="tw"><table><thead><tr><th>Date</th><th>Material</th><th>Used for</th><th className="r">Quantity</th>{u.role==='admin'&&<th/>}</tr></thead><tbody>{d?.usage.map(r=><tr key={r.id}><td>{dmy(r.usage_date)}</td><td>{r.material_name}</td><td>{r.used_for}</td><td className="r">{r.quantity_kg} {r.unit}</td>
   {u.role==='admin'&&<td className="r"><AB k="danger" i="trash" onClick={async()=>{if(await ask({title:'Delete this issue entry?',text:'The material goes back into stock.',ok:'Delete',danger:true})){await api('/stock/usage/'+r.id,{method:'DELETE'});go()}}}>Delete</AB></td>}</tr>)}{d&&!d.usage.length&&<tr><td colSpan="5" className="muted">Nothing issued yet.</td></tr>}</tbody></table></div></Card></>}
,'i'));
  }
  name=name.replace(/^[\d.)-]+\s*/,'').replace(/\s{2,}/g,' ').trim();
  if(name.length<2||/^(total|tax|discount|round off)$/i.test(name))continue;
  const unitMap={NO:'NOS',PC:'PCS',KGS:'KG',GM:'G',L:'LTR',M:'MTR',SQM:'SQMTR',BAGS:'BAG'};
  unit=unitMap[unit.toUpperCase()]||unit.toUpperCase();
  const rowGst=defaultGst;
  const numeric=(v)=>String(v||'').replace(/,/g,'');
  const q=+numeric(qty),r=+numeric(rate),amt=+numeric(amount);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(r)||r<0)continue;
  // Some invoice formats print amount before rate; prefer the value that reconciles with qty × rate.
  if(amt>0&&Math.abs(q*r-amt)>Math.max(2,amt*.03)&&Math.abs(q*amt-r)<Math.max(2,r*.03)){const swap=rate;rate=amount;amount=swap}
  items.push({name,category:CATEGORIES[0],hsn,qty:numeric(qty),unit,rate:numeric(rate),gst:rowGst});
 }
 return{gstin,bill_date,bill_no,supplier,pan,phone,items,detected:{gstin:!!gstin,bill_date:!!bill_date,bill_no:!!bill_no,supplier:!!supplier,items:items.length>0,pan:!!pan,phone:!!phone},gstins};
}
async function prepareBillImage(file){
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const scale=Math.min(1,2800/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data;
  for(let i=0;i<px.length;i+=4){const gray=px[i]*.299+px[i+1]*.587+px[i+2]*.114,contrast=Math.max(0,Math.min(255,(gray-128)*1.28+128));px[i]=px[i+1]=px[i+2]=contrast}
  ctx.putImageData(data,0,0);return canvas;
 }finally{URL.revokeObjectURL(url)}
}

const Status=({s})=><span className={'tag '+(s==='approved'?'good':s==='rejected'?'bad':'warn')}>{s==='approved'?'Approved':s==='rejected'?'Rejected':'Waiting approval'}</span>;
const qtyText=items=>Object.entries(items.reduce((a,i)=>(a[i.unit]=r2((a[i.unit]||0)+i.qty),a),{})).map(([u,q])=>q+' '+u).join(', ');

async function decide(p,decision,after){
 let note='';if(decision==='rejected'){note=await ask({title:'Reject this purchase?',text:`${p.supplier} · ${inr(p.total)}`,input:'Reason for rejecting',ok:'Reject',danger:true,check:v=>v?'':'Write the reason'});if(note===null)return}
 else if(!await ask({title:'Approve this purchase?',text:`${p.supplier} · ${inr(p.total)} · ${qtyText(p.items)}`,ok:'Approve'}))return;
 try{await api(`/purchases/${p.id}/decision`,{method:'POST',body:{decision,note}});window.dispatchEvent(new Event('vilsun:badges'));after()}catch(e){notify(e.message,true)}}

export function Purchase({u}){const[tab,setTab]=useState('bill');
 return<><div className="ph"><h1>Purchase</h1><div className="row"><Link className="btn ghost" to="/purchase/new/request">New purchase request</Link><Link className="btn" to="/purchase/new/bill">Enter purchase bill</Link></div></div>
  <div className="tabs">{[['bill','Purchase bills'],['request','Purchase requests'],['stock','Stock & issue']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
  {tab==='stock'?<Stock u={u}/>:<Register kind={tab} u={u}/>}</>}

function Register({kind}){const[l,,e]=useLoad(()=>api('/purchases'),[]),[q,setQ]=useState(''),[st,setSt]=useState('');
 const rows=(l||[]).filter(p=>p.kind===kind&&(!st||p.status===st)&&(!q||(p.supplier+p.bill_no+p.gstin+p.items.map(i=>i.name).join()).toLowerCase().includes(q.toLowerCase())));
 const ok=rows.filter(p=>p.status==='approved'),total=ok.reduce((a,p)=>a+p.total,0),due=ok.reduce((a,p)=>a+(p.legacy_id?0:p.total-p.paid),0);
 return<><Err e={e}/>{kind==='bill'&&<div className="kpis three"><div className="kpi"><span>Approved purchases</span><b>{inr(total)}</b></div><div className="kpi bad"><span>To pay to suppliers</span><b>{inr(due)}</b></div><div className="kpi"><span>Waiting for approval</span><b>{(l||[]).filter(p=>p.status==='pending').length}</b></div></div>}
  <Card><div className="row filters"><input placeholder="Search supplier, bill no., GSTIN or item" value={q} onChange={x=>setQ(x.target.value)}/><select value={st} onChange={x=>setSt(x.target.value)}><option value="">All statuses</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
  <div className="tw"><table><thead><tr><th>Date</th><th>{kind==='bill'?'Bill no.':'Reference'}</th><th>Supplier</th><th>Quantity</th><th className="r">Amount</th><th>Status</th><th>Proof</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td>{dmy(p.bill_date)}</td><td><b>{p.bill_no||'PR-'+p.id}</b></td><td>{p.supplier}<small className="blk">{p.items.map(i=>i.name).join(', ')}</small></td><td>{qtyText(p.items)}</td><td className="r"><b>{inr(p.total)}</b></td><td><Status s={p.status}/></td><td>{p.proof_file_id?'📎':'—'}</td><td className="r"><Link className="ab edit" to={'/purchase/'+p.id}>Open</Link></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="8" className="muted">{kind==='bill'?'No purchase bills here yet.':'No purchase requests here yet.'}</td></tr>}</tbody></table></div></Card></>}

export function Approvals(){const[l,go,e]=useLoad(()=>api('/purchases'),[]),rows=(l||[]).filter(p=>p.status==='pending');
 return<><div className="ph"><h1>Approvals</h1></div><p className="muted">Purchases sent by your team. Nothing is added to stock until you approve it.</p><Err e={e}/>
  {rows.map(p=><Card key={p.id}><div className="ch"><h3>{p.kind==='request'?'Purchase request':'Bill '+p.bill_no} · {p.supplier}</h3><b>{inr(p.total)}</b></div>
   <p>{p.items.map(i=>`${i.name} – ${i.qty} ${i.unit} × ${inr(i.rate)}`).join('; ')}</p><p className="muted tiny">Sent by {p.created_name||'—'} · dated {dmy(p.bill_date)}{p.note&&' · '+p.note}{p.proof_file_id?' · proof attached':p.kind==='bill'?' · no proof attached':''}</p>
   <div className="row"><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button><Link className="ab edit" to={'/purchase/'+p.id}>View details</Link></div></Card>)}
  {l&&!rows.length&&<Card><p className="muted">Nothing is waiting for your approval.</p></Card>}</>}

const blankItem={name:'',category:CATEGORIES[0],hsn:'',qty:'',unit:'NOS',rate:'',gst:18};
export function PurchaseForm(){const{kind,id}=useParams(),nav=useNavigate(),from=useLocation().state?.from;
 const[old,,oe]=useLoad(()=>id?api('/purchases/'+id):Promise.resolve(null),[id]);
 if(oe)return<Err e={oe}/>;if(id&&!old)return<p>Loading…</p>;
 return<Form kind={kind||old.kind} old={old} from={from} nav={nav}/>}
function Form({kind,old,from,nav}){const src=old||from;
 const[f,setF]=useState(()=>({kind,supplier:src?.supplier||'',address:src?.address||'',gstin:src?.gstin||'',pan:src?.pan||'',phone:src?.phone||'',email:src?.email||'',bill_no:old?.bill_no||'',bill_date:old?.bill_date||today(),due_date:old?.due_date||'',
  place_of_supply:src?.place_of_supply||'Maharashtra (27)',intra:src?!!src.intra:true,bank:src?.bank||{},note:src?.note||'',request_id:from?.id||old?.request_id||null,items:src?.items||[blankItem]}));
 const[proof,setProof]=useState(null),[e,setE]=useState(),[busy,setBusy]=useState(false),[scanning,setScanning]=useState(false),[ocrText,setOcrText]=useState(''),[parties]=useLoad(()=>api('/parties').catch(()=>[]),[]);
 const set=(k,v)=>setF(p=>({...p,[k]:v})),it=(i,k,v)=>set('items',f.items.map((x,n)=>n===i?{...x,[k]:v}:x)),bk=(k,v)=>set('bank',{...f.bank,[k]:v});
 const taxable=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0)),0)),tax=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0))*(+i.gst||0)/100,0)),total=r2(taxable+tax);
 const fill=r=>setF(p=>{const d=r.details||{};return{...p,pan:r.pan,place_of_supply:`${r.state} (${r.state_code})`,intra:r.state_code==='27',supplier:d.name||p.supplier,address:d.address||p.address,phone:d.phone||p.phone,email:d.email||p.email}});
 const save=async()=>{if(!f.supplier.trim())return setE('Enter the supplier name');if(kind==='bill'&&!f.bill_no.trim())return setE('Enter the supplier’s bill number');
  if(!f.items.some(i=>i.name.trim()&&+i.qty>0&&i.rate!==''))return setE('Add at least one item with quantity and rate');
  setBusy(true);try{const r=await api(old?'/purchases/'+old.id:'/purchases',{method:old?'PUT':'POST',body:{...f,proof},quiet:true});window.dispatchEvent(new Event('vilsun:badges'));await done(kind==='request'?'Purchase request saved successfully':'Purchase bill saved successfully',r.msg);nav('/purchase')}catch(x){setE(x.message);setBusy(false)}};
 const pick=async file=>{if(!file)return;try{setProof(await toUpload(file));setE()}catch(x){setE(x.message)}}; const scanBill=async file=>{if(!file)return;if(!file.type.startsWith('image/'))return setE('Choose a bill photo (JPG, PNG or WEBP) for automatic reading.');setE();setScanning(true);try{setProof(await toUpload(file));const image=await prepareBillImage(file),worker=await createWorker('eng');try{const passes=[];for(const mode of ['6','4','11']){await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});passes.push(await worker.recognize(image))}const ranked=passes.sort((a,b)=>(b.data.confidence||0)-(a.data.confidence||0)),text=ranked[0]?.data.text||'';setOcrText(text);const v=parseBillText(text),known=(parties||[]).find(p=>v.gstin&&String(p.gstin||'').replace(/\s/g,'').toUpperCase()===v.gstin.replace(/\s/g,'').toUpperCase());setF(p=>({...p,supplier:p.supplier||known?.name||v.supplier,gstin:p.gstin||v.gstin,address:p.address||known?.address||'',phone:p.phone||known?.phone||v.phone,email:p.email||known?.email||'',pan:p.pan||known?.pan||v.pan,bill_no:p.bill_no||v.bill_no,bill_date:v.bill_date||p.bill_date,items:v.items.length?[...v.items,...(p.items||[]).filter(old=>old.name&&!v.items.some(n=>n.name.toLowerCase()===old.name.toLowerCase()))]:p.items,intra:v.gstin?v.gstin.startsWith('27'):p.intra}));const found=Object.values(v.detected).filter(Boolean).length;const missing=Object.entries(v.detected).filter(([,ok])=>!ok).map(([k])=>({gstin:'GSTIN',bill_date:'bill date',bill_no:'bill number',supplier:'supplier name',items:'item rows',pan:'PAN',phone:'phone'}[k]));if(v.items.length)notify('Read '+found+'/7 bill fields and found '+v.items.length+' item row(s). Please verify all values and taxes before saving.');else notify('Read '+found+'/7 bill fields. Item rows were not clear enough; add or correct them manually.');if(missing.length)notify('Not detected: '+missing.join(', ')+'. Please complete these fields manually.')}finally{await worker.terminate()}}catch(x){setE('Could not read this image. Use a clear, straight, well-lit photo showing the full bill. '+x.message)}finally{setScanning(false)}};
 const I=(l,k,p={})=><label>{l}<input value={f[k]||''} onChange={x=>set(k,x.target.value)} {...p}/></label>;
 return<><div className="ph"><h1>{old?'Edit':'New'} {kind==='request'?'purchase request':'purchase bill'}</h1></div>
  <Card t="Scan supplier bill" ><div className="fg"><label className="upload full">Take a photo or choose a bill image<input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={x=>scanBill(x.target.files[0])}/></label><p className="muted tiny full">{scanning?"Reading bill image…":"We will try to detect supplier, GSTIN, bill number, date and item lines. Check every extracted value before saving."}</p>{proof?.data?.startsWith('data:image')&&<div className="full"><p className="tiny muted">Original invoice preview — compare every extracted field with this document before saving.</p><img className="preview" src={proof.data} alt="Original supplier invoice"/></div>}{ocrText&&<details className="full"><summary>View scanned text</summary><textarea rows="5" readOnly value={ocrText}/></details>}</div></Card><Card t="Supplier"><div className="fg"><label>Supplier GSTIN<GstinInput value={f.gstin} onChange={v=>set('gstin',v)} onFill={fill}/></label>
   <label>Supplier name *<Suggest title="LIST OF SUPPLIERS" value={f.supplier} onChange={v=>set('supplier',v)} list={q=>(parties||[]).filter(p=>p.type!=='customer'&&(!q||p.name.toLowerCase().includes(q))).map(p=>({t:p.name,s:p.gstin||'',p}))} onPick={({p})=>setF(x=>({...x,supplier:p.name,address:p.address||'',gstin:p.gstin||'',phone:p.phone||'',email:p.email||'',intra:p.gstin?p.gstin.startsWith('27'):x.intra}))}/></label>
   {I('Address','address')}{I('PAN','pan')}{I('Phone','phone')}{I('Email','email')}{I('Place of supply','place_of_supply')}</div></Card>
  <Card t="Bill details"><div className="fg">{I(kind==='bill'?'Supplier bill / invoice no. *':'Reference (optional)','bill_no')}{I(kind==='bill'?'Bill date *':'Request date *','bill_date',{type:'date',max:today()})}{I(kind==='bill'?'Due date':'Needed by','due_date',{type:'date'})}
   <label>Tax type<select value={f.intra?1:0} onChange={x=>set('intra',x.target.value==='1')}><option value="1">Same state (CGST + SGST)</option><option value="0">Other state (IGST)</option></select></label></div></Card>
  <Card t="Items" right={<button className="btn ghost sm" onClick={()=>set('items',[...f.items,blankItem])}>Add item</button>}><div className="tw"><table className="edit items-edit"><thead><tr><th>Item / material *</th><th>Category</th><th>HSN/SAC</th><th>Qty *</th><th>Unit</th><th>Rate (₹) *</th><th>GST %</th><th className="r">Amount</th><th/></tr></thead><tbody>
   {f.items.map((x,i)=><tr key={i}><td><input value={x.name} onChange={v=>it(i,'name',v.target.value)}/></td><td><select value={x.category} onChange={v=>it(i,'category',v.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input value={x.hsn} onChange={v=>it(i,'hsn',v.target.value.replace(/\D/g,'').slice(0,8))}/></td><td><input type="number" min="0" value={x.qty} onChange={v=>it(i,'qty',v.target.value)}/></td><td><select value={x.unit} onChange={v=>it(i,'unit',v.target.value)}>{UOMS.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input type="number" min="0" value={x.rate} onChange={v=>it(i,'rate',v.target.value)}/></td><td><select value={x.gst} onChange={v=>it(i,'gst',+v.target.value)}>{[0,5,12,18,28,40].map(g=><option key={g}>{g}</option>)}</select></td><td className="r">{inr((+x.qty||0)*(+x.rate||0))}</td><td>{f.items.length>1&&<button className="x" aria-label="Remove item" onClick={()=>set('items',f.items.filter((_,n)=>n!==i))}>✕</button>}</td></tr>)}</tbody></table></div></Card>
  <div className="grid2"><Card t="Supplier bank details and note"><div className="fg">{[['Bank name','name'],['Branch','branch'],['Account name','holder'],['Account number','account'],['IFSC','ifsc']].map(([l,k])=><label key={k}>{l}<input value={f.bank[k]||''} onChange={x=>bk(k,x.target.value)}/></label>)}</div>
    <label className="full">Note / terms<textarea rows="2" value={f.note} onChange={x=>set('note',x.target.value)}/></label>
    <label className="upload">{kind==='bill'?'Proof photo or PDF of the bill':'Attach quotation or photo (optional)'}<input type="file" accept="image/*,application/pdf" onChange={x=>pick(x.target.files[0])}/></label>
    {proof?<p className="ok">✓ {proof.name} ready to upload</p>:old?.proof_file_id?<p className="muted tiny">A proof is already attached. Choose a file only to replace it.</p>:null}
    {proof?.data.startsWith('data:image')&&<img className="preview" src={proof.data} alt="Bill proof preview"/>}</Card>
   <Card t="Summary">{[['Taxable value',taxable],...(f.intra?[['CGST',tax/2],['SGST',tax/2]]:[['IGST',tax]])].map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(total)}</b></div><Err e={e}/><button className="btn wide" disabled={busy} onClick={save}>{busy?'Saving…':'Save'}</button></Card></div></>}

export function PurchaseView({u}){const{id}=useParams(),nav=useNavigate(),[p,go,e]=useLoad(()=>api('/purchases/'+id),[id]);const[pay,setPay]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!p)return<p>Loading…</p>;const bal=p.total-p.paid,admin=u.role==='admin';
 const record=async()=>{try{await api(`/purchases/${p.id}/payments`,{method:'POST',body:pay});setPay({...pay,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 const del=async()=>{if(!await ask({title:'Delete this purchase entry?',text:'It is removed from stock and reports. This cannot be undone.',ok:'Delete',danger:true}))return;await api('/purchases/'+p.id,{method:'DELETE'});nav('/purchase')};
 const F=(l,v)=>v?<div><b>{l}</b><span>{v}</span></div>:null;
 return<><Link className="back" to="/purchase">← Back to purchase</Link><div className="ph"><h1>{p.kind==='request'?'Purchase request PR-'+p.id:'Bill '+p.bill_no}</h1><div className="row"><Status s={p.status}/>
   {admin&&p.status==='pending'&&<><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button></>}
   {(admin||p.status!=='approved')&&<Link className="btn ghost" to={`/purchase/${p.id}/edit`}>Edit</Link>}
   {p.kind==='request'&&p.status==='approved'&&<Link className="btn" to="/purchase/new/bill" state={{from:p}}>Enter the bill for this</Link>}{admin&&<AB k="danger" i="trash" onClick={del}>Delete</AB>}</div></div>
  {p.status==='rejected'&&<p className="note">Rejected by {p.decided_name}: {p.decision_note}. Edit and save to send it again.</p>}
  <Card t="Supplier and bill"><div className="facts">{F('Supplier',p.supplier)}{F('GSTIN',p.gstin)}{F('PAN',p.pan)}{F('Address',p.address)}{F('Phone',p.phone)}{F('Email',p.email)}{F('Place of supply',p.place_of_supply)}{F('Date',dmy(p.bill_date))}{F('Due date',dmy(p.due_date))}{F('Entered by',p.created_name)}{F(p.status==='rejected'?'Rejected by':'Approved by',p.status!=='pending'&&p.decided_name)}
   {F('Bank',[p.bank?.name,p.bank?.branch].filter(Boolean).join(', '))}{F('Account',[p.bank?.holder,p.bank?.account].filter(Boolean).join(' · '))}{F('IFSC',p.bank?.ifsc)}{F('Note',p.note)}</div></Card>
  <Card t="Items"><div className="tw"><table><thead><tr><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST %</th></tr></thead><tbody>{p.items.map((i,n)=><tr key={n}><td><b>{i.name}</b><small className="blk">{i.category}</small></td><td>{i.hsn}</td><td className="r">{i.qty} {i.unit}</td><td className="r">{inr(i.rate)}</td><td className="r">{inr(i.qty*i.rate)}</td><td className="r">{i.gst}%</td></tr>)}</tbody></table></div>
   {[['Taxable value',p.taxable],['CGST',p.cgst],['SGST',p.sgst],['IGST',p.igst]].filter(x=>x[1]).map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(p.total)}</b></div></Card>
  <Card t="Proof">{p.proof_file_id?<FileView id={p.proof_file_id} name="Purchase bill proof" mime="image/jpeg"/>:<p className="muted">No photo or PDF attached. Use Edit to add one.</p>}</Card>
  {p.kind==='bill'&&p.status==='approved'&&!p.legacy_id&&<Card t={`Payments to supplier · balance ${inr(bal)}`}>{p.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div></div>)}
   {bal>.005&&['admin','accounts'].includes(u.role)&&<div className="fg pay"><label>Amount<input type="number" value={pay.amount} placeholder={r2(bal)} onChange={x=>setPay({...pay,amount:x.target.value})}/></label><label>Mode<select value={pay.mode} onChange={x=>setPay({...pay,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label><label>Date<input type="date" max={today()} value={pay.paid_on} onChange={x=>setPay({...pay,paid_on:x.target.value})}/></label><label>Reference<input value={pay.reference} onChange={x=>setPay({...pay,reference:x.target.value})}/></label><button className="btn" onClick={record}>Record payment</button></div>}<Err e={pe}/></Card>}</>}

function Stock({u}){const[d,go,e]=useLoad(()=>api('/stock'),[]),[g,setG]=useState({usage_date:today(),item:'',qty:'',used_for:''}),[er,setEr]=useState();
 const can=['admin','production'].includes(u.role),key=x=>[x.name,x.category,x.unit].join('||'),avail=(d?.stock||[]).filter(x=>x.remaining>0),it=avail.find(x=>key(x)===g.item);
 const use=async()=>{if(!it)return setEr('Choose the material used');try{await api('/stock/usage',{method:'POST',body:{usage_date:g.usage_date,name:it.name,category:it.category,unit:it.unit,qty:g.qty,used_for:g.used_for}});setG({...g,item:'',qty:'',used_for:''});setEr();go()}catch(x){setEr(x.message)}};
 return<><Err e={e}/><Card t="Stock in hand"><div className="tw"><table><thead><tr><th>Material</th><th>Category</th><th className="r">Purchased</th><th className="r">Used</th><th className="r">In stock</th><th className="r">Value</th><th>Level</th></tr></thead><tbody>
   {d?.stock.map(x=>{const[l,c]=x.remaining<=0?['Out of stock','bad']:x.remaining<=x.purchased*.15?['Low','warn']:['In stock','good'];return<tr key={key(x)}><td><b>{x.name}</b></td><td>{x.category}</td><td className="r">{x.purchased} {x.unit}</td><td className="r">{x.used} {x.unit}</td><td className="r"><b>{x.remaining} {x.unit}</b></td><td className="r">{inr(x.value)}</td><td><span className={'tag '+c}>{l}</span></td></tr>})}
   {d&&!d.stock.length&&<tr><td colSpan="7" className="muted">Stock appears here after a purchase bill is approved.</td></tr>}</tbody></table></div></Card>
  {can&&<Card t="Issue material to production"><div className="fg"><label>Date<input type="date" max={today()} value={g.usage_date} onChange={x=>setG({...g,usage_date:x.target.value})}/></label><label>Material<select value={g.item} onChange={x=>setG({...g,item:x.target.value})}><option value="">Choose…</option>{avail.map(x=><option key={key(x)} value={key(x)}>{x.name} – {x.remaining} {x.unit} left</option>)}</select></label>
    <Field l={'Quantity'+(it?` (${it.unit})`:'')}><input type="number" min="0" value={g.qty} onChange={x=>setG({...g,qty:x.target.value})}/></Field><label>Used for (job / order)<input value={g.used_for} onChange={x=>setG({...g,used_for:x.target.value})}/></label></div><Err e={er}/><button className="btn" onClick={use}>Save issue</button></Card>}
  <Card t="Issue history"><div className="tw"><table><thead><tr><th>Date</th><th>Material</th><th>Used for</th><th className="r">Quantity</th>{u.role==='admin'&&<th/>}</tr></thead><tbody>{d?.usage.map(r=><tr key={r.id}><td>{dmy(r.usage_date)}</td><td>{r.material_name}</td><td>{r.used_for}</td><td className="r">{r.quantity_kg} {r.unit}</td>
   {u.role==='admin'&&<td className="r"><AB k="danger" i="trash" onClick={async()=>{if(await ask({title:'Delete this issue entry?',text:'The material goes back into stock.',ok:'Delete',danger:true})){await api('/stock/usage/'+r.id,{method:'DELETE'});go()}}}>Delete</AB></td>}</tr>)}{d&&!d.usage.length&&<tr><td colSpan="5" className="muted">Nothing issued yet.</td></tr>}</tbody></table></div></Card></>}
,'i'));
  let name,hsn='',qty,unit,rate,amount;
  if(m){name=m[1];hsn=m[2];qty=m[3];unit=m[4];rate=m[5];amount=m[7]}
  else{
   m=raw.match(new RegExp('^(.+?)\\s+([\\d,]+(?:\\.\\d+)?)\\s*('+unitPattern+')\\s+([\\d,]+(?:\\.\\d+)?)\\s+(?:('+unitPattern+')\\s+)?([\\d,]+(?:\\.\\d{1,2})?)$','i'));
   if(!m)continue;name=m[1];qty=m[2];unit=m[3];rate=m[4];amount=m[6];
  }
  name=name.replace(/^[\d.)-]+\s*/,'').replace(/\s{2,}/g,' ').trim();
  if(name.length<2||/^(total|tax|discount|round off)$/i.test(name))continue;
  const unitMap={NO:'NOS',PC:'PCS',KGS:'KG',GM:'G',L:'LTR',M:'MTR',SQM:'SQMTR',BAGS:'BAG'};
  unit=unitMap[unit.toUpperCase()]||unit.toUpperCase();
  const rowGst=defaultGst;
  const numeric=(v)=>String(v||'').replace(/,/g,'');
  const q=+numeric(qty),r=+numeric(rate),amt=+numeric(amount);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(r)||r<0)continue;
  // Some invoice formats print amount before rate; prefer the value that reconciles with qty × rate.
  if(amt>0&&Math.abs(q*r-amt)>Math.max(2,amt*.03)&&Math.abs(q*amt-r)<Math.max(2,r*.03)){const swap=rate;rate=amount;amount=swap}
  items.push({name,category:CATEGORIES[0],hsn,qty:numeric(qty),unit,rate:numeric(rate),gst:rowGst});
 }
 return{gstin,bill_date,bill_no,supplier,pan,phone,items,detected:{gstin:!!gstin,bill_date:!!bill_date,bill_no:!!bill_no,supplier:!!supplier,items:items.length>0,pan:!!pan,phone:!!phone},gstins};
}
async function prepareBillImage(file){
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const scale=Math.min(1,2800/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data;
  for(let i=0;i<px.length;i+=4){const gray=px[i]*.299+px[i+1]*.587+px[i+2]*.114,contrast=Math.max(0,Math.min(255,(gray-128)*1.28+128));px[i]=px[i+1]=px[i+2]=contrast}
  ctx.putImageData(data,0,0);return canvas;
 }finally{URL.revokeObjectURL(url)}
}

const Status=({s})=><span className={'tag '+(s==='approved'?'good':s==='rejected'?'bad':'warn')}>{s==='approved'?'Approved':s==='rejected'?'Rejected':'Waiting approval'}</span>;
const qtyText=items=>Object.entries(items.reduce((a,i)=>(a[i.unit]=r2((a[i.unit]||0)+i.qty),a),{})).map(([u,q])=>q+' '+u).join(', ');

async function decide(p,decision,after){
 let note='';if(decision==='rejected'){note=await ask({title:'Reject this purchase?',text:`${p.supplier} · ${inr(p.total)}`,input:'Reason for rejecting',ok:'Reject',danger:true,check:v=>v?'':'Write the reason'});if(note===null)return}
 else if(!await ask({title:'Approve this purchase?',text:`${p.supplier} · ${inr(p.total)} · ${qtyText(p.items)}`,ok:'Approve'}))return;
 try{await api(`/purchases/${p.id}/decision`,{method:'POST',body:{decision,note}});window.dispatchEvent(new Event('vilsun:badges'));after()}catch(e){notify(e.message,true)}}

export function Purchase({u}){const[tab,setTab]=useState('bill');
 return<><div className="ph"><h1>Purchase</h1><div className="row"><Link className="btn ghost" to="/purchase/new/request">New purchase request</Link><Link className="btn" to="/purchase/new/bill">Enter purchase bill</Link></div></div>
  <div className="tabs">{[['bill','Purchase bills'],['request','Purchase requests'],['stock','Stock & issue']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
  {tab==='stock'?<Stock u={u}/>:<Register kind={tab} u={u}/>}</>}

function Register({kind}){const[l,,e]=useLoad(()=>api('/purchases'),[]),[q,setQ]=useState(''),[st,setSt]=useState('');
 const rows=(l||[]).filter(p=>p.kind===kind&&(!st||p.status===st)&&(!q||(p.supplier+p.bill_no+p.gstin+p.items.map(i=>i.name).join()).toLowerCase().includes(q.toLowerCase())));
 const ok=rows.filter(p=>p.status==='approved'),total=ok.reduce((a,p)=>a+p.total,0),due=ok.reduce((a,p)=>a+(p.legacy_id?0:p.total-p.paid),0);
 return<><Err e={e}/>{kind==='bill'&&<div className="kpis three"><div className="kpi"><span>Approved purchases</span><b>{inr(total)}</b></div><div className="kpi bad"><span>To pay to suppliers</span><b>{inr(due)}</b></div><div className="kpi"><span>Waiting for approval</span><b>{(l||[]).filter(p=>p.status==='pending').length}</b></div></div>}
  <Card><div className="row filters"><input placeholder="Search supplier, bill no., GSTIN or item" value={q} onChange={x=>setQ(x.target.value)}/><select value={st} onChange={x=>setSt(x.target.value)}><option value="">All statuses</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
  <div className="tw"><table><thead><tr><th>Date</th><th>{kind==='bill'?'Bill no.':'Reference'}</th><th>Supplier</th><th>Quantity</th><th className="r">Amount</th><th>Status</th><th>Proof</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td>{dmy(p.bill_date)}</td><td><b>{p.bill_no||'PR-'+p.id}</b></td><td>{p.supplier}<small className="blk">{p.items.map(i=>i.name).join(', ')}</small></td><td>{qtyText(p.items)}</td><td className="r"><b>{inr(p.total)}</b></td><td><Status s={p.status}/></td><td>{p.proof_file_id?'📎':'—'}</td><td className="r"><Link className="ab edit" to={'/purchase/'+p.id}>Open</Link></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="8" className="muted">{kind==='bill'?'No purchase bills here yet.':'No purchase requests here yet.'}</td></tr>}</tbody></table></div></Card></>}

export function Approvals(){const[l,go,e]=useLoad(()=>api('/purchases'),[]),rows=(l||[]).filter(p=>p.status==='pending');
 return<><div className="ph"><h1>Approvals</h1></div><p className="muted">Purchases sent by your team. Nothing is added to stock until you approve it.</p><Err e={e}/>
  {rows.map(p=><Card key={p.id}><div className="ch"><h3>{p.kind==='request'?'Purchase request':'Bill '+p.bill_no} · {p.supplier}</h3><b>{inr(p.total)}</b></div>
   <p>{p.items.map(i=>`${i.name} – ${i.qty} ${i.unit} × ${inr(i.rate)}`).join('; ')}</p><p className="muted tiny">Sent by {p.created_name||'—'} · dated {dmy(p.bill_date)}{p.note&&' · '+p.note}{p.proof_file_id?' · proof attached':p.kind==='bill'?' · no proof attached':''}</p>
   <div className="row"><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button><Link className="ab edit" to={'/purchase/'+p.id}>View details</Link></div></Card>)}
  {l&&!rows.length&&<Card><p className="muted">Nothing is waiting for your approval.</p></Card>}</>}

const blankItem={name:'',category:CATEGORIES[0],hsn:'',qty:'',unit:'NOS',rate:'',gst:18};
export function PurchaseForm(){const{kind,id}=useParams(),nav=useNavigate(),from=useLocation().state?.from;
 const[old,,oe]=useLoad(()=>id?api('/purchases/'+id):Promise.resolve(null),[id]);
 if(oe)return<Err e={oe}/>;if(id&&!old)return<p>Loading…</p>;
 return<Form kind={kind||old.kind} old={old} from={from} nav={nav}/>}
function Form({kind,old,from,nav}){const src=old||from;
 const[f,setF]=useState(()=>({kind,supplier:src?.supplier||'',address:src?.address||'',gstin:src?.gstin||'',pan:src?.pan||'',phone:src?.phone||'',email:src?.email||'',bill_no:old?.bill_no||'',bill_date:old?.bill_date||today(),due_date:old?.due_date||'',
  place_of_supply:src?.place_of_supply||'Maharashtra (27)',intra:src?!!src.intra:true,bank:src?.bank||{},note:src?.note||'',request_id:from?.id||old?.request_id||null,items:src?.items||[blankItem]}));
 const[proof,setProof]=useState(null),[e,setE]=useState(),[busy,setBusy]=useState(false),[scanning,setScanning]=useState(false),[ocrText,setOcrText]=useState(''),[parties]=useLoad(()=>api('/parties').catch(()=>[]),[]);
 const set=(k,v)=>setF(p=>({...p,[k]:v})),it=(i,k,v)=>set('items',f.items.map((x,n)=>n===i?{...x,[k]:v}:x)),bk=(k,v)=>set('bank',{...f.bank,[k]:v});
 const taxable=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0)),0)),tax=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0))*(+i.gst||0)/100,0)),total=r2(taxable+tax);
 const fill=r=>setF(p=>{const d=r.details||{};return{...p,pan:r.pan,place_of_supply:`${r.state} (${r.state_code})`,intra:r.state_code==='27',supplier:d.name||p.supplier,address:d.address||p.address,phone:d.phone||p.phone,email:d.email||p.email}});
 const save=async()=>{if(!f.supplier.trim())return setE('Enter the supplier name');if(kind==='bill'&&!f.bill_no.trim())return setE('Enter the supplier’s bill number');
  if(!f.items.some(i=>i.name.trim()&&+i.qty>0&&i.rate!==''))return setE('Add at least one item with quantity and rate');
  setBusy(true);try{const r=await api(old?'/purchases/'+old.id:'/purchases',{method:old?'PUT':'POST',body:{...f,proof},quiet:true});window.dispatchEvent(new Event('vilsun:badges'));await done(kind==='request'?'Purchase request saved successfully':'Purchase bill saved successfully',r.msg);nav('/purchase')}catch(x){setE(x.message);setBusy(false)}};
 const pick=async file=>{if(!file)return;try{setProof(await toUpload(file));setE()}catch(x){setE(x.message)}}; const scanBill=async file=>{if(!file)return;if(!file.type.startsWith('image/'))return setE('Choose a bill photo (JPG, PNG or WEBP) for automatic reading.');setE();setScanning(true);try{setProof(await toUpload(file));const image=await prepareBillImage(file),worker=await createWorker('eng');try{const passes=[];for(const mode of ['6','4','11']){await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});passes.push(await worker.recognize(image))}const ranked=passes.sort((a,b)=>(b.data.confidence||0)-(a.data.confidence||0)),text=[...new Set(ranked.map(x=>x.data.text||'').flatMap(t=>t.split(/\r?\n/).map(z=>z.trim()).filter(Boolean)))].join('\n');setOcrText(text);const v=parseBillText(text),known=(parties||[]).find(p=>v.gstin&&String(p.gstin||'').replace(/\s/g,'').toUpperCase()===v.gstin.replace(/\s/g,'').toUpperCase());setF(p=>({...p,supplier:p.supplier||known?.name||v.supplier,gstin:p.gstin||v.gstin,address:p.address||known?.address||'',phone:p.phone||known?.phone||v.phone,email:p.email||known?.email||'',pan:p.pan||known?.pan||v.pan,bill_no:p.bill_no||v.bill_no,bill_date:v.bill_date||p.bill_date,items:v.items.length?[...v.items,...(p.items||[]).filter(old=>old.name&&!v.items.some(n=>n.name.toLowerCase()===old.name.toLowerCase()))]:p.items,intra:v.gstin?v.gstin.startsWith('27'):p.intra}));const found=Object.values(v.detected).filter(Boolean).length;const missing=Object.entries(v.detected).filter(([,ok])=>!ok).map(([k])=>({gstin:'GSTIN',bill_date:'bill date',bill_no:'bill number',supplier:'supplier name',items:'item rows',pan:'PAN',phone:'phone'}[k]));if(v.items.length)notify('Read '+found+'/7 bill fields and found '+v.items.length+' item row(s). Please verify all values and taxes before saving.');else notify('Read '+found+'/7 bill fields. Item rows were not clear enough; add or correct them manually.');if(missing.length)notify('Not detected: '+missing.join(', ')+'. Please complete these fields manually.')}finally{await worker.terminate()}}catch(x){setE('Could not read this image. Use a clear, straight, well-lit photo showing the full bill. '+x.message)}finally{setScanning(false)}};
 const I=(l,k,p={})=><label>{l}<input value={f[k]||''} onChange={x=>set(k,x.target.value)} {...p}/></label>;
 return<><div className="ph"><h1>{old?'Edit':'New'} {kind==='request'?'purchase request':'purchase bill'}</h1></div>
  <Card t="Scan supplier bill" ><div className="fg"><label className="upload full">Take a photo or choose a bill image<input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={x=>scanBill(x.target.files[0])}/></label><p className="muted tiny full">{scanning?"Reading bill image…":"We will try to detect supplier, GSTIN, bill number, date and item lines. Check every extracted value before saving."}</p>{ocrText&&<details className="full"><summary>View scanned text</summary><textarea rows="5" readOnly value={ocrText}/></details>}</div></Card><Card t="Supplier"><div className="fg"><label>Supplier GSTIN<GstinInput value={f.gstin} onChange={v=>set('gstin',v)} onFill={fill}/></label>
   <label>Supplier name *<Suggest title="LIST OF SUPPLIERS" value={f.supplier} onChange={v=>set('supplier',v)} list={q=>(parties||[]).filter(p=>p.type!=='customer'&&(!q||p.name.toLowerCase().includes(q))).map(p=>({t:p.name,s:p.gstin||'',p}))} onPick={({p})=>setF(x=>({...x,supplier:p.name,address:p.address||'',gstin:p.gstin||'',phone:p.phone||'',email:p.email||'',intra:p.gstin?p.gstin.startsWith('27'):x.intra}))}/></label>
   {I('Address','address')}{I('PAN','pan')}{I('Phone','phone')}{I('Email','email')}{I('Place of supply','place_of_supply')}</div></Card>
  <Card t="Bill details"><div className="fg">{I(kind==='bill'?'Supplier bill / invoice no. *':'Reference (optional)','bill_no')}{I(kind==='bill'?'Bill date *':'Request date *','bill_date',{type:'date',max:today()})}{I(kind==='bill'?'Due date':'Needed by','due_date',{type:'date'})}
   <label>Tax type<select value={f.intra?1:0} onChange={x=>set('intra',x.target.value==='1')}><option value="1">Same state (CGST + SGST)</option><option value="0">Other state (IGST)</option></select></label></div></Card>
  <Card t="Items" right={<button className="btn ghost sm" onClick={()=>set('items',[...f.items,blankItem])}>Add item</button>}><div className="tw"><table className="edit items-edit"><thead><tr><th>Item / material *</th><th>Category</th><th>HSN/SAC</th><th>Qty *</th><th>Unit</th><th>Rate (₹) *</th><th>GST %</th><th className="r">Amount</th><th/></tr></thead><tbody>
   {f.items.map((x,i)=><tr key={i}><td><input value={x.name} onChange={v=>it(i,'name',v.target.value)}/></td><td><select value={x.category} onChange={v=>it(i,'category',v.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input value={x.hsn} onChange={v=>it(i,'hsn',v.target.value.replace(/\D/g,'').slice(0,8))}/></td><td><input type="number" min="0" value={x.qty} onChange={v=>it(i,'qty',v.target.value)}/></td><td><select value={x.unit} onChange={v=>it(i,'unit',v.target.value)}>{UOMS.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input type="number" min="0" value={x.rate} onChange={v=>it(i,'rate',v.target.value)}/></td><td><select value={x.gst} onChange={v=>it(i,'gst',+v.target.value)}>{[0,5,12,18,28,40].map(g=><option key={g}>{g}</option>)}</select></td><td className="r">{inr((+x.qty||0)*(+x.rate||0))}</td><td>{f.items.length>1&&<button className="x" aria-label="Remove item" onClick={()=>set('items',f.items.filter((_,n)=>n!==i))}>✕</button>}</td></tr>)}</tbody></table></div></Card>
  <div className="grid2"><Card t="Supplier bank details and note"><div className="fg">{[['Bank name','name'],['Branch','branch'],['Account name','holder'],['Account number','account'],['IFSC','ifsc']].map(([l,k])=><label key={k}>{l}<input value={f.bank[k]||''} onChange={x=>bk(k,x.target.value)}/></label>)}</div>
    <label className="full">Note / terms<textarea rows="2" value={f.note} onChange={x=>set('note',x.target.value)}/></label>
    <label className="upload">{kind==='bill'?'Proof photo or PDF of the bill':'Attach quotation or photo (optional)'}<input type="file" accept="image/*,application/pdf" onChange={x=>pick(x.target.files[0])}/></label>
    {proof?<p className="ok">✓ {proof.name} ready to upload</p>:old?.proof_file_id?<p className="muted tiny">A proof is already attached. Choose a file only to replace it.</p>:null}
    {proof?.data.startsWith('data:image')&&<img className="preview" src={proof.data} alt="Bill proof preview"/>}</Card>
   <Card t="Summary">{[['Taxable value',taxable],...(f.intra?[['CGST',tax/2],['SGST',tax/2]]:[['IGST',tax]])].map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(total)}</b></div><Err e={e}/><button className="btn wide" disabled={busy} onClick={save}>{busy?'Saving…':'Save'}</button></Card></div></>}

export function PurchaseView({u}){const{id}=useParams(),nav=useNavigate(),[p,go,e]=useLoad(()=>api('/purchases/'+id),[id]);const[pay,setPay]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!p)return<p>Loading…</p>;const bal=p.total-p.paid,admin=u.role==='admin';
 const record=async()=>{try{await api(`/purchases/${p.id}/payments`,{method:'POST',body:pay});setPay({...pay,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 const del=async()=>{if(!await ask({title:'Delete this purchase entry?',text:'It is removed from stock and reports. This cannot be undone.',ok:'Delete',danger:true}))return;await api('/purchases/'+p.id,{method:'DELETE'});nav('/purchase')};
 const F=(l,v)=>v?<div><b>{l}</b><span>{v}</span></div>:null;
 return<><Link className="back" to="/purchase">← Back to purchase</Link><div className="ph"><h1>{p.kind==='request'?'Purchase request PR-'+p.id:'Bill '+p.bill_no}</h1><div className="row"><Status s={p.status}/>
   {admin&&p.status==='pending'&&<><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button></>}
   {(admin||p.status!=='approved')&&<Link className="btn ghost" to={`/purchase/${p.id}/edit`}>Edit</Link>}
   {p.kind==='request'&&p.status==='approved'&&<Link className="btn" to="/purchase/new/bill" state={{from:p}}>Enter the bill for this</Link>}{admin&&<AB k="danger" i="trash" onClick={del}>Delete</AB>}</div></div>
  {p.status==='rejected'&&<p className="note">Rejected by {p.decided_name}: {p.decision_note}. Edit and save to send it again.</p>}
  <Card t="Supplier and bill"><div className="facts">{F('Supplier',p.supplier)}{F('GSTIN',p.gstin)}{F('PAN',p.pan)}{F('Address',p.address)}{F('Phone',p.phone)}{F('Email',p.email)}{F('Place of supply',p.place_of_supply)}{F('Date',dmy(p.bill_date))}{F('Due date',dmy(p.due_date))}{F('Entered by',p.created_name)}{F(p.status==='rejected'?'Rejected by':'Approved by',p.status!=='pending'&&p.decided_name)}
   {F('Bank',[p.bank?.name,p.bank?.branch].filter(Boolean).join(', '))}{F('Account',[p.bank?.holder,p.bank?.account].filter(Boolean).join(' · '))}{F('IFSC',p.bank?.ifsc)}{F('Note',p.note)}</div></Card>
  <Card t="Items"><div className="tw"><table><thead><tr><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST %</th></tr></thead><tbody>{p.items.map((i,n)=><tr key={n}><td><b>{i.name}</b><small className="blk">{i.category}</small></td><td>{i.hsn}</td><td className="r">{i.qty} {i.unit}</td><td className="r">{inr(i.rate)}</td><td className="r">{inr(i.qty*i.rate)}</td><td className="r">{i.gst}%</td></tr>)}</tbody></table></div>
   {[['Taxable value',p.taxable],['CGST',p.cgst],['SGST',p.sgst],['IGST',p.igst]].filter(x=>x[1]).map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(p.total)}</b></div></Card>
  <Card t="Proof">{p.proof_file_id?<FileView id={p.proof_file_id} name="Purchase bill proof" mime="image/jpeg"/>:<p className="muted">No photo or PDF attached. Use Edit to add one.</p>}</Card>
  {p.kind==='bill'&&p.status==='approved'&&!p.legacy_id&&<Card t={`Payments to supplier · balance ${inr(bal)}`}>{p.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div></div>)}
   {bal>.005&&['admin','accounts'].includes(u.role)&&<div className="fg pay"><label>Amount<input type="number" value={pay.amount} placeholder={r2(bal)} onChange={x=>setPay({...pay,amount:x.target.value})}/></label><label>Mode<select value={pay.mode} onChange={x=>setPay({...pay,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label><label>Date<input type="date" max={today()} value={pay.paid_on} onChange={x=>setPay({...pay,paid_on:x.target.value})}/></label><label>Reference<input value={pay.reference} onChange={x=>setPay({...pay,reference:x.target.value})}/></label><button className="btn" onClick={record}>Record payment</button></div>}<Err e={pe}/></Card>}</>}

function Stock({u}){const[d,go,e]=useLoad(()=>api('/stock'),[]),[g,setG]=useState({usage_date:today(),item:'',qty:'',used_for:''}),[er,setEr]=useState();
 const can=['admin','production'].includes(u.role),key=x=>[x.name,x.category,x.unit].join('||'),avail=(d?.stock||[]).filter(x=>x.remaining>0),it=avail.find(x=>key(x)===g.item);
 const use=async()=>{if(!it)return setEr('Choose the material used');try{await api('/stock/usage',{method:'POST',body:{usage_date:g.usage_date,name:it.name,category:it.category,unit:it.unit,qty:g.qty,used_for:g.used_for}});setG({...g,item:'',qty:'',used_for:''});setEr();go()}catch(x){setEr(x.message)}};
 return<><Err e={e}/><Card t="Stock in hand"><div className="tw"><table><thead><tr><th>Material</th><th>Category</th><th className="r">Purchased</th><th className="r">Used</th><th className="r">In stock</th><th className="r">Value</th><th>Level</th></tr></thead><tbody>
   {d?.stock.map(x=>{const[l,c]=x.remaining<=0?['Out of stock','bad']:x.remaining<=x.purchased*.15?['Low','warn']:['In stock','good'];return<tr key={key(x)}><td><b>{x.name}</b></td><td>{x.category}</td><td className="r">{x.purchased} {x.unit}</td><td className="r">{x.used} {x.unit}</td><td className="r"><b>{x.remaining} {x.unit}</b></td><td className="r">{inr(x.value)}</td><td><span className={'tag '+c}>{l}</span></td></tr>})}
   {d&&!d.stock.length&&<tr><td colSpan="7" className="muted">Stock appears here after a purchase bill is approved.</td></tr>}</tbody></table></div></Card>
  {can&&<Card t="Issue material to production"><div className="fg"><label>Date<input type="date" max={today()} value={g.usage_date} onChange={x=>setG({...g,usage_date:x.target.value})}/></label><label>Material<select value={g.item} onChange={x=>setG({...g,item:x.target.value})}><option value="">Choose…</option>{avail.map(x=><option key={key(x)} value={key(x)}>{x.name} – {x.remaining} {x.unit} left</option>)}</select></label>
    <Field l={'Quantity'+(it?` (${it.unit})`:'')}><input type="number" min="0" value={g.qty} onChange={x=>setG({...g,qty:x.target.value})}/></Field><label>Used for (job / order)<input value={g.used_for} onChange={x=>setG({...g,used_for:x.target.value})}/></label></div><Err e={er}/><button className="btn" onClick={use}>Save issue</button></Card>}
  <Card t="Issue history"><div className="tw"><table><thead><tr><th>Date</th><th>Material</th><th>Used for</th><th className="r">Quantity</th>{u.role==='admin'&&<th/>}</tr></thead><tbody>{d?.usage.map(r=><tr key={r.id}><td>{dmy(r.usage_date)}</td><td>{r.material_name}</td><td>{r.used_for}</td><td className="r">{r.quantity_kg} {r.unit}</td>
   {u.role==='admin'&&<td className="r"><AB k="danger" i="trash" onClick={async()=>{if(await ask({title:'Delete this issue entry?',text:'The material goes back into stock.',ok:'Delete',danger:true})){await api('/stock/usage/'+r.id,{method:'DELETE'});go()}}}>Delete</AB></td>}</tr>)}{d&&!d.usage.length&&<tr><td colSpan="5" className="muted">Nothing issued yet.</td></tr>}</tbody></table></div></Card></>}
,'i'));
   if(!m)continue;name=m[1];qty=m[2];unit=m[3];rate=m[4];amount=m[6];
  }
  name=name.replace(/^[\d.)-]+\s*/,'').replace(/\s{2,}/g,' ').trim();
  if(name.length<2||/^(total|tax|discount|round off)$/i.test(name))continue;
  const unitMap={NO:'NOS',PC:'PCS',KGS:'KG',GM:'G',L:'LTR',M:'MTR',SQM:'SQMTR',BAGS:'BAG'};
  unit=unitMap[unit.toUpperCase()]||unit.toUpperCase();
  const rowGst=defaultGst;
  const numeric=(v)=>String(v||'').replace(/,/g,'');
  const q=+numeric(qty),r=+numeric(rate),amt=+numeric(amount);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(r)||r<0)continue;
  // Some invoice formats print amount before rate; prefer the value that reconciles with qty × rate.
  if(amt>0&&Math.abs(q*r-amt)>Math.max(2,amt*.03)&&Math.abs(q*amt-r)<Math.max(2,r*.03)){const swap=rate;rate=amount;amount=swap}
  items.push({name,category:CATEGORIES[0],hsn,qty:numeric(qty),unit,rate:numeric(rate),gst:rowGst});
 }
 return{gstin,bill_date,bill_no,supplier,pan,phone,items,detected:{gstin:!!gstin,bill_date:!!bill_date,bill_no:!!bill_no,supplier:!!supplier,items:items.length>0,pan:!!pan,phone:!!phone},gstins};
}
async function prepareBillImage(file){
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const scale=Math.min(1,2800/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data;
  for(let i=0;i<px.length;i+=4){const gray=px[i]*.299+px[i+1]*.587+px[i+2]*.114,contrast=Math.max(0,Math.min(255,(gray-128)*1.28+128));px[i]=px[i+1]=px[i+2]=contrast}
  ctx.putImageData(data,0,0);return canvas;
 }finally{URL.revokeObjectURL(url)}
}

const Status=({s})=><span className={'tag '+(s==='approved'?'good':s==='rejected'?'bad':'warn')}>{s==='approved'?'Approved':s==='rejected'?'Rejected':'Waiting approval'}</span>;
const qtyText=items=>Object.entries(items.reduce((a,i)=>(a[i.unit]=r2((a[i.unit]||0)+i.qty),a),{})).map(([u,q])=>q+' '+u).join(', ');

async function decide(p,decision,after){
 let note='';if(decision==='rejected'){note=await ask({title:'Reject this purchase?',text:`${p.supplier} · ${inr(p.total)}`,input:'Reason for rejecting',ok:'Reject',danger:true,check:v=>v?'':'Write the reason'});if(note===null)return}
 else if(!await ask({title:'Approve this purchase?',text:`${p.supplier} · ${inr(p.total)} · ${qtyText(p.items)}`,ok:'Approve'}))return;
 try{await api(`/purchases/${p.id}/decision`,{method:'POST',body:{decision,note}});window.dispatchEvent(new Event('vilsun:badges'));after()}catch(e){notify(e.message,true)}}

export function Purchase({u}){const[tab,setTab]=useState('bill');
 return<><div className="ph"><h1>Purchase</h1><div className="row"><Link className="btn ghost" to="/purchase/new/request">New purchase request</Link><Link className="btn" to="/purchase/new/bill">Enter purchase bill</Link></div></div>
  <div className="tabs">{[['bill','Purchase bills'],['request','Purchase requests'],['stock','Stock & issue']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
  {tab==='stock'?<Stock u={u}/>:<Register kind={tab} u={u}/>}</>}

function Register({kind}){const[l,,e]=useLoad(()=>api('/purchases'),[]),[q,setQ]=useState(''),[st,setSt]=useState('');
 const rows=(l||[]).filter(p=>p.kind===kind&&(!st||p.status===st)&&(!q||(p.supplier+p.bill_no+p.gstin+p.items.map(i=>i.name).join()).toLowerCase().includes(q.toLowerCase())));
 const ok=rows.filter(p=>p.status==='approved'),total=ok.reduce((a,p)=>a+p.total,0),due=ok.reduce((a,p)=>a+(p.legacy_id?0:p.total-p.paid),0);
 return<><Err e={e}/>{kind==='bill'&&<div className="kpis three"><div className="kpi"><span>Approved purchases</span><b>{inr(total)}</b></div><div className="kpi bad"><span>To pay to suppliers</span><b>{inr(due)}</b></div><div className="kpi"><span>Waiting for approval</span><b>{(l||[]).filter(p=>p.status==='pending').length}</b></div></div>}
  <Card><div className="row filters"><input placeholder="Search supplier, bill no., GSTIN or item" value={q} onChange={x=>setQ(x.target.value)}/><select value={st} onChange={x=>setSt(x.target.value)}><option value="">All statuses</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
  <div className="tw"><table><thead><tr><th>Date</th><th>{kind==='bill'?'Bill no.':'Reference'}</th><th>Supplier</th><th>Quantity</th><th className="r">Amount</th><th>Status</th><th>Proof</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td>{dmy(p.bill_date)}</td><td><b>{p.bill_no||'PR-'+p.id}</b></td><td>{p.supplier}<small className="blk">{p.items.map(i=>i.name).join(', ')}</small></td><td>{qtyText(p.items)}</td><td className="r"><b>{inr(p.total)}</b></td><td><Status s={p.status}/></td><td>{p.proof_file_id?'📎':'—'}</td><td className="r"><Link className="ab edit" to={'/purchase/'+p.id}>Open</Link></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="8" className="muted">{kind==='bill'?'No purchase bills here yet.':'No purchase requests here yet.'}</td></tr>}</tbody></table></div></Card></>}

export function Approvals(){const[l,go,e]=useLoad(()=>api('/purchases'),[]),rows=(l||[]).filter(p=>p.status==='pending');
 return<><div className="ph"><h1>Approvals</h1></div><p className="muted">Purchases sent by your team. Nothing is added to stock until you approve it.</p><Err e={e}/>
  {rows.map(p=><Card key={p.id}><div className="ch"><h3>{p.kind==='request'?'Purchase request':'Bill '+p.bill_no} · {p.supplier}</h3><b>{inr(p.total)}</b></div>
   <p>{p.items.map(i=>`${i.name} – ${i.qty} ${i.unit} × ${inr(i.rate)}`).join('; ')}</p><p className="muted tiny">Sent by {p.created_name||'—'} · dated {dmy(p.bill_date)}{p.note&&' · '+p.note}{p.proof_file_id?' · proof attached':p.kind==='bill'?' · no proof attached':''}</p>
   <div className="row"><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button><Link className="ab edit" to={'/purchase/'+p.id}>View details</Link></div></Card>)}
  {l&&!rows.length&&<Card><p className="muted">Nothing is waiting for your approval.</p></Card>}</>}

const blankItem={name:'',category:CATEGORIES[0],hsn:'',qty:'',unit:'NOS',rate:'',gst:18};
export function PurchaseForm(){const{kind,id}=useParams(),nav=useNavigate(),from=useLocation().state?.from;
 const[old,,oe]=useLoad(()=>id?api('/purchases/'+id):Promise.resolve(null),[id]);
 if(oe)return<Err e={oe}/>;if(id&&!old)return<p>Loading…</p>;
 return<Form kind={kind||old.kind} old={old} from={from} nav={nav}/>}
function Form({kind,old,from,nav}){const src=old||from;
 const[f,setF]=useState(()=>({kind,supplier:src?.supplier||'',address:src?.address||'',gstin:src?.gstin||'',pan:src?.pan||'',phone:src?.phone||'',email:src?.email||'',bill_no:old?.bill_no||'',bill_date:old?.bill_date||today(),due_date:old?.due_date||'',
  place_of_supply:src?.place_of_supply||'Maharashtra (27)',intra:src?!!src.intra:true,bank:src?.bank||{},note:src?.note||'',request_id:from?.id||old?.request_id||null,items:src?.items||[blankItem]}));
 const[proof,setProof]=useState(null),[e,setE]=useState(),[busy,setBusy]=useState(false),[scanning,setScanning]=useState(false),[ocrText,setOcrText]=useState(''),[parties]=useLoad(()=>api('/parties').catch(()=>[]),[]);
 const set=(k,v)=>setF(p=>({...p,[k]:v})),it=(i,k,v)=>set('items',f.items.map((x,n)=>n===i?{...x,[k]:v}:x)),bk=(k,v)=>set('bank',{...f.bank,[k]:v});
 const taxable=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0)),0)),tax=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0))*(+i.gst||0)/100,0)),total=r2(taxable+tax);
 const fill=r=>setF(p=>{const d=r.details||{};return{...p,pan:r.pan,place_of_supply:`${r.state} (${r.state_code})`,intra:r.state_code==='27',supplier:d.name||p.supplier,address:d.address||p.address,phone:d.phone||p.phone,email:d.email||p.email}});
 const save=async()=>{if(!f.supplier.trim())return setE('Enter the supplier name');if(kind==='bill'&&!f.bill_no.trim())return setE('Enter the supplier’s bill number');
  if(!f.items.some(i=>i.name.trim()&&+i.qty>0&&i.rate!==''))return setE('Add at least one item with quantity and rate');
  setBusy(true);try{const r=await api(old?'/purchases/'+old.id:'/purchases',{method:old?'PUT':'POST',body:{...f,proof},quiet:true});window.dispatchEvent(new Event('vilsun:badges'));await done(kind==='request'?'Purchase request saved successfully':'Purchase bill saved successfully',r.msg);nav('/purchase')}catch(x){setE(x.message);setBusy(false)}};
 const pick=async file=>{if(!file)return;try{setProof(await toUpload(file));setE()}catch(x){setE(x.message)}}; const scanBill=async file=>{if(!file)return;if(!file.type.startsWith('image/'))return setE('Choose a bill photo (JPG, PNG or WEBP) for automatic reading.');setE();setScanning(true);try{setProof(await toUpload(file));const image=await prepareBillImage(file),worker=await createWorker('eng');try{const passes=[];for(const mode of ['6','4','11']){await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});passes.push(await worker.recognize(image))}const ranked=passes.sort((a,b)=>(b.data.confidence||0)-(a.data.confidence||0)),text=[...new Set(ranked.map(x=>x.data.text||'').flatMap(t=>t.split(/\r?\n/).map(z=>z.trim()).filter(Boolean)))].join('\n');setOcrText(text);const v=parseBillText(text),known=(parties||[]).find(p=>v.gstin&&String(p.gstin||'').replace(/\s/g,'').toUpperCase()===v.gstin.replace(/\s/g,'').toUpperCase());setF(p=>({...p,supplier:p.supplier||known?.name||v.supplier,gstin:p.gstin||v.gstin,address:p.address||known?.address||'',phone:p.phone||known?.phone||v.phone,email:p.email||known?.email||'',pan:p.pan||known?.pan||v.pan,bill_no:p.bill_no||v.bill_no,bill_date:v.bill_date||p.bill_date,items:v.items.length?[...v.items,...(p.items||[]).filter(old=>old.name&&!v.items.some(n=>n.name.toLowerCase()===old.name.toLowerCase()))]:p.items,intra:v.gstin?v.gstin.startsWith('27'):p.intra}));const found=Object.values(v.detected).filter(Boolean).length;const missing=Object.entries(v.detected).filter(([,ok])=>!ok).map(([k])=>({gstin:'GSTIN',bill_date:'bill date',bill_no:'bill number',supplier:'supplier name',items:'item rows',pan:'PAN',phone:'phone'}[k]));if(v.items.length)notify('Read '+found+'/7 bill fields and found '+v.items.length+' item row(s). Please verify all values and taxes before saving.');else notify('Read '+found+'/7 bill fields. Item rows were not clear enough; add or correct them manually.');if(missing.length)notify('Not detected: '+missing.join(', ')+'. Please complete these fields manually.')}finally{await worker.terminate()}}catch(x){setE('Could not read this image. Use a clear, straight, well-lit photo showing the full bill. '+x.message)}finally{setScanning(false)}};
 const I=(l,k,p={})=><label>{l}<input value={f[k]||''} onChange={x=>set(k,x.target.value)} {...p}/></label>;
 return<><div className="ph"><h1>{old?'Edit':'New'} {kind==='request'?'purchase request':'purchase bill'}</h1></div>
  <Card t="Scan supplier bill" ><div className="fg"><label className="upload full">Take a photo or choose a bill image<input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={x=>scanBill(x.target.files[0])}/></label><p className="muted tiny full">{scanning?"Reading bill image…":"We will try to detect supplier, GSTIN, bill number, date and item lines. Check every extracted value before saving."}</p>{ocrText&&<details className="full"><summary>View scanned text</summary><textarea rows="5" readOnly value={ocrText}/></details>}</div></Card><Card t="Supplier"><div className="fg"><label>Supplier GSTIN<GstinInput value={f.gstin} onChange={v=>set('gstin',v)} onFill={fill}/></label>
   <label>Supplier name *<Suggest title="LIST OF SUPPLIERS" value={f.supplier} onChange={v=>set('supplier',v)} list={q=>(parties||[]).filter(p=>p.type!=='customer'&&(!q||p.name.toLowerCase().includes(q))).map(p=>({t:p.name,s:p.gstin||'',p}))} onPick={({p})=>setF(x=>({...x,supplier:p.name,address:p.address||'',gstin:p.gstin||'',phone:p.phone||'',email:p.email||'',intra:p.gstin?p.gstin.startsWith('27'):x.intra}))}/></label>
   {I('Address','address')}{I('PAN','pan')}{I('Phone','phone')}{I('Email','email')}{I('Place of supply','place_of_supply')}</div></Card>
  <Card t="Bill details"><div className="fg">{I(kind==='bill'?'Supplier bill / invoice no. *':'Reference (optional)','bill_no')}{I(kind==='bill'?'Bill date *':'Request date *','bill_date',{type:'date',max:today()})}{I(kind==='bill'?'Due date':'Needed by','due_date',{type:'date'})}
   <label>Tax type<select value={f.intra?1:0} onChange={x=>set('intra',x.target.value==='1')}><option value="1">Same state (CGST + SGST)</option><option value="0">Other state (IGST)</option></select></label></div></Card>
  <Card t="Items" right={<button className="btn ghost sm" onClick={()=>set('items',[...f.items,blankItem])}>Add item</button>}><div className="tw"><table className="edit items-edit"><thead><tr><th>Item / material *</th><th>Category</th><th>HSN/SAC</th><th>Qty *</th><th>Unit</th><th>Rate (₹) *</th><th>GST %</th><th className="r">Amount</th><th/></tr></thead><tbody>
   {f.items.map((x,i)=><tr key={i}><td><input value={x.name} onChange={v=>it(i,'name',v.target.value)}/></td><td><select value={x.category} onChange={v=>it(i,'category',v.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input value={x.hsn} onChange={v=>it(i,'hsn',v.target.value.replace(/\D/g,'').slice(0,8))}/></td><td><input type="number" min="0" value={x.qty} onChange={v=>it(i,'qty',v.target.value)}/></td><td><select value={x.unit} onChange={v=>it(i,'unit',v.target.value)}>{UOMS.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input type="number" min="0" value={x.rate} onChange={v=>it(i,'rate',v.target.value)}/></td><td><select value={x.gst} onChange={v=>it(i,'gst',+v.target.value)}>{[0,5,12,18,28,40].map(g=><option key={g}>{g}</option>)}</select></td><td className="r">{inr((+x.qty||0)*(+x.rate||0))}</td><td>{f.items.length>1&&<button className="x" aria-label="Remove item" onClick={()=>set('items',f.items.filter((_,n)=>n!==i))}>✕</button>}</td></tr>)}</tbody></table></div></Card>
  <div className="grid2"><Card t="Supplier bank details and note"><div className="fg">{[['Bank name','name'],['Branch','branch'],['Account name','holder'],['Account number','account'],['IFSC','ifsc']].map(([l,k])=><label key={k}>{l}<input value={f.bank[k]||''} onChange={x=>bk(k,x.target.value)}/></label>)}</div>
    <label className="full">Note / terms<textarea rows="2" value={f.note} onChange={x=>set('note',x.target.value)}/></label>
    <label className="upload">{kind==='bill'?'Proof photo or PDF of the bill':'Attach quotation or photo (optional)'}<input type="file" accept="image/*,application/pdf" onChange={x=>pick(x.target.files[0])}/></label>
    {proof?<p className="ok">✓ {proof.name} ready to upload</p>:old?.proof_file_id?<p className="muted tiny">A proof is already attached. Choose a file only to replace it.</p>:null}
    {proof?.data.startsWith('data:image')&&<img className="preview" src={proof.data} alt="Bill proof preview"/>}</Card>
   <Card t="Summary">{[['Taxable value',taxable],...(f.intra?[['CGST',tax/2],['SGST',tax/2]]:[['IGST',tax]])].map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(total)}</b></div><Err e={e}/><button className="btn wide" disabled={busy} onClick={save}>{busy?'Saving…':'Save'}</button></Card></div></>}

export function PurchaseView({u}){const{id}=useParams(),nav=useNavigate(),[p,go,e]=useLoad(()=>api('/purchases/'+id),[id]);const[pay,setPay]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!p)return<p>Loading…</p>;const bal=p.total-p.paid,admin=u.role==='admin';
 const record=async()=>{try{await api(`/purchases/${p.id}/payments`,{method:'POST',body:pay});setPay({...pay,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 const del=async()=>{if(!await ask({title:'Delete this purchase entry?',text:'It is removed from stock and reports. This cannot be undone.',ok:'Delete',danger:true}))return;await api('/purchases/'+p.id,{method:'DELETE'});nav('/purchase')};
 const F=(l,v)=>v?<div><b>{l}</b><span>{v}</span></div>:null;
 return<><Link className="back" to="/purchase">← Back to purchase</Link><div className="ph"><h1>{p.kind==='request'?'Purchase request PR-'+p.id:'Bill '+p.bill_no}</h1><div className="row"><Status s={p.status}/>
   {admin&&p.status==='pending'&&<><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button></>}
   {(admin||p.status!=='approved')&&<Link className="btn ghost" to={`/purchase/${p.id}/edit`}>Edit</Link>}
   {p.kind==='request'&&p.status==='approved'&&<Link className="btn" to="/purchase/new/bill" state={{from:p}}>Enter the bill for this</Link>}{admin&&<AB k="danger" i="trash" onClick={del}>Delete</AB>}</div></div>
  {p.status==='rejected'&&<p className="note">Rejected by {p.decided_name}: {p.decision_note}. Edit and save to send it again.</p>}
  <Card t="Supplier and bill"><div className="facts">{F('Supplier',p.supplier)}{F('GSTIN',p.gstin)}{F('PAN',p.pan)}{F('Address',p.address)}{F('Phone',p.phone)}{F('Email',p.email)}{F('Place of supply',p.place_of_supply)}{F('Date',dmy(p.bill_date))}{F('Due date',dmy(p.due_date))}{F('Entered by',p.created_name)}{F(p.status==='rejected'?'Rejected by':'Approved by',p.status!=='pending'&&p.decided_name)}
   {F('Bank',[p.bank?.name,p.bank?.branch].filter(Boolean).join(', '))}{F('Account',[p.bank?.holder,p.bank?.account].filter(Boolean).join(' · '))}{F('IFSC',p.bank?.ifsc)}{F('Note',p.note)}</div></Card>
  <Card t="Items"><div className="tw"><table><thead><tr><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST %</th></tr></thead><tbody>{p.items.map((i,n)=><tr key={n}><td><b>{i.name}</b><small className="blk">{i.category}</small></td><td>{i.hsn}</td><td className="r">{i.qty} {i.unit}</td><td className="r">{inr(i.rate)}</td><td className="r">{inr(i.qty*i.rate)}</td><td className="r">{i.gst}%</td></tr>)}</tbody></table></div>
   {[['Taxable value',p.taxable],['CGST',p.cgst],['SGST',p.sgst],['IGST',p.igst]].filter(x=>x[1]).map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(p.total)}</b></div></Card>
  <Card t="Proof">{p.proof_file_id?<FileView id={p.proof_file_id} name="Purchase bill proof" mime="image/jpeg"/>:<p className="muted">No photo or PDF attached. Use Edit to add one.</p>}</Card>
  {p.kind==='bill'&&p.status==='approved'&&!p.legacy_id&&<Card t={`Payments to supplier · balance ${inr(bal)}`}>{p.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div></div>)}
   {bal>.005&&['admin','accounts'].includes(u.role)&&<div className="fg pay"><label>Amount<input type="number" value={pay.amount} placeholder={r2(bal)} onChange={x=>setPay({...pay,amount:x.target.value})}/></label><label>Mode<select value={pay.mode} onChange={x=>setPay({...pay,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label><label>Date<input type="date" max={today()} value={pay.paid_on} onChange={x=>setPay({...pay,paid_on:x.target.value})}/></label><label>Reference<input value={pay.reference} onChange={x=>setPay({...pay,reference:x.target.value})}/></label><button className="btn" onClick={record}>Record payment</button></div>}<Err e={pe}/></Card>}</>}

function Stock({u}){const[d,go,e]=useLoad(()=>api('/stock'),[]),[g,setG]=useState({usage_date:today(),item:'',qty:'',used_for:''}),[er,setEr]=useState();
 const can=['admin','production'].includes(u.role),key=x=>[x.name,x.category,x.unit].join('||'),avail=(d?.stock||[]).filter(x=>x.remaining>0),it=avail.find(x=>key(x)===g.item);
 const use=async()=>{if(!it)return setEr('Choose the material used');try{await api('/stock/usage',{method:'POST',body:{usage_date:g.usage_date,name:it.name,category:it.category,unit:it.unit,qty:g.qty,used_for:g.used_for}});setG({...g,item:'',qty:'',used_for:''});setEr();go()}catch(x){setEr(x.message)}};
 return<><Err e={e}/><Card t="Stock in hand"><div className="tw"><table><thead><tr><th>Material</th><th>Category</th><th className="r">Purchased</th><th className="r">Used</th><th className="r">In stock</th><th className="r">Value</th><th>Level</th></tr></thead><tbody>
   {d?.stock.map(x=>{const[l,c]=x.remaining<=0?['Out of stock','bad']:x.remaining<=x.purchased*.15?['Low','warn']:['In stock','good'];return<tr key={key(x)}><td><b>{x.name}</b></td><td>{x.category}</td><td className="r">{x.purchased} {x.unit}</td><td className="r">{x.used} {x.unit}</td><td className="r"><b>{x.remaining} {x.unit}</b></td><td className="r">{inr(x.value)}</td><td><span className={'tag '+c}>{l}</span></td></tr>})}
   {d&&!d.stock.length&&<tr><td colSpan="7" className="muted">Stock appears here after a purchase bill is approved.</td></tr>}</tbody></table></div></Card>
  {can&&<Card t="Issue material to production"><div className="fg"><label>Date<input type="date" max={today()} value={g.usage_date} onChange={x=>setG({...g,usage_date:x.target.value})}/></label><label>Material<select value={g.item} onChange={x=>setG({...g,item:x.target.value})}><option value="">Choose…</option>{avail.map(x=><option key={key(x)} value={key(x)}>{x.name} – {x.remaining} {x.unit} left</option>)}</select></label>
    <Field l={'Quantity'+(it?` (${it.unit})`:'')}><input type="number" min="0" value={g.qty} onChange={x=>setG({...g,qty:x.target.value})}/></Field><label>Used for (job / order)<input value={g.used_for} onChange={x=>setG({...g,used_for:x.target.value})}/></label></div><Err e={er}/><button className="btn" onClick={use}>Save issue</button></Card>}
  <Card t="Issue history"><div className="tw"><table><thead><tr><th>Date</th><th>Material</th><th>Used for</th><th className="r">Quantity</th>{u.role==='admin'&&<th/>}</tr></thead><tbody>{d?.usage.map(r=><tr key={r.id}><td>{dmy(r.usage_date)}</td><td>{r.material_name}</td><td>{r.used_for}</td><td className="r">{r.quantity_kg} {r.unit}</td>
   {u.role==='admin'&&<td className="r"><AB k="danger" i="trash" onClick={async()=>{if(await ask({title:'Delete this issue entry?',text:'The material goes back into stock.',ok:'Delete',danger:true})){await api('/stock/usage/'+r.id,{method:'DELETE'});go()}}}>Delete</AB></td>}</tr>)}{d&&!d.usage.length&&<tr><td colSpan="5" className="muted">Nothing issued yet.</td></tr>}</tbody></table></div></Card></>}
,'i'));
  let name,hsn='',qty,unit,rate,amount;
  if(m){name=m[1];hsn=m[2];qty=m[3];unit=m[4];rate=m[5];amount=m[7]}
  else{
   m=raw.match(new RegExp('^(.+?)\\s+([\\d,]+(?:\\.\\d+)?)\\s*('+unitPattern+')\\s+([\\d,]+(?:\\.\\d+)?)\\s+(?:('+unitPattern+')\\s+)?([\\d,]+(?:\\.\\d{1,2})?)$','i'));
   if(!m)continue;name=m[1];qty=m[2];unit=m[3];rate=m[4];amount=m[6];
  }
  name=name.replace(/^[\d.)-]+\s*/,'').replace(/\s{2,}/g,' ').trim();
  if(name.length<2||/^(total|tax|discount|round off)$/i.test(name))continue;
  const unitMap={NO:'NOS',PC:'PCS',KGS:'KG',GM:'G',L:'LTR',M:'MTR',SQM:'SQMTR',BAGS:'BAG'};
  unit=unitMap[unit.toUpperCase()]||unit.toUpperCase();
  const rowGst=defaultGst;
  const numeric=(v)=>String(v||'').replace(/,/g,'');
  const q=+numeric(qty),r=+numeric(rate),amt=+numeric(amount);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(r)||r<0)continue;
  // Some invoice formats print amount before rate; prefer the value that reconciles with qty × rate.
  if(amt>0&&Math.abs(q*r-amt)>Math.max(2,amt*.03)&&Math.abs(q*amt-r)<Math.max(2,r*.03)){const swap=rate;rate=amount;amount=swap}
  items.push({name,category:CATEGORIES[0],hsn,qty:numeric(qty),unit,rate:numeric(rate),gst:rowGst});
 }
 return{gstin,bill_date,bill_no,supplier,pan,phone,items,detected:{gstin:!!gstin,bill_date:!!bill_date,bill_no:!!bill_no,supplier:!!supplier,items:items.length>0,pan:!!pan,phone:!!phone},gstins};
}
async function prepareBillImage(file){
 const url=URL.createObjectURL(file);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});
  const scale=Math.min(1,2800/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),px=data.data;
  for(let i=0;i<px.length;i+=4){const gray=px[i]*.299+px[i+1]*.587+px[i+2]*.114,contrast=Math.max(0,Math.min(255,(gray-128)*1.28+128));px[i]=px[i+1]=px[i+2]=contrast}
  ctx.putImageData(data,0,0);return canvas;
 }finally{URL.revokeObjectURL(url)}
}

const Status=({s})=><span className={'tag '+(s==='approved'?'good':s==='rejected'?'bad':'warn')}>{s==='approved'?'Approved':s==='rejected'?'Rejected':'Waiting approval'}</span>;
const qtyText=items=>Object.entries(items.reduce((a,i)=>(a[i.unit]=r2((a[i.unit]||0)+i.qty),a),{})).map(([u,q])=>q+' '+u).join(', ');

async function decide(p,decision,after){
 let note='';if(decision==='rejected'){note=await ask({title:'Reject this purchase?',text:`${p.supplier} · ${inr(p.total)}`,input:'Reason for rejecting',ok:'Reject',danger:true,check:v=>v?'':'Write the reason'});if(note===null)return}
 else if(!await ask({title:'Approve this purchase?',text:`${p.supplier} · ${inr(p.total)} · ${qtyText(p.items)}`,ok:'Approve'}))return;
 try{await api(`/purchases/${p.id}/decision`,{method:'POST',body:{decision,note}});window.dispatchEvent(new Event('vilsun:badges'));after()}catch(e){notify(e.message,true)}}

export function Purchase({u}){const[tab,setTab]=useState('bill');
 return<><div className="ph"><h1>Purchase</h1><div className="row"><Link className="btn ghost" to="/purchase/new/request">New purchase request</Link><Link className="btn" to="/purchase/new/bill">Enter purchase bill</Link></div></div>
  <div className="tabs">{[['bill','Purchase bills'],['request','Purchase requests'],['stock','Stock & issue']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
  {tab==='stock'?<Stock u={u}/>:<Register kind={tab} u={u}/>}</>}

function Register({kind}){const[l,,e]=useLoad(()=>api('/purchases'),[]),[q,setQ]=useState(''),[st,setSt]=useState('');
 const rows=(l||[]).filter(p=>p.kind===kind&&(!st||p.status===st)&&(!q||(p.supplier+p.bill_no+p.gstin+p.items.map(i=>i.name).join()).toLowerCase().includes(q.toLowerCase())));
 const ok=rows.filter(p=>p.status==='approved'),total=ok.reduce((a,p)=>a+p.total,0),due=ok.reduce((a,p)=>a+(p.legacy_id?0:p.total-p.paid),0);
 return<><Err e={e}/>{kind==='bill'&&<div className="kpis three"><div className="kpi"><span>Approved purchases</span><b>{inr(total)}</b></div><div className="kpi bad"><span>To pay to suppliers</span><b>{inr(due)}</b></div><div className="kpi"><span>Waiting for approval</span><b>{(l||[]).filter(p=>p.status==='pending').length}</b></div></div>}
  <Card><div className="row filters"><input placeholder="Search supplier, bill no., GSTIN or item" value={q} onChange={x=>setQ(x.target.value)}/><select value={st} onChange={x=>setSt(x.target.value)}><option value="">All statuses</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
  <div className="tw"><table><thead><tr><th>Date</th><th>{kind==='bill'?'Bill no.':'Reference'}</th><th>Supplier</th><th>Quantity</th><th className="r">Amount</th><th>Status</th><th>Proof</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td>{dmy(p.bill_date)}</td><td><b>{p.bill_no||'PR-'+p.id}</b></td><td>{p.supplier}<small className="blk">{p.items.map(i=>i.name).join(', ')}</small></td><td>{qtyText(p.items)}</td><td className="r"><b>{inr(p.total)}</b></td><td><Status s={p.status}/></td><td>{p.proof_file_id?'📎':'—'}</td><td className="r"><Link className="ab edit" to={'/purchase/'+p.id}>Open</Link></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="8" className="muted">{kind==='bill'?'No purchase bills here yet.':'No purchase requests here yet.'}</td></tr>}</tbody></table></div></Card></>}

export function Approvals(){const[l,go,e]=useLoad(()=>api('/purchases'),[]),rows=(l||[]).filter(p=>p.status==='pending');
 return<><div className="ph"><h1>Approvals</h1></div><p className="muted">Purchases sent by your team. Nothing is added to stock until you approve it.</p><Err e={e}/>
  {rows.map(p=><Card key={p.id}><div className="ch"><h3>{p.kind==='request'?'Purchase request':'Bill '+p.bill_no} · {p.supplier}</h3><b>{inr(p.total)}</b></div>
   <p>{p.items.map(i=>`${i.name} – ${i.qty} ${i.unit} × ${inr(i.rate)}`).join('; ')}</p><p className="muted tiny">Sent by {p.created_name||'—'} · dated {dmy(p.bill_date)}{p.note&&' · '+p.note}{p.proof_file_id?' · proof attached':p.kind==='bill'?' · no proof attached':''}</p>
   <div className="row"><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button><Link className="ab edit" to={'/purchase/'+p.id}>View details</Link></div></Card>)}
  {l&&!rows.length&&<Card><p className="muted">Nothing is waiting for your approval.</p></Card>}</>}

const blankItem={name:'',category:CATEGORIES[0],hsn:'',qty:'',unit:'NOS',rate:'',gst:18};
export function PurchaseForm(){const{kind,id}=useParams(),nav=useNavigate(),from=useLocation().state?.from;
 const[old,,oe]=useLoad(()=>id?api('/purchases/'+id):Promise.resolve(null),[id]);
 if(oe)return<Err e={oe}/>;if(id&&!old)return<p>Loading…</p>;
 return<Form kind={kind||old.kind} old={old} from={from} nav={nav}/>}
function Form({kind,old,from,nav}){const src=old||from;
 const[f,setF]=useState(()=>({kind,supplier:src?.supplier||'',address:src?.address||'',gstin:src?.gstin||'',pan:src?.pan||'',phone:src?.phone||'',email:src?.email||'',bill_no:old?.bill_no||'',bill_date:old?.bill_date||today(),due_date:old?.due_date||'',
  place_of_supply:src?.place_of_supply||'Maharashtra (27)',intra:src?!!src.intra:true,bank:src?.bank||{},note:src?.note||'',request_id:from?.id||old?.request_id||null,items:src?.items||[blankItem]}));
 const[proof,setProof]=useState(null),[e,setE]=useState(),[busy,setBusy]=useState(false),[scanning,setScanning]=useState(false),[ocrText,setOcrText]=useState(''),[parties]=useLoad(()=>api('/parties').catch(()=>[]),[]);
 const set=(k,v)=>setF(p=>({...p,[k]:v})),it=(i,k,v)=>set('items',f.items.map((x,n)=>n===i?{...x,[k]:v}:x)),bk=(k,v)=>set('bank',{...f.bank,[k]:v});
 const taxable=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0)),0)),tax=r2(f.items.reduce((a,i)=>a+r2((+i.qty||0)*(+i.rate||0))*(+i.gst||0)/100,0)),total=r2(taxable+tax);
 const fill=r=>setF(p=>{const d=r.details||{};return{...p,pan:r.pan,place_of_supply:`${r.state} (${r.state_code})`,intra:r.state_code==='27',supplier:d.name||p.supplier,address:d.address||p.address,phone:d.phone||p.phone,email:d.email||p.email}});
 const save=async()=>{if(!f.supplier.trim())return setE('Enter the supplier name');if(kind==='bill'&&!f.bill_no.trim())return setE('Enter the supplier’s bill number');
  if(!f.items.some(i=>i.name.trim()&&+i.qty>0&&i.rate!==''))return setE('Add at least one item with quantity and rate');
  setBusy(true);try{const r=await api(old?'/purchases/'+old.id:'/purchases',{method:old?'PUT':'POST',body:{...f,proof},quiet:true});window.dispatchEvent(new Event('vilsun:badges'));await done(kind==='request'?'Purchase request saved successfully':'Purchase bill saved successfully',r.msg);nav('/purchase')}catch(x){setE(x.message);setBusy(false)}};
 const pick=async file=>{if(!file)return;try{setProof(await toUpload(file));setE()}catch(x){setE(x.message)}}; const scanBill=async file=>{if(!file)return;if(!file.type.startsWith('image/'))return setE('Choose a bill photo (JPG, PNG or WEBP) for automatic reading.');setE();setScanning(true);try{setProof(await toUpload(file));const image=await prepareBillImage(file),worker=await createWorker('eng');try{const passes=[];for(const mode of ['6','4','11']){await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});passes.push(await worker.recognize(image))}const ranked=passes.sort((a,b)=>(b.data.confidence||0)-(a.data.confidence||0)),text=[...new Set(ranked.map(x=>x.data.text||'').flatMap(t=>t.split(/\r?\n/).map(z=>z.trim()).filter(Boolean)))].join('\n');setOcrText(text);const v=parseBillText(text),known=(parties||[]).find(p=>v.gstin&&String(p.gstin||'').replace(/\s/g,'').toUpperCase()===v.gstin.replace(/\s/g,'').toUpperCase());setF(p=>({...p,supplier:p.supplier||known?.name||v.supplier,gstin:p.gstin||v.gstin,address:p.address||known?.address||'',phone:p.phone||known?.phone||v.phone,email:p.email||known?.email||'',pan:p.pan||known?.pan||v.pan,bill_no:p.bill_no||v.bill_no,bill_date:v.bill_date||p.bill_date,items:v.items.length?[...v.items,...(p.items||[]).filter(old=>old.name&&!v.items.some(n=>n.name.toLowerCase()===old.name.toLowerCase()))]:p.items,intra:v.gstin?v.gstin.startsWith('27'):p.intra}));const found=Object.values(v.detected).filter(Boolean).length;const missing=Object.entries(v.detected).filter(([,ok])=>!ok).map(([k])=>({gstin:'GSTIN',bill_date:'bill date',bill_no:'bill number',supplier:'supplier name',items:'item rows',pan:'PAN',phone:'phone'}[k]));if(v.items.length)notify('Read '+found+'/7 bill fields and found '+v.items.length+' item row(s). Please verify all values and taxes before saving.');else notify('Read '+found+'/7 bill fields. Item rows were not clear enough; add or correct them manually.');if(missing.length)notify('Not detected: '+missing.join(', ')+'. Please complete these fields manually.')}finally{await worker.terminate()}}catch(x){setE('Could not read this image. Use a clear, straight, well-lit photo showing the full bill. '+x.message)}finally{setScanning(false)}};
 const I=(l,k,p={})=><label>{l}<input value={f[k]||''} onChange={x=>set(k,x.target.value)} {...p}/></label>;
 return<><div className="ph"><h1>{old?'Edit':'New'} {kind==='request'?'purchase request':'purchase bill'}</h1></div>
  <Card t="Scan supplier bill" ><div className="fg"><label className="upload full">Take a photo or choose a bill image<input type="file" accept="image/*" capture="environment" disabled={scanning} onChange={x=>scanBill(x.target.files[0])}/></label><p className="muted tiny full">{scanning?"Reading bill image…":"We will try to detect supplier, GSTIN, bill number, date and item lines. Check every extracted value before saving."}</p>{ocrText&&<details className="full"><summary>View scanned text</summary><textarea rows="5" readOnly value={ocrText}/></details>}</div></Card><Card t="Supplier"><div className="fg"><label>Supplier GSTIN<GstinInput value={f.gstin} onChange={v=>set('gstin',v)} onFill={fill}/></label>
   <label>Supplier name *<Suggest title="LIST OF SUPPLIERS" value={f.supplier} onChange={v=>set('supplier',v)} list={q=>(parties||[]).filter(p=>p.type!=='customer'&&(!q||p.name.toLowerCase().includes(q))).map(p=>({t:p.name,s:p.gstin||'',p}))} onPick={({p})=>setF(x=>({...x,supplier:p.name,address:p.address||'',gstin:p.gstin||'',phone:p.phone||'',email:p.email||'',intra:p.gstin?p.gstin.startsWith('27'):x.intra}))}/></label>
   {I('Address','address')}{I('PAN','pan')}{I('Phone','phone')}{I('Email','email')}{I('Place of supply','place_of_supply')}</div></Card>
  <Card t="Bill details"><div className="fg">{I(kind==='bill'?'Supplier bill / invoice no. *':'Reference (optional)','bill_no')}{I(kind==='bill'?'Bill date *':'Request date *','bill_date',{type:'date',max:today()})}{I(kind==='bill'?'Due date':'Needed by','due_date',{type:'date'})}
   <label>Tax type<select value={f.intra?1:0} onChange={x=>set('intra',x.target.value==='1')}><option value="1">Same state (CGST + SGST)</option><option value="0">Other state (IGST)</option></select></label></div></Card>
  <Card t="Items" right={<button className="btn ghost sm" onClick={()=>set('items',[...f.items,blankItem])}>Add item</button>}><div className="tw"><table className="edit items-edit"><thead><tr><th>Item / material *</th><th>Category</th><th>HSN/SAC</th><th>Qty *</th><th>Unit</th><th>Rate (₹) *</th><th>GST %</th><th className="r">Amount</th><th/></tr></thead><tbody>
   {f.items.map((x,i)=><tr key={i}><td><input value={x.name} onChange={v=>it(i,'name',v.target.value)}/></td><td><select value={x.category} onChange={v=>it(i,'category',v.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input value={x.hsn} onChange={v=>it(i,'hsn',v.target.value.replace(/\D/g,'').slice(0,8))}/></td><td><input type="number" min="0" value={x.qty} onChange={v=>it(i,'qty',v.target.value)}/></td><td><select value={x.unit} onChange={v=>it(i,'unit',v.target.value)}>{UOMS.map(c=><option key={c}>{c}</option>)}</select></td>
    <td><input type="number" min="0" value={x.rate} onChange={v=>it(i,'rate',v.target.value)}/></td><td><select value={x.gst} onChange={v=>it(i,'gst',+v.target.value)}>{[0,5,12,18,28,40].map(g=><option key={g}>{g}</option>)}</select></td><td className="r">{inr((+x.qty||0)*(+x.rate||0))}</td><td>{f.items.length>1&&<button className="x" aria-label="Remove item" onClick={()=>set('items',f.items.filter((_,n)=>n!==i))}>✕</button>}</td></tr>)}</tbody></table></div></Card>
  <div className="grid2"><Card t="Supplier bank details and note"><div className="fg">{[['Bank name','name'],['Branch','branch'],['Account name','holder'],['Account number','account'],['IFSC','ifsc']].map(([l,k])=><label key={k}>{l}<input value={f.bank[k]||''} onChange={x=>bk(k,x.target.value)}/></label>)}</div>
    <label className="full">Note / terms<textarea rows="2" value={f.note} onChange={x=>set('note',x.target.value)}/></label>
    <label className="upload">{kind==='bill'?'Proof photo or PDF of the bill':'Attach quotation or photo (optional)'}<input type="file" accept="image/*,application/pdf" onChange={x=>pick(x.target.files[0])}/></label>
    {proof?<p className="ok">✓ {proof.name} ready to upload</p>:old?.proof_file_id?<p className="muted tiny">A proof is already attached. Choose a file only to replace it.</p>:null}
    {proof?.data.startsWith('data:image')&&<img className="preview" src={proof.data} alt="Bill proof preview"/>}</Card>
   <Card t="Summary">{[['Taxable value',taxable],...(f.intra?[['CGST',tax/2],['SGST',tax/2]]:[['IGST',tax]])].map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(total)}</b></div><Err e={e}/><button className="btn wide" disabled={busy} onClick={save}>{busy?'Saving…':'Save'}</button></Card></div></>}

export function PurchaseView({u}){const{id}=useParams(),nav=useNavigate(),[p,go,e]=useLoad(()=>api('/purchases/'+id),[id]);const[pay,setPay]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!p)return<p>Loading…</p>;const bal=p.total-p.paid,admin=u.role==='admin';
 const record=async()=>{try{await api(`/purchases/${p.id}/payments`,{method:'POST',body:pay});setPay({...pay,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 const del=async()=>{if(!await ask({title:'Delete this purchase entry?',text:'It is removed from stock and reports. This cannot be undone.',ok:'Delete',danger:true}))return;await api('/purchases/'+p.id,{method:'DELETE'});nav('/purchase')};
 const F=(l,v)=>v?<div><b>{l}</b><span>{v}</span></div>:null;
 return<><Link className="back" to="/purchase">← Back to purchase</Link><div className="ph"><h1>{p.kind==='request'?'Purchase request PR-'+p.id:'Bill '+p.bill_no}</h1><div className="row"><Status s={p.status}/>
   {admin&&p.status==='pending'&&<><button className="btn green" onClick={()=>decide(p,'approved',go)}>Approve</button><button className="btn ghost redtext" onClick={()=>decide(p,'rejected',go)}>Reject</button></>}
   {(admin||p.status!=='approved')&&<Link className="btn ghost" to={`/purchase/${p.id}/edit`}>Edit</Link>}
   {p.kind==='request'&&p.status==='approved'&&<Link className="btn" to="/purchase/new/bill" state={{from:p}}>Enter the bill for this</Link>}{admin&&<AB k="danger" i="trash" onClick={del}>Delete</AB>}</div></div>
  {p.status==='rejected'&&<p className="note">Rejected by {p.decided_name}: {p.decision_note}. Edit and save to send it again.</p>}
  <Card t="Supplier and bill"><div className="facts">{F('Supplier',p.supplier)}{F('GSTIN',p.gstin)}{F('PAN',p.pan)}{F('Address',p.address)}{F('Phone',p.phone)}{F('Email',p.email)}{F('Place of supply',p.place_of_supply)}{F('Date',dmy(p.bill_date))}{F('Due date',dmy(p.due_date))}{F('Entered by',p.created_name)}{F(p.status==='rejected'?'Rejected by':'Approved by',p.status!=='pending'&&p.decided_name)}
   {F('Bank',[p.bank?.name,p.bank?.branch].filter(Boolean).join(', '))}{F('Account',[p.bank?.holder,p.bank?.account].filter(Boolean).join(' · '))}{F('IFSC',p.bank?.ifsc)}{F('Note',p.note)}</div></Card>
  <Card t="Items"><div className="tw"><table><thead><tr><th>Item</th><th>HSN/SAC</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Taxable</th><th className="r">GST %</th></tr></thead><tbody>{p.items.map((i,n)=><tr key={n}><td><b>{i.name}</b><small className="blk">{i.category}</small></td><td>{i.hsn}</td><td className="r">{i.qty} {i.unit}</td><td className="r">{inr(i.rate)}</td><td className="r">{inr(i.qty*i.rate)}</td><td className="r">{i.gst}%</td></tr>)}</tbody></table></div>
   {[['Taxable value',p.taxable],['CGST',p.cgst],['SGST',p.sgst],['IGST',p.igst]].filter(x=>x[1]).map(([k,v])=><div className="li" key={k}><span>{k}</span><span>{inr(v)}</span></div>)}<div className="li big"><b>Total</b><b>{inr(p.total)}</b></div></Card>
  <Card t="Proof">{p.proof_file_id?<FileView id={p.proof_file_id} name="Purchase bill proof" mime="image/jpeg"/>:<p className="muted">No photo or PDF attached. Use Edit to add one.</p>}</Card>
  {p.kind==='bill'&&p.status==='approved'&&!p.legacy_id&&<Card t={`Payments to supplier · balance ${inr(bal)}`}>{p.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div></div>)}
   {bal>.005&&['admin','accounts'].includes(u.role)&&<div className="fg pay"><label>Amount<input type="number" value={pay.amount} placeholder={r2(bal)} onChange={x=>setPay({...pay,amount:x.target.value})}/></label><label>Mode<select value={pay.mode} onChange={x=>setPay({...pay,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label><label>Date<input type="date" max={today()} value={pay.paid_on} onChange={x=>setPay({...pay,paid_on:x.target.value})}/></label><label>Reference<input value={pay.reference} onChange={x=>setPay({...pay,reference:x.target.value})}/></label><button className="btn" onClick={record}>Record payment</button></div>}<Err e={pe}/></Card>}</>}

function Stock({u}){const[d,go,e]=useLoad(()=>api('/stock'),[]),[g,setG]=useState({usage_date:today(),item:'',qty:'',used_for:''}),[er,setEr]=useState();
 const can=['admin','production'].includes(u.role),key=x=>[x.name,x.category,x.unit].join('||'),avail=(d?.stock||[]).filter(x=>x.remaining>0),it=avail.find(x=>key(x)===g.item);
 const use=async()=>{if(!it)return setEr('Choose the material used');try{await api('/stock/usage',{method:'POST',body:{usage_date:g.usage_date,name:it.name,category:it.category,unit:it.unit,qty:g.qty,used_for:g.used_for}});setG({...g,item:'',qty:'',used_for:''});setEr();go()}catch(x){setEr(x.message)}};
 return<><Err e={e}/><Card t="Stock in hand"><div className="tw"><table><thead><tr><th>Material</th><th>Category</th><th className="r">Purchased</th><th className="r">Used</th><th className="r">In stock</th><th className="r">Value</th><th>Level</th></tr></thead><tbody>
   {d?.stock.map(x=>{const[l,c]=x.remaining<=0?['Out of stock','bad']:x.remaining<=x.purchased*.15?['Low','warn']:['In stock','good'];return<tr key={key(x)}><td><b>{x.name}</b></td><td>{x.category}</td><td className="r">{x.purchased} {x.unit}</td><td className="r">{x.used} {x.unit}</td><td className="r"><b>{x.remaining} {x.unit}</b></td><td className="r">{inr(x.value)}</td><td><span className={'tag '+c}>{l}</span></td></tr>})}
   {d&&!d.stock.length&&<tr><td colSpan="7" className="muted">Stock appears here after a purchase bill is approved.</td></tr>}</tbody></table></div></Card>
  {can&&<Card t="Issue material to production"><div className="fg"><label>Date<input type="date" max={today()} value={g.usage_date} onChange={x=>setG({...g,usage_date:x.target.value})}/></label><label>Material<select value={g.item} onChange={x=>setG({...g,item:x.target.value})}><option value="">Choose…</option>{avail.map(x=><option key={key(x)} value={key(x)}>{x.name} – {x.remaining} {x.unit} left</option>)}</select></label>
    <Field l={'Quantity'+(it?` (${it.unit})`:'')}><input type="number" min="0" value={g.qty} onChange={x=>setG({...g,qty:x.target.value})}/></Field><label>Used for (job / order)<input value={g.used_for} onChange={x=>setG({...g,used_for:x.target.value})}/></label></div><Err e={er}/><button className="btn" onClick={use}>Save issue</button></Card>}
  <Card t="Issue history"><div className="tw"><table><thead><tr><th>Date</th><th>Material</th><th>Used for</th><th className="r">Quantity</th>{u.role==='admin'&&<th/>}</tr></thead><tbody>{d?.usage.map(r=><tr key={r.id}><td>{dmy(r.usage_date)}</td><td>{r.material_name}</td><td>{r.used_for}</td><td className="r">{r.quantity_kg} {r.unit}</td>
   {u.role==='admin'&&<td className="r"><AB k="danger" i="trash" onClick={async()=>{if(await ask({title:'Delete this issue entry?',text:'The material goes back into stock.',ok:'Delete',danger:true})){await api('/stock/usage/'+r.id,{method:'DELETE'});go()}}}>Delete</AB></td>}</tr>)}{d&&!d.usage.length&&<tr><td colSpan="5" className="muted">Nothing issued yet.</td></tr>}</tbody></table></div></Card></>}
