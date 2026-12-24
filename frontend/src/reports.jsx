import{useState,useMemo}from'react';import{Link}from'react-router-dom';
import{api,inr,today,dmy}from'./lib.js';import{Card,Err,useLoad}from'./ui.jsx';import{ACTION}from'./ui_extra.jsx';

/* CSV that is safe to open in Excel: cells starting with = + - @ are neutralised */
const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'};
export function csv(name,head,rows){const t=[head,...rows].map(r=>r.map(cell).join(',')).join('\r\n'),a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob(['\ufeff'+t],{type:'text/csv;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
export function jsonFile(name,data){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
const Exports=({csvClick,jsonClick,disabled=false})=><div className="acts"><button className="btn blue" onClick={csvClick} disabled={disabled}>Download CSV</button><button className="btn" onClick={jsonClick} disabled={disabled}>Export JSON</button></div>
const Kpi=({l,v,c})=><div className={'kpi '+(c||'')}><small>{l}</small><b>{v}</b></div>;

/* Party-wise amounts still to come in (customers) or still to be paid (suppliers) */
function Outstanding({kind}){const rec=kind==='receivable',[l,,e]=useLoad(()=>api('/reports/'+kind),[kind]),[open,setOpen]=useState({}),[qs,setQs]=useState('');
 const rows=useMemo(()=>(l||[]).filter(g=>g.party.toLowerCase().includes(qs.toLowerCase())),[l,qs]);
 const sum=k=>rows.reduce((a,g)=>a+g[k],0),link=i=>rec?'/doc/'+i.id:'/purchase/'+i.id;
 const dl=()=>csv(`${rec?'Receivable':'Payable'}_${today()}.csv`,['Party','GSTIN',rec?'Invoice':'Bill no','Date','Due date','Total','Paid','Balance','Days late'],rows.flatMap(g=>g.items.map(i=>[g.party,g.gstin,i.number,dmy(i.date),dmy(i.due_date),i.total,i.paid,i.balance,i.late])));const jdl=()=>jsonFile(`${rec?'Receivable':'Payable'}_${today()}.json`,{report:rec?'receivable':'payable',generatedAt:new Date().toISOString(),rows,totals:{parties:rows.length,total:sum('total'),paid:sum('paid'),balance:sum('balance'),overdue:sum('overdue')}});
 return<><div className="ph"><h1>{rec?'Receivable report':'Payable report'}</h1><Exports csvClick={dl} jsonClick={jdl} disabled={!rows.length}/></div><Err e={e}/>
  <p className="muted">{rec?'Money customers still have to pay us, party by party.':'Money we still have to pay suppliers, party by party. Only approved bills are counted.'}</p>
  <div className="kpis"><Kpi l="Parties" v={rows.length}/><Kpi l="Total billed" v={inr(sum('total'))}/><Kpi l={rec?'Received':'Paid'} v={inr(sum('paid'))} c="good"/><Kpi l={rec?'To receive':'To pay'} v={inr(sum('balance'))} c="warn"/><Kpi l="Overdue" v={inr(sum('overdue'))} c="bad"/></div>
  <Card right={<input className="search" placeholder="Search party" value={qs} onChange={x=>setQs(x.target.value)}/>}><div className="tw"><table><thead><tr><th>Party</th><th>GSTIN</th><th className="r">Billed</th><th className="r">{rec?'Received':'Paid'}</th><th className="r">Balance</th><th className="r">Overdue</th><th/></tr></thead><tbody>
   {rows.map(g=>[<tr key={g.party}><td><b>{g.party}</b><small className="muted"> {g.items.length} {rec?'invoice':'bill'}{g.items.length>1?'s':''}</small></td><td>{g.gstin||'—'}</td><td className="r">{inr(g.total)}</td><td className="r">{inr(g.paid)}</td><td className="r"><b>{inr(g.balance)}</b></td><td className="r">{g.overdue>0?<span className="tag bad">{inr(g.overdue)}</span>:'—'}</td>
     <td className="r"><button className="ab edit" onClick={()=>setOpen({...open,[g.party]:!open[g.party]})}>{open[g.party]?'Hide':'Show'} bills</button></td></tr>,
    open[g.party]&&<tr key={g.party+'-d'} className="sub"><td colSpan="7"><table><tbody>{g.items.map(i=><tr key={i.id}><td><Link to={link(i)}>{i.number}</Link></td><td>{dmy(i.date)}</td><td>Due {dmy(i.due_date)||'—'}{i.late>0&&<span className="tag bad"> {i.late} {i.late===1?"day":"days"} late</span>}</td><td className="r">{inr(i.total)}</td><td className="r">{inr(i.paid)}</td><td className="r"><b>{inr(i.balance)}</b></td></tr>)}</tbody></table></td></tr>])}
   {l&&!rows.length&&<tr><td colSpan="7" className="muted">Nothing is pending. All bills are settled.</td></tr>}</tbody></table></div></Card></>}
export const Receivable=()=><Outstanding kind="receivable"/>;
export const Payable=()=><Outstanding kind="payable"/>;

const FY=()=>{const t=today(),y=+t.slice(0,4);return(+t.slice(5,7)>=4?y:y-1)+'-04-01'};
export function PurchaseReport(){const[from,setFrom]=useState(FY()),[to,setTo]=useState(today()),[d,,e]=useLoad(()=>api(`/reports/purchase?from=${from}&to=${to}`),[from,to]);
 const dl=()=>csv(`Purchase_report_${from}_to_${to}.csv`,['Date','Bill no','Supplier','GSTIN','Items','Taxable','GST','Total','Paid'],d.rows.map(r=>[dmy(r.bill_date),r.bill_no,r.supplier,r.gstin,r.items,r.taxable,r.gst,r.total,r.paid]));const jdl=()=>jsonFile(`Purchase_report_${from}_to_${to}.json`,{report:'purchase',period:{from,to},generatedAt:new Date().toISOString(),...d});
 const T=({t,rows})=><Card t={t}><div className="tw"><table><thead><tr><th>Name</th><th className="r">Bills</th><th className="r">Taxable</th><th className="r">GST</th><th className="r">Total</th></tr></thead><tbody>{rows.map(r=><tr key={r.name}><td>{r.name||'—'}</td><td className="r">{r.bills}</td><td className="r">{inr(r.taxable)}</td><td className="r">{inr(r.gst)}</td><td className="r"><b>{inr(r.total)}</b></td></tr>)}{!rows.length&&<tr><td colSpan="5" className="muted">No purchases in this period.</td></tr>}</tbody></table></div></Card>;
 return<><div className="ph"><h1>Purchase report</h1><Exports csvClick={dl} jsonClick={jdl} disabled={!d?.rows.length}/></div><Err e={e}/>
  <div className="row filters"><label>From<input type="date" value={from} max={to} onChange={x=>setFrom(x.target.value)}/></label><label>To<input type="date" value={to} min={from} onChange={x=>setTo(x.target.value)}/></label></div>
  {d&&<><div className="kpis"><Kpi l="Bills" v={d.totals.bills}/><Kpi l="Taxable value" v={inr(d.totals.taxable)}/><Kpi l="GST paid" v={inr(d.totals.gst)}/><Kpi l="Total purchase" v={inr(d.totals.total)} c="warn"/></div>
   <div className="grid2"><T t="Supplier wise" rows={d.bySupplier}/><T t="Category wise" rows={d.byCategory}/></div>
   <Card t="All bills"><div className="tw"><table><thead><tr><th>Date</th><th>Bill no</th><th>Supplier</th><th>Items</th><th className="r">Taxable</th><th className="r">GST</th><th className="r">Total</th></tr></thead><tbody>{d.rows.map(r=><tr key={r.id}><td>{dmy(r.bill_date)}</td><td><Link to={'/purchase/'+r.id}>{r.bill_no||'—'}</Link></td><td>{r.supplier}</td><td className="clip">{r.items}</td><td className="r">{inr(r.taxable)}</td><td className="r">{inr(r.gst)}</td><td className="r"><b>{inr(r.total)}</b></td></tr>)}{!d.rows.length&&<tr><td colSpan="7" className="muted">No bills in this period.</td></tr>}</tbody></table></div></Card></>}</>}

export function Departments(){const[l,,e]=useLoad(()=>api('/reports/departments'),[]),[sel,setSel]=useState();
 const dl=()=>csv(`Departments_${today()}.csv`,['Department','Emp no','Name','Position','Type'],l.flatMap(g=>g.people.map(p=>[g.department,p.emp_no,p.name,p.position,p.type])));const jdl=()=>jsonFile(`Departments_${today()}.json`,{report:'departments',generatedAt:new Date().toISOString(),departments:l});
 return<><div className="ph"><h1>Departments</h1><Exports csvClick={dl} jsonClick={jdl} disabled={!l?.length}/></div><Err e={e}/>
  <p className="muted">Set a department for each person in Staff &amp; workers. Pay is an estimate: monthly salary, or daily rate × 26 days.</p>
  <div className="deps">{l?.map(g=><section key={g.department} className={'card dep'+(sel===g.department?' on':'')}><div className="ch"><h3>{g.department}</h3><span className="tag good">{g.staff} people</span></div>
   <div className="kpis small"><Kpi l="Present today" v={`${g.present}/${g.staff}`}/><Kpi l="Monthly pay (est.)" v={inr(g.monthly_pay)}/><Kpi l="Paid this month" v={inr(g.paid_month)} c="good"/></div>
   <button className="ab edit" onClick={()=>setSel(sel===g.department?null:g.department)}>{sel===g.department?'Hide':'Show'} people</button>
   {sel===g.department&&<ul className="plist">{g.people.map((p,i)=><li key={i}><b>{p.name}</b><small>{p.emp_no?'#'+p.emp_no+' · ':''}{p.position||p.type}</small></li>)}</ul>}</section>)}
  {l&&!l.length&&<p className="muted">No staff yet.</p>}</div></>}

const ENT={documents:'Quotation / invoice',purchases:'Purchase',parties:'Party',staff:'Employee',users:'Login',payments:'Payment',wages:'Wages',stock:'Stock',enquiries:'Enquiry'};
export function ActivityLog(){const[f,setF]=useState({user_id:'',entity:'',from:'',to:''}),[users]=useLoad(()=>api('/users'),[]),
 qs=Object.entries(f).filter(x=>x[1]).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&'),[l,,e]=useLoad(()=>api('/audit?limit=300&'+qs),[qs]);
 const dl=()=>csv(`Activity_log_${today()}.csv`,['When','Who','Action','What','Details'],l.map(a=>[new Date(a.created_at).toLocaleString('en-IN'),a.user_name,a.action,a.entity,a.message]));const jdl=()=>jsonFile(`Activity_log_${today()}.json`,{report:'activity-log',filters:f,generatedAt:new Date().toISOString(),rows:l});
 return<><div className="ph"><h1>Activity log</h1><Exports csvClick={dl} jsonClick={jdl} disabled={!l?.length}/></div><Err e={e}/>
  <p className="muted">Who added, changed or deleted what, and when. Nobody can edit this list.</p>
  <div className="row filters"><label>Person<select value={f.user_id} onChange={x=>setF({...f,user_id:x.target.value})}><option value="">Everyone</option>{users?.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
   <label>Type<select value={f.entity} onChange={x=>setF({...f,entity:x.target.value})}><option value="">All</option>{Object.entries(ENT).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <label>From<input type="date" value={f.from} onChange={x=>setF({...f,from:x.target.value})}/></label><label>To<input type="date" value={f.to} onChange={x=>setF({...f,to:x.target.value})}/></label></div>
  <Card><div className="tw"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th><th/></tr></thead><tbody>{l?.map(a=>{const[t,c]=ACTION[a.action]||[a.action,'warn'];return<tr key={a.id}><td className="nw">{new Date(a.created_at).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</td><td><b>{a.user_name}</b><small className="muted"> {a.role}</small></td><td><span className={'tag '+c}>{t}</span></td><td>{a.message}</td><td className="r">{a.link&&a.action!=='deleted'&&<Link className="ab edit" to={a.link}>Open</Link>}</td></tr>})}
   {l&&!l.length&&<tr><td colSpan="5" className="muted">No activity found.</td></tr>}</tbody></table></div></Card></>}
