import{useState,useEffect,useCallback}from'react';
import{BrowserRouter,Routes,Route,NavLink,Navigate,useNavigate,useParams,Link}from'react-router-dom';
import{api,inr,today,dmy}from'./lib.js';import Doc from'./Doc.jsx';import{Card,Err,ROLE,useLoad}from'./ui.jsx';import{DocForm,Staff,Enquiry,Users,Materials}from'./pages.jsx';import{Dashboard,Details}from'./dash.jsx';import{Attendance,Wages}from'./att.jsx';import{Parties}from'./parties.jsx';

const MENU=[['/dashboard','Dashboard',['admin','accounts']],['/quotations','Quotations',['admin','accounts']],['/invoices','Invoices',['admin','accounts']],['/parties','Suppliers & customers',['admin','accounts']],['/enquiries','Enquiries',['admin','accounts']],
 ['/materials','Raw material',['admin','production','accounts']],['/attendance','Attendance',['admin','hr','supervisor','production']],['/wages','Wages & payments',['admin','accounts','hr','supervisor','production']],['/staff','Staff & workers',['admin','hr']],['/users','Logins & roles',['admin']]];
const home=r=>r==='production'?'/materials':r==='supervisor'||r==='hr'?'/attendance':'/dashboard';

export default function App(){const[u,setU]=useState(()=>JSON.parse(localStorage.getItem('u')||'null'));
 return<BrowserRouter><Routes><Route path="/enquiry" element={<Enquiry/>}/><Route path="/login" element={u?<Navigate to="/"/>:<Login on={setU}/>}/>
  <Route path="/*" element={u?<Shell u={u} out={()=>{localStorage.clear();setU(null)}}/>:<Navigate to="/login"/>}/></Routes></BrowserRouter>}

function Login({on}){const[f,setF]=useState({username:'',password:''}),[e,setE]=useState();
 const go=async ev=>{ev.preventDefault();if(!f.username.trim()||!f.password)return setE('Enter your username and password');try{const r=await api('/login',{method:'POST',body:f});localStorage.setItem('t',r.token);localStorage.setItem('u',JSON.stringify(r.user));on(r.user)}catch(x){setE(x.message)}};
 return<div className="login"><form onSubmit={go} className="loginbox"><img src="/logo.jpeg" alt="Vilsun Automation India"/><h2>Sign in to Vilsun ERP</h2>
  <label>Username<input value={f.username} onChange={x=>setF({...f,username:x.target.value})} autoFocus/></label>
  <label>Password<input type="password" value={f.password} onChange={x=>setF({...f,password:x.target.value})}/></label><Err e={e}/>
  <button className="btn">Sign in</button><Link to="/enquiry" className="muted">Customer? Send an enquiry</Link></form></div>}

function Shell({u,out}){const[open,setOpen]=useState(false);const items=MENU.filter(m=>m[2].includes(u.role));
 return<div className="shell"><aside className={'side no-print'+(open?' open':'')}><div className="brand"><img src="/logo.jpeg" alt=""/><div><b>VILSUN</b><small>ERP</small></div></div>
  <nav onClick={()=>setOpen(false)}>{items.map(([p,l])=><NavLink key={p} to={p}>{l}</NavLink>)}</nav>
  <div className="me"><b>{u.name}</b><small>{ROLE[u.role]}</small><button onClick={out}>Log out</button></div></aside>
  <main><button className="burger no-print" onClick={()=>setOpen(!open)}>☰ Menu</button>
  <Routes><Route path="/" element={<Navigate to={home(u.role)}/>}/><Route path="/dashboard" element={<Dashboard/>}/>
   <Route path="/quotations" element={<DocList type="quotation"/>}/><Route path="/invoices" element={<DocList type="invoice"/>}/>
   <Route path="/new/:type" element={<DocForm/>}/><Route path="/doc/:id" element={<DocView u={u}/>}/>
   <Route path="/enquiries" element={<Enquiries/>}/><Route path="/parties" element={<Parties/>}/><Route path="/attendance" element={<Attendance/>}/><Route path="/details/:kind" element={<Details/>}/><Route path="/wages" element={<Wages u={u}/>}/>
   <Route path="/materials" element={<Materials u={u}/>}/><Route path="/staff" element={<Staff/>}/><Route path="/users" element={<Users/>}/></Routes></main></div>}


const status=d=>d.paid>=d.total-.005?['Paid','good']:d.paid>0?['Part paid','warn']:['Unpaid','bad'];
function DocList({type}){const nav=useNavigate();const[l,go,e]=useLoad(()=>api('/documents?type='+type),[type]);const Q=type==='quotation',name=Q?'Quotations':'Invoices';
 const conv=async id=>{if(!confirm('Create an invoice from this quotation?'))return;const r=await api(`/documents/${id}/convert`,{method:'POST'});nav('/doc/'+r.id)};
 return<><div className="ph"><h1>{name}</h1><Link className="btn" to={'/new/'+type}>New {Q?'quotation':'invoice'}</Link></div><Err e={e}/>
  <Card><div className="tw"><table><thead><tr><th>Number</th><th>Customer</th><th>Date</th><th className="r">Total</th>{!Q&&<th className="r">Paid</th>}<th>Status</th><th/></tr></thead><tbody>
   {l?.map(d=>{const[s,c]=Q?[d.status==='converted'?'Invoiced':'Open',d.status==='converted'?'good':'warn']:status(d);return<tr key={d.id}><td><Link to={'/doc/'+d.id}><b>{d.number}</b></Link></td><td>{d.company||d.party_name}</td><td>{dmy(d.doc_date)}</td><td className="r">{inr(d.total)}</td>{!Q&&<td className="r">{inr(d.paid)}</td>}<td><span className={'tag '+c}>{s}</span></td>
    <td className="r"><Link to={'/doc/'+d.id}>Open</Link>{Q&&d.status!=='converted'&&<> · <a href="#" onClick={ev=>{ev.preventDefault();conv(d.id)}}>Make invoice</a></>}</td></tr>})}
   {l&&!l.length&&<tr><td colSpan="7" className="muted">No {name.toLowerCase()} yet. Create your first one.</td></tr>}</tbody></table></div></Card></>}


function DocView({u}){const{id}=useParams(),nav=useNavigate();const[d,go,e]=useLoad(()=>api('/documents/'+id),[id]);const[p,setP]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!d)return<p>Loading…</p>;const paid=d.payments.reduce((a,x)=>a+x.amount,0),bal=d.total-paid,inv=d.type==='invoice';
 const pay=async()=>{if(!(+p.amount>0))return setPe('Enter an amount more than 0');if(+p.amount>bal+.005)return setPe('Amount is more than the balance due');try{await api(`/documents/${id}/payments`,{method:'POST',body:p});setP({...p,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 return<><div className="ph no-print"><h1>{d.number}</h1><div className="row"><button className="btn" onClick={()=>window.print()}>Print / save as PDF</button>
   {u.role==='admin'&&<button className="btn ghost" onClick={async()=>{if(confirm('Delete this document permanently?')){await api('/documents/'+id,{method:'DELETE'});nav(inv?'/invoices':'/quotations')}}}>Delete</button>}</div></div>
  {inv&&<div className="no-print"><Card t={`Payments · balance ${inr(bal)}`}>{d.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div>{u.role==='admin'&&<button className="x" onClick={async()=>{await api('/payments/'+x.id,{method:'DELETE'});go()}}>Remove</button>}</div>)}
   {bal>.005&&<div className="fg pay"><label>Amount<input type="number" value={p.amount} placeholder={bal} onChange={x=>setP({...p,amount:x.target.value})}/></label><label>Mode<select value={p.mode} onChange={x=>setP({...p,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label>
    <label>Date<input type="date" value={p.paid_on} onChange={x=>setP({...p,paid_on:x.target.value})}/></label><label>Reference<input value={p.reference} onChange={x=>setP({...p,reference:x.target.value})}/></label><button className="btn" onClick={pay}>Record payment</button></div>}<Err e={pe}/></Card></div>}
  <div className="paper"><Doc d={d}/></div></>}




function Enquiries(){const[l,go,e]=useLoad(()=>api('/enquiries'),[]);
 return<><div className="ph"><h1>Customer enquiries</h1><button className="btn ghost" onClick={()=>navigator.clipboard.writeText(location.origin+'/enquiry').then(()=>alert('Enquiry form link copied'))}>Copy public form link</button></div><Err e={e}/>
  {l?.map(x=><Card key={x.id}><div className="ch"><h3>{x.name} {x.company&&<small>· {x.company}</small>}</h3><select value={x.status} onChange={async v=>{await api('/enquiries/'+x.id,{method:'PUT',body:{status:v.target.value}});go()}}><option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option></select></div>
   <p>{x.message}</p><small className="muted">{x.phone} {x.email&&'· '+x.email} · {dmy(x.created_at)}</small></Card>)}{l&&!l.length&&<p className="muted">No enquiries yet. Share the public form link with customers.</p>}</>}

