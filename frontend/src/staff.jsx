import{useState}from'react';
import{api,inr,dmy}from'./lib.js';import{Card,Err,Field,AB,useLoad}from'./ui.jsx';import{Avatar,ask,notify,shrinkImage,done}from'./ui_extra.jsx';
import{isPhone,digits}from'./validate.js';import{Suggest}from'./suggest.jsx';import{POSITIONS,DEPARTMENTS}from'./defaults.js';
const blank={name:'',emp_no:'',department:'',phone:'',type:'factory',position:'',pay_type:'daily',rate:'',photo:'',joining_date:'',active:1};

function StaffForm({init,all,onDone,onCancel}){const[f,setF]=useState({...blank,...init,position:init?.position||'',phone:init?.phone||'',joining_date:init?.joining_date||'',photo:init?.photo||''}),[tried,setTried]=useState(false),[e,setE]=useState();
 const er={};if(f.name.trim().length<2)er.name='Enter the name';if(f.phone&&!isPhone(f.phone))er.phone='Mobile number must be 10 digits';if(!f.position.trim())er.position='Enter the position';if(!(+f.rate>0))er.rate='Enter an amount more than 0';
 const set=(k,v)=>setF(p=>({...p,[k]:v}));
 const photo=async file=>{if(!file)return;try{set('photo',await shrinkImage(file,320,.82))}catch(x){notify(x.message,true)}};
 const save=async()=>{setTried(true);if(Object.keys(er).length)return;try{const r=await api(f.id?'/staff/'+f.id:'/staff',{method:f.id?'PUT':'POST',body:f,quiet:true});setF(blank);setTried(false);setE();onDone();await done(f.id?'Employee updated successfully':'Employee added successfully',r.msg)}catch(x){setE(x.message)}};
 return<><div className="photo-row"><Avatar name={f.name||'?'} src={f.photo} size={84}/><div><label className="upload">Profile photo<input type="file" accept="image/*" onChange={x=>photo(x.target.files[0])}/></label>{f.photo&&<button className="x" onClick={()=>set('photo','')}>Remove photo</button>}</div></div>
  <div className="fg"><label>Employee no.<input value={f.emp_no||''} placeholder="Automatic (VIL-001…)" onChange={x=>set('emp_no',x.target.value.toUpperCase())}/></label>
   <Field l="Name *" err={tried&&er.name}><input value={f.name} onChange={x=>set('name',x.target.value)}/></Field><Field l="Mobile number" err={tried&&er.phone}><input inputMode="numeric" maxLength={10} value={f.phone} onChange={x=>set('phone',digits(x.target.value))}/></Field>
   <label>Works at<select value={f.type} onChange={x=>setF({...f,type:x.target.value,position:'',pay_type:x.target.value==='office'?'monthly':'daily'})}><option value="factory">Factory (labour)</option><option value="office">Office (employee)</option></select></label>
   <Field l="Position *" err={tried&&er.position}><Suggest title="POSITIONS" value={f.position} onChange={v=>set('position',v)} list={q=>[...new Set([...POSITIONS[f.type],...all.map(s=>s.position).filter(Boolean)])].filter(x=>!q||x.toLowerCase().includes(q)).map(x=>({t:x}))} onPick={x=>set('position',x.t)}/></Field>
   <label>Department<select value={f.department||''} onChange={x=>set('department',x.target.value)}><option value="">Not assigned</option>{DEPARTMENTS.map(d=><option key={d}>{d}</option>)}</select></label>
   <label>Joining date<input type="date" value={f.joining_date} onChange={x=>set('joining_date',x.target.value)}/></label>
   <label>Paid<select value={f.pay_type} onChange={x=>set('pay_type',x.target.value)}><option value="daily">Per day</option><option value="monthly">Per month</option></select></label>
   <Field l={(f.pay_type==='daily'?'Daily wage (₹)':'Monthly salary (₹)')+' *'} err={tried&&er.rate}><input type="number" min="0" value={f.rate} onChange={x=>set('rate',x.target.value)}/></Field></div><Err e={e}/>
  <div className="row"><button className="btn" onClick={save}>{f.id?'Save changes':'Add employee'}</button>{onCancel&&<button className="btn ghost" onClick={onCancel}>Cancel</button>}</div></>}

export function Staff(){const[l,go,e]=useLoad(()=>api('/staff'),[]),[edit,setEdit]=useState(null),[q,setQ]=useState('');
 const rows=(l||[]).filter(s=>!q||(s.name+s.emp_no+s.position+(s.department||'')).toLowerCase().includes(q.toLowerCase()));
 const del=async s=>{if(await ask({title:`Remove ${s.name} permanently?`,text:'Their attendance and wage history is also deleted. If they have only left the job, use Deactivate.',ok:'Remove',danger:true})){await api('/staff/'+s.id,{method:'DELETE'});go()}};
 const toggle=async s=>{await api('/staff/'+s.id,{method:'PUT',body:{...s,active:s.active?0:1}});go()};
 return<><div className="ph"><h1>Staff & workers</h1></div><Err e={e}/><Card t="Add employee"><StaffForm all={l||[]} onDone={go}/></Card>
  <Card><input placeholder="Search name, employee no. or position" value={q} onChange={x=>setQ(x.target.value)} style={{maxWidth:380,marginBottom:12}}/><div className="tw"><table><thead><tr><th>Employee</th><th>Emp no.</th><th>Position</th><th>Department</th><th>Place</th><th>Pay</th><th>Mobile</th><th>Joined</th><th>Status</th><th/></tr></thead><tbody>{rows.map(s=><tr key={s.id}><td><div className="who-cell"><Avatar name={s.name} src={s.photo}/><b>{s.name}</b></div></td><td>{s.emp_no}</td><td>{s.position||'—'}</td><td>{s.department||'—'}</td><td>{s.type==='office'?'Office':'Factory'}</td><td>{inr(s.rate)} / {s.pay_type==='daily'?'day':'month'}</td><td>{s.phone}</td><td>{dmy(s.joining_date)}</td>
   <td><span className={'tag '+(s.active?'good':'bad')}>{s.active?'Active':'Inactive'}</span></td><td className="r"><div className="acts"><AB k="edit" i="edit" onClick={()=>setEdit(s)}>Edit</AB>{s.active?<AB k="warn" i="ban" onClick={()=>toggle(s)}>Deactivate</AB>:<AB k="good" i="ok" onClick={()=>toggle(s)}>Activate</AB>}<AB k="danger" i="trash" onClick={()=>del(s)}>Remove</AB></div></td></tr>)}</tbody></table></div></Card>
  {edit&&<div className="modalbg"><div className="modal"><h3>Edit {edit.name}</h3><StaffForm init={edit} all={l} onDone={()=>{setEdit(null);go()}} onCancel={()=>setEdit(null)}/></div></div>}</>}
