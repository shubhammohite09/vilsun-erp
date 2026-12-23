import{useState}from'react';import{Link,useParams}from'react-router-dom';
import{api,inr,dmy}from'./lib.js';import{Card,Err,short,useLoad,BrandedLoader}from'./ui.jsx';import{Donut,BarChart,lastMonths,mon}from'./charts.jsx';
const GO={billed:['/invoices','Open invoices'],received:['/invoices','View payments'],outstanding:['/invoices','Collect payments'],purchases:['/purchase','View purchases']};
const K=({l,v,s,c,to,icon,trend})=><Link to={to} className={'kpi premium-kpi '+(c||'')}><span className="kpi-icon">{icon}</span><span className="kpi-label">{l}</span><b>{v}</b><small>{s}</small>{trend&&<em>{trend}</em>}</Link>;
const money=(v)=>inr(v||0);
function LineSales({data,right}){const W=620,H=235,L=48,T=18,B=32,vals=data.map(x=>x.v[0]||0),max=Math.max(1,...vals),step=max/4,pts=vals.map((v,i)=>[L+(data.length<2?0:i*(W-L-18)/(data.length-1)),T+(H-T-B)*(1-v/max)]),path=pts.map((p,i)=>(i?'L':'M')+p[0]+','+p[1]).join(' '),area=path+' L'+pts.at(-1)[0]+','+(H-B)+' L'+pts[0][0]+','+(H-B)+' Z';return <section className="card chart line-sales"><div className="ch"><h3>▥ &nbsp;Sales overview</h3>{right}</div><svg viewBox={'0 0 '+W+' '+H} className="bsvg" role="img" aria-label="Monthly billed sales trend">{[0,1,2,3,4].map(i=>{const y=T+(H-T-B)*i/4;return <g key={i}><line x1={L} x2={W-12} y1={y} y2={y} stroke="#edf0f5"/><text x={L-9} y={y+4} textAnchor="end" className="ax">{short(max*(4-i)/4)}</text></g>})}<defs><linearGradient id="salesArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#e31b35" stopOpacity=".2"/><stop offset="100%" stopColor="#e31b35" stopOpacity="0"/></linearGradient></defs><path d={area} fill="url(#salesArea)"/><path d={path} fill="none" stroke="#df1932" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{pts.map((p,i)=><g key={i}><circle cx={p[0]} cy={p[1]} r="4.5" fill="#df1932" stroke="#fff" strokeWidth="2"/><text x={p[0]} y={H-8} textAnchor="middle" className="ax">{data[i].l}</text></g>)}</svg></section>}
export function Dashboard({u}){const[d,,e]=useLoad(()=>api('/dashboard'),[]),[n,setN]=useState(6);if(e)return<Err e={e}/>;if(!d)return<BrandedLoader message="Loading dashboard data..."/>;
 const mb=Object.fromEntries(d.monthly_billed.map(x=>[x.m,x.v])),ps=d.payment_status,pres=t=>d.present_today.find(x=>x.type===t)?.v||0,tot=t=>d.staff_count.find(x=>x.type===t)?.v||0,sum=ps.paid+ps.pending+ps.overdue;
 const isAdmin=u?.role==='admin',months=lastMonths(n).map(m=>({l:mon(m),v:[mb[m]||0]}));
 const today=new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 return<div className="dashboard-v2">
  <section className="dash-hero"><div className="dash-brandmark">V</div><div><h1>Good {new Date().getHours()<12?'Morning':new Date().getHours()<17?'Afternoon':'Evening'}, {u?.name?.split(' ')[0]||'there'}! <span>👋</span></h1><p>Here’s what’s happening with your business today.</p><small>{isAdmin?'Your business overview':'Your accounts overview'} · Live figures from your ERP records</small></div><div className="hero-orbit" aria-hidden="true"><span>V</span></div></section>
  <div className="kpis premium-kpis">
   <K l="Total billed" v={money(d.billed)} s="All recorded invoices" to="/details/billed" icon="↗"/>
   <K l="Payments received" v={money(d.received)} s={money(d.month_received)+' this month'} c="good" to="/details/received" icon="₹" trend="Collections"/>
   <K l="Purchases this month" v={money(d.purchase_month.amount)} s={d.purchase_month.bills+' purchase bills'} to="/details/purchases" icon="▣"/>
   <K l="Outstanding" v={money(d.outstanding)} s="Balance yet to collect" c="bad" to="/details/outstanding" icon="◷"/>
  </div>
  <div className="dash-main-grid">
   <div className="dash-sales"><LineSales data={months} right={<select className="mini" value={n} onChange={x=>setN(+x.target.value)}><option value={6}>6 months</option><option value={12}>12 months</option></select>}/></div>
   <Card t="Quick actions"><div className="quick-actions">
    <Link to="/new/invoice"><i className="qa-red">＋</i><span>Create invoice</span></Link>
    <Link to="/parties"><i className="qa-blue">♙</i><span>Add customer</span></Link>
    <Link to="/purchase"><i className="qa-green">▣</i><span>Purchase entry</span></Link>
    <Link to="/invoices"><i className="qa-orange">₹</i><span>Record payment</span></Link>
   </div></Card>
   <Card t="Recent payments" right={<Link to="/invoices" className="seeall">View all →</Link>}><div className="activity-list">{d.recent.slice(0,5).map((p,i)=><div className="activity-item" key={i}><span className="activity-dot">₹</span><div><b>{p.company||p.party_name}</b><small>{p.number} · {p.mode} · {dmy(p.paid_on)}</small></div><strong>{money(p.amount)}</strong></div>)}{!d.recent.length&&<p className="muted">No payments recorded yet.</p>}</div></Card>
   <div className="dash-pending"><Card t="Pending payments" right={<Link to="/invoices" className="seeall">View all →</Link>}><div className="tw"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Due date</th><th className="r">Balance</th></tr></thead><tbody>{d.pending.slice(0,5).map(p=><tr key={p.id}><td><Link to={'/doc/'+p.id}>{p.number}</Link></td><td>{p.company||p.party_name}</td><td>{dmy(p.due_date)} {p.due_date<new Date().toISOString().slice(0,10)&&<span className="tag bad">Overdue</span>}</td><td className="r"><b>{money(p.balance)}</b></td></tr>)}{!d.pending.length&&<tr><td colSpan="4" className="muted">All invoices are fully paid.</td></tr>}</tbody></table></div></Card></div>
   <div className="dash-performance"><BarChart title="Business performance" names={['Billed']} colors={['#2879e8']} data={months.slice(-6)}/></div>
   <div className="dash-finance"><Donut title="Payment status" big={sum?Math.round(ps.paid/sum*100)+'%':'—'} segs={[{l:'Paid',v:ps.paid,c:'#21a56b'},{l:'Pending',v:ps.pending,c:'#f59e0b'},{l:'Overdue',v:ps.overdue,c:'#e0444e'}]}/></div>
  </div>
  <div className="dash-footstats"><span>Team present today</span><b>{pres('office')+pres('factory')} / {tot('office')+tot('factory')}</b><small>Office {pres('office')}/{tot('office')} · Factory {pres('factory')}/{tot('factory')}</small><span className="foot-divider"></span><span>New enquiries</span><b>{d.new_enquiries}</b><small>Open quotations: {d.open_quotes}</small><span className="foot-divider"></span><span>Supplier payables</span><b>{money(d.payables)}</b><small>{d.pending_approvals} approvals pending</small></div>
 </div>}
export function Details(){const{kind}=useParams(),[d,,e]=useLoad(()=>api('/details/'+kind),[kind]);if(e)return<><Link to="/dashboard" className="back">← Back to dashboard</Link><Err e={e}/></>;if(!d)return<p>Loading…</p>;
 const cell=(r,[,k,t])=>t==='money'?inr(r[k]):t==='date'?dmy(r[k]):t==='doc'?<Link to={'/doc/'+(r.doc_id||r.id)}>{r[k]}</Link>:r[k];
 return<><Link to="/dashboard" className="back">← Back to dashboard</Link><div className="ph"><h1>{d.title}</h1></div>
  <div className="totstrip"><span>{d.total.label}</span><b>{d.total.money?inr(d.total.value):d.total.value}</b><small>{d.rows.length} row{d.rows.length===1?'':'s'}</small></div>
  <Card><div className="tw"><table><thead><tr>{d.cols.map(c=><th key={c[1]} className={c[2]==='money'||c[2]==='kg'?'r':''}>{c[0]}</th>)}</tr></thead><tbody>{d.rows.map((r,i)=><tr key={i}>{d.cols.map(c=><td key={c[1]} className={c[2]==='money'||c[2]==='kg'?'r':''}>{cell(r,c)}</td>)}</tr>)}
   {!d.rows.length&&<tr><td colSpan={d.cols.length} className="muted">Nothing to show yet.</td></tr>}</tbody></table></div></Card></>}
