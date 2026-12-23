import{useState}from'react';
import{Link,useParams}from'react-router-dom';
import{api,inr,dmy}from'./lib.js';
import{Card,Err,short,useLoad,BrandedLoader}from'./ui.jsx';
import{Donut,BarChart,lastMonths,mon}from'./charts.jsx';

const money=v=>inr(Number(v)||0);
const Icon=({name,size=22})=>{const p={
sales:<><path d="M3 17 9 11l4 4 8-9"/><path d="M15 6h6v6"/></>,
cart:<><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M2 3h2l2.4 12.2a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6L22 7H5"/></>,
rupee:<><path d="M6 4h13M6 8h13M6 4c9 0 9 10 0 10h1l9 7"/></>,
clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
invoice:<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></>,
users:<><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
payment:<><circle cx="12" cy="12" r="9"/><path d="M8 9h8M8 12h6M8 15h8M12 6v12"/></>,
chart:<><path d="M3 3v18h18"/><path d="M7 14v-3M12 14V7M17 14V4"/></>,
arrow:<><path d="M5 12h14M13 6l6 6-6 6"/></>
};return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[name]||p.invoice}</svg>};
function Spark({values=[],color='#df1932'}){const a=values.map(Number),max=Math.max(1,...a),min=Math.min(0,...a),pts=a.map((v,i)=>`${i*100/Math.max(1,a.length-1)},${27-(v-min)/(max-min||1)*23}`).join(' ');return <svg className="v-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
function SalesChart({data}){const W=680,H=250,L=48,R=18,T=16,B=34,vals=data.map(x=>Number(x.v)||0),max=Math.max(1,...vals),pts=vals.map((v,i)=>[L+(data.length<2?0:i*(W-L-R)/(data.length-1)),T+(H-T-B)*(1-v/max)]),path=pts.map((p,i)=>(i?'L':'M')+p[0]+','+p[1]).join(' '),area=pts.length?path+` L${pts.at(-1)[0]},${H-B} L${pts[0][0]},${H-B} Z`:'';return <svg viewBox={`0 0 ${W} ${H}`} className="v-sales-chart" role="img" aria-label="Monthly billed sales"><defs><linearGradient id="vSalesFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#e31b35" stopOpacity=".2"/><stop offset="100%" stopColor="#e31b35" stopOpacity="0"/></linearGradient></defs>{[0,1,2,3].map(i=>{const y=T+(H-T-B)*i/3;return <g key={i}><line x1={L} x2={W-R} y1={y} y2={y} stroke="#edf0f5"/><text x={L-9} y={y+4} textAnchor="end" className="v-axis">{short(max*(3-i)/3)}</text></g>})}<path d={area} fill="url(#vSalesFill)"/><path d={path} fill="none" stroke="#df1932" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{pts.map((p,i)=><g key={i}><circle cx={p[0]} cy={p[1]} r="4.5" fill="#df1932" stroke="#fff" strokeWidth="2"/><text x={p[0]} y={H-9} textAnchor="middle" className="v-axis">{data[i].l}</text></g>)}</svg>}
const Kpi=({title,value,sub,icon,tint,trend,to,series})=><Link to={to} className="v-kpi"><span className={'v-kpi-icon '+tint}><Icon name={icon} size={26}/></span><span className="v-kpi-copy"><small>{title}</small><b>{value}</b><em>{trend||sub}</em></span><Spark values={series||[]} color={tint==='blue'?'#2879e8':tint==='green'?'#16a36a':tint==='orange'?'#e58a19':'#df1932'}/></Link>;

export function Dashboard({u}){
 const[d,,e]=useLoad(()=>api('/dashboard'),[]),[range,setRange]=useState(6);
 if(e)return <Err e={e}/>;if(!d)return <BrandedLoader message="Loading your business dashboard..."/>;
 const months=lastMonths(range).map(m=>({l:mon(m),v:Number(d.monthly_billed?.find(x=>x.m===m)?.v||0)}));
 const recent=d.recent||[],pending=d.pending||[],ps=d.payment_status||{paid:0,pending:0,overdue:0},total=Number(ps.paid||0)+Number(ps.pending||0)+Number(ps.overdue||0);
 const greeting=new Date().getHours()<12?'Morning':new Date().getHours()<17?'Afternoon':'Evening';
 const series=months.map(x=>x.v), initials=(u?.name||'V').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
 return <div className="v-dashboard">
  <section className="v-greeting"><div className="v-greeting-mark"><img src="/vilsun-logo.svg" alt="Vilsun"/></div><div className="v-greeting-copy"><h1>Good {greeting}, {u?.name?.split(' ')[0]||'there'}! <span>👋</span></h1><p>Here’s what’s happening with your business today.</p><small>Live overview from your Vilsun ERP records</small></div><div className="v-greeting-art" aria-hidden="true"/></section>
  <section className="v-kpis">
   <Kpi title="Total Sales" value={money(d.billed)} sub="Recorded invoices" icon="sales" tint="red" trend="All recorded invoices" to="/details/billed" series={series}/>
   <Kpi title="Total Purchase" value={money(d.purchase_month?.amount)} sub="This month" icon="cart" tint="blue" trend={`${d.purchase_month?.bills||0} purchase bills this month`} to="/details/purchases" series={series.map(x=>x*.68)}/>
   <Kpi title="Payments Received" value={money(d.received)} sub="Collected payments" icon="rupee" tint="green" trend={money(d.month_received)+' received this month'} to="/details/received" series={series.map(x=>x*.48)}/>
   <Kpi title="Outstanding" value={money(d.outstanding)} sub="Balance to collect" icon="clock" tint="orange" trend="Pending customer balances" to="/details/outstanding" series={series.map(x=>x*.22)}/>
  </section>
  <section className="v-dashboard-grid">
   <article className="v-panel v-sales-panel"><header className="v-panel-head"><h2><Icon name="chart" size={20}/> Sales Overview</h2><div className="v-range">{[6,12].map(n=><button key={n} className={range===n?'active':''} onClick={()=>setRange(n)}>{n}M</button>)}</div></header><SalesChart data={months}/></article>
   <article className="v-panel v-quick-panel"><header className="v-panel-head"><h2><span className="v-red-bolt">ϟ</span> Quick Actions</h2></header><div className="v-quick-grid"><Link to="/new/invoice" className="q-red"><Icon name="invoice" size={29}/><span>Create Invoice</span></Link><Link to="/parties" className="q-blue"><Icon name="users" size={29}/><span>Add Customer</span></Link><Link to="/purchase" className="q-green"><Icon name="cart" size={29}/><span>Purchase Entry</span></Link><Link to="/invoices" className="q-orange"><Icon name="payment" size={29}/><span>View Payments</span></Link></div></article>
   <article className="v-panel v-activity-panel"><header className="v-panel-head"><h2><i className="v-red-dot"/> Recent Activities</h2><Link to="/invoices" className="v-view-all">View All <Icon name="arrow" size={14}/></Link></header><div className="v-activity-list">{recent.slice(0,5).map((p,i)=><div className="v-activity" key={p.id||i}><span className="v-activity-icon"><Icon name="payment" size={17}/></span><div><b>Payment received</b><p>{p.company||p.party_name||'Customer'} · {money(p.amount)}</p><small>{p.number||'Payment'} · {dmy(p.paid_on)}</small></div></div>)}{!recent.length&&<p className="v-empty">No recent payments recorded.</p>}</div></article>
   <article className="v-panel v-pending-panel"><header className="v-panel-head"><h2><Icon name="invoice" size={19}/> Pending Invoices</h2><Link to="/invoices" className="v-view-all">View All <Icon name="arrow" size={14}/></Link></header><div className="v-pending-list">{pending.slice(0,5).map(p=><Link to={'/doc/'+p.id} className="v-pending-row" key={p.id}><span><b>{p.company||p.party_name||'Customer'}</b><small>{p.number} · Due {dmy(p.due_date)}</small></span><strong>{money(p.balance)}</strong></Link>)}{!pending.length&&<p className="v-empty">No pending invoices. Your collections are up to date.</p>}</div></article>
   <article className="v-panel v-performance-panel"><header className="v-panel-head"><h2><Icon name="chart" size={19}/> Business Performance</h2><span className="v-legend"><i/> Sales billed</span></header><div className="v-bars">{months.slice(-6).map((m,i)=><div className="v-bar-col" key={i}><div className="v-bar-track"><i style={{height:(Math.max(...months.map(x=>x.v),1)?m.v/Math.max(...months.map(x=>x.v),1)*100:0)+'%'}}/></div><small>{m.l}</small></div>)}</div></article>
   <article className="v-panel v-finance-panel"><header className="v-panel-head"><h2><Icon name="payment" size={19}/> Financial Summary</h2></header><div className="v-finance-row"><span className="v-finance-icon blue"><Icon name="payment" size={17}/></span><span>Payments received</span><b>{money(d.received)}</b></div><div className="v-finance-row"><span className="v-finance-icon orange"><Icon name="clock" size={17}/></span><span>Receivables</span><b>{money(d.outstanding)}</b></div><div className="v-finance-row"><span className="v-finance-icon red"><Icon name="invoice" size={17}/></span><span>Payables</span><b>{money(d.payables)}</b></div><div className="v-finance-status"><span>Paid {money(ps.paid)}</span><span>Pending {money(ps.pending)}</span><span>Overdue {money(ps.overdue)}</span></div>{total===0&&<small className="v-data-note">No payment status totals available yet.</small>}</article>
  </section>
  <footer className="v-dashboard-foot"><span>Team present today</span><b>{(d.present_today||[]).reduce((a,x)=>a+Number(x.v||0),0)} / {(d.staff_count||[]).reduce((a,x)=>a+Number(x.v||0),0)}</b><span>New enquiries <b>{d.new_enquiries||0}</b></span><span>Open quotations <b>{d.open_quotes||0}</b></span><span>Pending approvals <b>{d.pending_approvals||0}</b></span></footer>
  <div className="v-profile-hint" aria-hidden="true">{initials}</div>
 </div>
}

export function Details(){const{kind}=useParams(),[d,,e]=useLoad(()=>api('/details/'+kind),[kind]);if(e)return<><Link to="/dashboard" className="back">← Back to dashboard</Link><Err e={e}/></>;if(!d)return<p>Loading…</p>;
 const cell=(r,[,k,t])=>t==='money'?inr(r[k]):t==='date'?dmy(r[k]):t==='doc'?<Link to={'/doc/'+(r.doc_id||r.id)}>{r[k]}</Link>:r[k];
 return <><Link to="/dashboard" className="back">← Back to dashboard</Link><div className="ph"><h1>{d.title}</h1></div><div className="totstrip"><span>{d.total.label}</span><b>{d.total.money?inr(d.total.value):d.total.value}</b><small>{d.rows.length} row{d.rows.length===1?'':'s'}</small></div><Card><div className="tw"><table><thead><tr>{d.cols.map(c=><th key={c[1]} className={c[2]==='money'||c[2]==='kg'?'r':''}>{c[0]}</th>)}</tr></thead><tbody>{d.rows.map((r,i)=><tr key={i}>{d.cols.map(c=><td key={c[1]} className={c[2]==='money'||c[2]==='kg'?'r':''}>{cell(r,c)}</td>)}</tr>)}{!d.rows.length&&<tr><td colSpan={d.cols.length} className="muted">Nothing to show yet.</td></tr>}</tbody></table></div></Card></>}
