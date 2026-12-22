import{useState}from'react';
import{api}from'./lib.js';import{Card,Err,Field,AB,useLoad}from'./ui.jsx';import{ask,notify}from'./ui_extra.jsx';import{GstinInput}from'./gst.jsx';import{isPhone,isEmail,isGstin,digits}from'./validate.js';
export const PT_L={customer:'Customer',supplier:'Supplier / Vendor',both:'Customer + Supplier'};
/* popup used for "Create new" inside quotation / invoice / raw-material forms, and for edit */
export function PartyModal({init,onSave,onClose}){const blank={name:'',type:'customer',contact:'',phone:'',email:'',address:'',gstin:'',credit_days:30},[f,setF]=useState({...blank,...init}),[tried,setTried]=useState(false),[e,setE]=useState();
 const er={};if(f.name.trim().length<2)er.name='Enter the party name';if(f.phone&&!isPhone(f.phone))er.phone='Mobile number must be 10 digits';if(f.email&&!isEmail(f.email))er.email='Enter a valid email';if(f.gstin&&!isGstin(f.gstin))er.gstin='GSTIN must be 15 characters, like 27ABBFV0316Q1ZW';
 const save=async()=>{setTried(true);if(Object.keys(er).length)return;try{const r=await api(f.id?'/parties/'+f.id:'/parties',{method:f.id?'PUT':'POST',body:f});onSave(r)}catch(x){setE(x.message)}};
 return<div className="modalbg" onMouseDown={ev=>ev.target===ev.currentTarget&&onClose()}><div className="modal"><h3>{f.id?'Edit party':'Create new party'}</h3><div className="fg">
  <Field l="Party name *" err={tried&&er.name}><input value={f.name} onChange={x=>setF({...f,name:x.target.value})} autoFocus/></Field>
  <label>This party is a<select value={f.type} onChange={x=>setF({...f,type:x.target.value})}><option value="customer">Customer (we sell to)</option><option value="supplier">Supplier / Vendor (we buy from)</option><option value="both">Both</option></select></label>
  <label>Contact person<input value={f.contact} onChange={x=>setF({...f,contact:x.target.value})}/></label><Field l="Mobile number" err={tried&&er.phone}><input inputMode="numeric" maxLength={10} value={f.phone} onChange={x=>setF({...f,phone:digits(x.target.value)})}/></Field>
  <Field l="Email" err={tried&&er.email}><input value={f.email} onChange={x=>setF({...f,email:x.target.value})}/></Field><Field l="GSTIN (fills the details)" err={tried&&er.gstin}><GstinInput value={f.gstin||''} onChange={v=>setF(p=>({...p,gstin:v}))} onFill={r=>setF(p=>{const d=r.details||{};return{...p,name:p.name||d.name||'',address:p.address||d.address||'',phone:p.phone||d.phone||'',email:p.email||d.email||''}})}/></Field>
  <label>Address<input value={f.address} onChange={x=>setF({...f,address:x.target.value})}/></label><label>Credit days<input type="number" min="0" value={f.credit_days} onChange={x=>setF({...f,credit_days:x.target.value})}/></label></div><Err e={e}/>
  <div className="row"><button className="btn" onClick={save}>Save party</button><button className="btn ghost" onClick={onClose}>Cancel</button></div></div></div>}

export function Parties(){const[l,go,e]=useLoad(()=>api('/parties'),[]),[tab,setTab]=useState('all'),[q,setQ]=useState(''),[m,setM]=useState(null);
 const rows=(l||[]).filter(p=>(tab==='all'||(tab==='customer'?p.type!=='supplier':p.type!=='customer'))&&(!q||(p.name+p.gstin+p.contact+p.address).toLowerCase().includes(q.toLowerCase())));
 const del=async p=>{if(!await ask({title:`Delete ${p.name}?`,ok:'Delete',danger:true}))return;try{await api('/parties/'+p.id,{method:'DELETE'});go()}catch(x){notify(x.message,true)}};
 return<><div className="ph"><h1>Suppliers & customers</h1><button className="btn" onClick={()=>setM({})}>New party</button></div><Err e={e}/>
  <p className="muted">One list for everyone you do business with. Customers are suggested in quotations and invoices; suppliers / vendors are suggested when you record raw material purchases.</p>
  <div className="tabs">{[['all','All'],['customer','Customers (sale)'],['supplier','Suppliers & vendors (purchase)']].map(([k,t])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{t}</button>)}</div>
  <Card><input placeholder="Search by name, GSTIN, contact or city" value={q} onChange={x=>setQ(x.target.value)} style={{maxWidth:380,marginBottom:12}}/><div className="tw"><table><thead><tr><th>Name</th><th>Type</th><th>Contact</th><th>GSTIN</th><th>Credit</th><th>Used in</th><th/></tr></thead><tbody>
   {rows.map(p=><tr key={p.id}><td><b>{p.name}</b><small className="blk">{p.address}</small></td><td><span className={'tag '+(p.type==='customer'?'good':p.type==='supplier'?'warn':'')}>{PT_L[p.type]}</span></td><td>{p.contact}<small className="blk">{p.phone}</small></td><td>{p.gstin||'—'}</td><td>{p.credit_days} days</td><td><small>{p.sales||0} sale doc{p.sales===1?'':'s'} · {p.purchases||0} purchase{p.purchases===1?'':'s'}</small></td>
    <td className="r"><div className="acts"><AB k="edit" i="edit" onClick={()=>setM(p)}>Edit</AB><AB k="danger" i="trash" onClick={()=>del(p)}>Delete</AB></div></td></tr>)}
   {l&&!rows.length&&<tr><td colSpan="7" className="muted">No parties yet.</td></tr>}</tbody></table></div></Card>
  {m&&<PartyModal init={m} onClose={()=>setM(null)} onSave={()=>{setM(null);go()}}/>}</>}
