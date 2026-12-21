import{useState,useEffect,useCallback}from'react';
import{api,inr,today,dmy,addDays}from'./lib.js';import{Card,Err,Field,short,useLoad}from'./ui.jsx';import{Avatar,ask,notify,saveBlob}from'./ui_extra.jsx';import{buildMuster,musterXlsx}from'./muster.js';
const long=d=>new Date(d+'T00:00:00').toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const earn=(s,p,h,n,ot)=>{const d=p+h/2+n/2;return s.pay_type==='daily'?d*s.rate+ot*s.rate/8:Math.min(s.rate,s.rate/26*d)+ot*s.rate/208};
const Pill=({s,n})=><>{s?<span className={'pill '+s}>{s}</span>:<span className="pill none">—</span>}{n?<span className="pill N">N</span>:null}</>;

export function Attendance(){const[tab,setTab]=useState('mark');return<><div className="ph"><h1>Attendance</h1></div>
 <div className="tabs">{[['mark','Mark attendance'],['history','History'],['export','Monthly muster']].map(([k,l])=><button key={k} className={tab===k?'on':''} onClick={()=>setTab(k)}>{l}</button>)}</div>
 {tab==='mark'&&<Mark/>}{tab==='history'&&<History go={d=>{window.__attDate=d;setTab('mark')}}/>}{tab==='export'&&<Export/>}</>}

function Mark(){const[date,setDate]=useState(window.__attDate||today()),[rows,setRows]=useState([]),[e,setE]=useState();window.__attDate=undefined;
 const load=useCallback(()=>api('/attendance?date='+date).then(r=>{setRows(r);setE()}).catch(x=>setE(x.message)),[date]);useEffect(()=>{load()},[load]);
 const save=async(r,patch)=>{const n={status:r.status||null,night:r.night?1:0,ot_hours:r.ot_hours||0,...patch};setRows(rs=>rs.map(x=>x.id===r.id?{...x,...n}:x));
  try{await api('/attendance/mark',{method:'POST',body:{date,staff_id:r.id,status:n.status||'',night:!!n.night,ot_hours:+n.ot_hours||0}})}catch(x){setE(x.message);load()}};
 const allP=async()=>{try{await api('/attendance/all-present',{method:'POST',body:{date}});load()}catch(x){setE(x.message)}};
 const c=s=>rows.filter(r=>r.status===s).length,unmarked=rows.filter(r=>!r.status).length,ot=rows.reduce((a,r)=>a+(+r.ot_hours||0),0),past=date<today();
 return<><Card><div className="datebar"><button className="btn ghost sm" onClick={()=>setDate(addDays(date,-1))}>← Previous day</button><input type="date" value={date} max={today()} onChange={x=>x.target.value&&setDate(x.target.value)}/>
   <button className="btn ghost sm" disabled={date>=today()} onClick={()=>setDate(addDays(date,1))}>Next day →</button>{past&&<button className="btn sm" onClick={()=>setDate(today())}>Go to today</button>}</div>
  <h3 className="dlabel">{long(date)}</h3>{past&&<p className="note">You are marking a <b>past date</b>. Changes are saved straight away and will update wages.</p>}</Card>
  <Err e={e}/><Card t={`Present ${c('P')} · Half ${c('H')} · Absent ${c('A')} · Not marked ${unmarked} · Overtime ${ot} hrs`} right={<button className="btn ghost sm" onClick={allP} disabled={!unmarked}>Mark all not-yet-marked as Present</button>}>
   <p className="muted tiny">Tap <b>P</b> present, <b>H</b> half day, <b>A</b> absent. Tap <b>N</b> if the person also worked a night shift (paid as half a day on top). Tap again to clear. Type overtime hours and press Enter or tap outside.</p>
   {rows.map(r=><div className="stamp-row" key={r.id}><Avatar name={r.name} src={r.photo} size={40}/><div className="sn"><b>{r.name}</b><small>{r.emp_no} · {r.position&&r.position+' · '}{r.type==='office'?'Office':'Factory'} · {inr(r.rate)}/{r.pay_type==='daily'?'day':'month'}</small></div>
    <div className="stamps">{['P','H','A'].map(s=><button key={s} className={'stamp '+s+(r.status===s?' on':'')} aria-pressed={r.status===s} onClick={()=>save(r,{status:r.status===s?null:s})}>{s}</button>)}<span className="sdiv"/>
     <button className={'stamp N'+(r.night?' on':'')} title="Night shift (adds half a day's wage)" aria-pressed={!!r.night} onClick={()=>save(r,{night:r.night?0:1})}>N</button></div>
    <label className="otbox">Overtime hrs<input type="number" min="0" max="24" step="0.5" value={r.ot_hours} onChange={x=>setRows(rs=>rs.map(y=>y.id===r.id?{...y,ot_hours:x.target.value}:y))} onBlur={()=>save(r,{ot_hours:Math.min(24,Math.max(0,+r.ot_hours||0))})} onKeyDown={x=>x.key==='Enter'&&x.target.blur()}/></label></div>)}
   {!rows.length&&<p className="muted">No active staff yet. Ask the admin to add people under Staff &amp; workers.</p>}</Card></>}

function History({go}){const[d,,e]=useLoad(()=>api(`/attendance/range?from=${addDays(today(),-13)}&to=${today()}`),[]);if(e)return<Err e={e}/>;if(!d)return<p>Loading…</p>;
 const nm=Object.fromEntries(d.staff.map(s=>[s.id,s.name])),dates=[...new Set(d.records.map(r=>r.date))].sort().reverse();
 return<>{dates.map(dt=><Card key={dt} t={long(dt)} right={<button className="btn ghost sm" onClick={()=>go(dt)}>Edit this day</button>}><div className="tw"><table><tbody>{d.records.filter(r=>r.date===dt&&nm[r.staff_id]).map(r=><tr key={r.staff_id}><td>{nm[r.staff_id]}</td><td><Pill s={r.status} n={r.night}/></td><td className="r muted">{+r.ot_hours?r.ot_hours+' hrs overtime':''}</td></tr>)}</tbody></table></div></Card>)}
  {!dates.length&&<Card><p className="muted">Nothing marked in the last 14 days yet.</p></Card>}</>}

function Export(){const[month,setMonth]=useState(today().slice(0,7)),[busy,setBusy]=useState(false);
 const from=month+'-01',to=month+'-'+String(new Date(+month.slice(0,4),+month.slice(5),0).getDate()).padStart(2,'0');
 const[d,,e]=useLoad(()=>api(`/attendance/range?from=${from}&to=${to}`),[month]),mu=d&&buildMuster(d,month);
 const dl=async()=>{setBusy(true);try{saveBlob(await musterXlsx(mu),`Attendance_Muster_${month}.xlsx`);notify(`Attendance muster for ${month} downloaded.`)}catch(x){notify(x.message,true)}setBusy(false)};
 const rows=list=>list.map(p=><tr key={p.sr+p.name}><td>{p.sr}</td><td className="nm">{p.name}</td><td>{p.emp}</td>{p.cells.map((c,i)=><td key={i}>{c}</td>)}<td className="tot">{p.total}</td><td className="rem">{p.remarks}</td></tr>);
 return<Card t="Monthly attendance muster" right={<div className="row"><input type="month" value={month} max={today().slice(0,7)} onChange={x=>x.target.value&&setMonth(x.target.value)}/><button className="btn" disabled={!mu||busy} onClick={dl}>{busy?'Preparing…':'Download Excel'}</button></div>}>
  <Err e={e}/><p className="muted tiny">1 = present, HD = half day, ABS = absent, W/OFF = Sunday.</p>
  {mu&&<div className="tw"><table className="muster"><thead><tr><th colSpan={mu.days.length+5} className="title">{mu.title}</th></tr><tr><th>SR.</th><th>NAME</th><th>EMP</th>{mu.days.map(x=><th key={x.n}>{x.n}</th>)}<th rowSpan="2" className="tot">TOTAL</th><th rowSpan="2" className="rem">REMARKS - OVER TIME / HALF DAY</th></tr>
   <tr><th>No</th><th>SURNAME</th><th>NO.</th>{mu.days.map(x=><th key={x.n}>{x.wd}</th>)}</tr></thead><tbody className="office">{rows(mu.office)}</tbody><tbody><tr className="sec"><td/><td className="nm">FACTORY EMPLOYEE</td><td colSpan={mu.days.length+3}/></tr></tbody><tbody className="factory">{rows(mu.factory)}</tbody></table></div>}</Card>}

const mondayOf=d=>{const x=new Date(d+'T00:00:00'),k=(x.getDay()+6)%7;return addDays(d,-k)};
export function Wages({u}){const[mode,setMode]=useState('monthly'),[month,setMonth]=useState(today().slice(0,7)),[anchor,setAnchor]=useState(today());
 let from,to,label;if(mode==='weekly'){from=mondayOf(anchor);to=addDays(from,6);label=`Week ${dmy(from)} → ${dmy(to)}`}else{from=month+'-01';const l=new Date(+month.slice(0,4),+month.slice(5),0).getDate();to=month+'-'+String(l).padStart(2,'0');label=new Date(from).toLocaleDateString('en-IN',{month:'long',year:'numeric'})}
 const[w,go,e]=useLoad(()=>api(`/wages?from=${from}&to=${to}`),[from,to]),[h,goh]=useLoad(()=>api('/wage-payments'),[]);
 const[sel,setSel]=useState(),[f,setF]=useState({amount:'',kind:'salary',paid_on:today(),note:''}),[er,setEr]=useState();
 const pay=async()=>{if(!(+f.amount>0))return setEr('Enter an amount more than 0');if(f.paid_on>today())return setEr('Payment date cannot be in the future');try{await api('/wage-payments',{method:'POST',body:{...f,staff_id:sel.id}});setSel();setEr();go();goh()}catch(x){setEr(x.message)}};
 const sum=k=>(w||[]).reduce((a,r)=>a+r[k],0);
 return<><div className="ph"><h1>Wages &amp; payments</h1></div><Err e={e}/>
  <Card><div className="fg"><label>Period<select value={mode} onChange={x=>setMode(x.target.value)}><option value="monthly">Monthly</option><option value="weekly">Weekly (Mon–Sun)</option></select></label>
   {mode==='weekly'?<label>Any date in the week<input type="date" value={anchor} onChange={x=>x.target.value&&setAnchor(x.target.value)}/></label>:<label>Month<input type="month" value={month} onChange={x=>x.target.value&&setMonth(x.target.value)}/></label>}</div></Card>
  <div className="kpis three"><div className="kpi" title={inr(sum('earned'))}><span>Payable for {label}</span><b>{short(sum('earned'))}</b></div><div className="kpi good" title={inr(sum('paid_total'))}><span>Total paid (all time)</span><b>{short(sum('paid_total'))}</b></div><div className="kpi bad" title={inr(sum('balance'))}><span>Balance due (all time)</span><b>{short(sum('balance'))}</b></div></div>
  {sel&&<Card t={'Pay '+sel.name+' · balance due '+inr(sel.balance)}><div className="fg"><Field l="Amount (₹)"><input type="number" min="0" value={f.amount} onChange={x=>setF({...f,amount:x.target.value})}/></Field><label>Type<select value={f.kind} onChange={x=>setF({...f,kind:x.target.value})}><option value="salary">Wage / salary</option><option value="advance">Advance</option></select></label>
   <Field l="Date"><input type="date" value={f.paid_on} max={today()} onChange={x=>setF({...f,paid_on:x.target.value})}/></Field><Field l="Note"><input value={f.note} onChange={x=>setF({...f,note:x.target.value})}/></Field></div><Err e={er}/><div className="row"><button className="btn" onClick={pay}>Save payment</button><button className="btn ghost" onClick={()=>setSel()}>Cancel</button></div></Card>}
  <Card t={label}><div className="tw"><table><thead><tr><th>Name</th><th className="r">Present</th><th className="r">Half</th><th className="r">Absent</th><th className="r">Night</th><th className="r">OT hrs</th><th className="r">Paid days</th><th className="r">Payable</th><th className="r">Balance due</th><th/></tr></thead><tbody>
   {w?.map(r=><tr key={r.id}><td><div className="who-cell"><Avatar name={r.name} src={r.photo} size={32}/><div><b>{r.name}</b><small className="blk">{r.emp_no} · {r.position&&r.position+' · '}{r.type==='office'?'Office':'Factory'} · {inr(r.rate)}/{r.pay_type==='daily'?'day':'mo'}</small></div></div></td><td className="r">{r.p}</td><td className="r">{r.h}</td><td className="r">{r.a}</td><td className="r">{r.n}</td><td className="r">{r.ot}</td><td className="r">{r.days}</td><td className="r"><b>{inr(r.earned)}</b></td><td className="r"><b>{inr(r.balance)}</b></td>
    <td className="r"><button className="btn sm" onClick={()=>{setSel(r);setF({amount:r.earned||'',kind:'salary',paid_on:today(),note:label});window.scrollTo(0,0)}}>Record payment</button></td></tr>)}
   {w&&!w.length&&<tr><td colSpan="10" className="muted">No active staff yet.</td></tr>}</tbody></table></div>
   <div className="totstrip small"><span>Total payable for this period</span><b>{inr(sum('earned'))}</b></div><p className="muted tiny">Night shift adds half a day. Overtime is paid per hour (daily wage ÷ 8). “Balance due” is everything earned since the first attendance minus everything paid.</p></Card>
  <Card t="Recent payments">{h?.map(x=><div className="li" key={x.id}><div><b>{x.name}</b><small>{x.kind==='advance'?'Advance':'Wage'} · {dmy(x.paid_on)} {x.note}</small></div><div className="row"><b>{inr(x.amount)}</b>{u.role==='admin'&&<button className="x" onClick={async()=>{if(await ask({title:'Delete this payment entry?',ok:'Delete',danger:true})){await api('/wage-payments/'+x.id,{method:'DELETE'});go();goh()}}}>Delete</button>}</div></div>)}{h&&!h.length&&<p className="muted">No payments recorded yet.</p>}</Card></>}
