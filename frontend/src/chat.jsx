import{useState,useEffect,useRef,useCallback}from'react';
import{api}from'./lib.js';import{ROLE,Err}from'./ui.jsx';import{Avatar,ask,notify,toUpload,FileView,Ticks}from'./ui_extra.jsx';

/* The app is hosted on serverless functions, so the chat refreshes itself every few seconds while it is open. */
function usePoll(fn,ms,deps){useEffect(()=>{fn();const t=setInterval(()=>{if(!document.hidden)fn()},ms);return()=>clearInterval(t)},deps)}
const time=s=>new Date(s).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}),day=s=>new Date(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const EMOJI=['👍','🙏','✅','👌','😀','😂','❤️','🎉','⚠️','⏰','📦','🔧'];

export function Chat({u}){const[list,setList]=useState({groups:[],people:[]}),[cur,setCur]=useState(null),[q,setQ]=useState(''),[e,setE]=useState();
 const load=useCallback(()=>api('/chat').then(r=>{setList(r);setE()}).catch(x=>setE(x.message)),[]);usePoll(load,8000,[]);
 useEffect(()=>{if(!cur&&list.groups[0]&&window.innerWidth>860)setCur({id:list.groups[0].id,name:list.groups[0].name,group:true})},[list]);
 const openPerson=async p=>{const id=p.room?.id||(await api('/chat-direct',{method:'POST',body:{user_id:p.id}})).id;setCur({id,name:p.name,sub:ROLE[p.role]})};
 const preview=r=>!r?.created_at?'':r.deleted?'Message deleted':r.body||'📎 '+r.file_name,match=n=>!q||n.toLowerCase().includes(q.toLowerCase());
 const people=[...list.people].sort((a,b)=>String(b.room?.created_at||'').localeCompare(String(a.room?.created_at||'')));
 const row=(k,name,sub,unread,on,click)=><button key={k} className={'croom'+(on?' on':'')} onClick={click}><Avatar name={name}/><span><b>{name}</b><small>{sub}</small></span>{unread>0&&<em className="badge">{unread}</em>}</button>;
 return<><div className="ph"><h1>Chat</h1></div><Err e={e}/><div className={'chat'+(cur?' has':'')}>
  <aside><input placeholder="Search people" value={q} onChange={x=>setQ(x.target.value)}/><h4>Group</h4>{list.groups.filter(g=>match(g.name)).map(g=>row(g.id,g.name,preview(g)||'Everyone in the company',+g.unread,cur?.id===g.id,()=>setCur({id:g.id,name:g.name,group:true})))}
   <h4>People</h4>{people.filter(p=>match(p.name)).map(p=>row('p'+p.id,p.name,preview(p.room)||ROLE[p.role],+(p.room?.unread||0),cur&&cur.id===p.room?.id,()=>openPerson(p)))}
   {!people.length&&<p className="muted tiny">Create logins under “Logins & roles” to chat one to one.</p>}</aside>
  {cur?<Room key={cur.id} room={cur} u={u} back={()=>setCur(null)} changed={load}/>:<section className="empty"><p className="muted">Choose the group or a person to start chatting.</p></section>}</div></>}

function Room({room,u,back,changed}){const[data,setData]=useState({messages:[],read:0,seen_at:0}),[text,setText]=useState(''),[file,setFile]=useState(null),[reply,setReply]=useState(null),[edit,setEdit]=useState(null),[find,setFind]=useState(''),[emo,setEmo]=useState(false),[busy,setBusy]=useState(false),[drag,setDrag]=useState(false);
 const box=useRef(),lastId=useRef(0),pickRef=useRef();
 const load=useCallback(()=>api(`/chat-messages?room=${room.id}`).then(d=>{setData(d);window.dispatchEvent(new Event('vilsun:badges'))}).catch(x=>notify(x.message,true)),[room.id]);usePoll(load,4000,[room.id]);
 useEffect(()=>{const last=data.messages.at(-1)?.id||0;if(last!==lastId.current){lastId.current=last;box.current.scrollTop=box.current.scrollHeight;changed()}},[data]);
 const attach=async f=>{if(!f)return;try{setFile(await toUpload(f))}catch(x){notify(x.message,true)}};
 const send=async ev=>{ev?.preventDefault();if(busy||(!text.trim()&&!file))return;setBusy(true);
  try{if(edit)await api('/chat-message/'+edit,{method:'PUT',body:{body:text}});else await api(`/chat-messages?room=${room.id}`,{method:'POST',body:{body:text,file,reply_to:reply?.id}});setText('');setFile(null);setReply(null);setEdit(null);await load()}catch(x){notify(x.message,true)}setBusy(false)};
 const del=async m=>{if(!await ask({title:'Delete this message for everyone?',ok:'Delete',danger:true}))return;await api('/chat-message/'+m.id,{method:'DELETE'});load()};
 const shown=data.messages.filter(m=>!find||(m.body+' '+(m.file_name||'')).toLowerCase().includes(find.toLowerCase()));let prev='';
 return<section className={'room'+(drag?' drag':'')} onDragOver={x=>{x.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={x=>{x.preventDefault();setDrag(false);attach(x.dataTransfer.files[0])}}>
  <header><button className="x backbtn" onClick={back}>←</button><Avatar name={room.name}/><div><b>{room.name}</b><small>{room.group?'Company group':room.sub}</small></div><input placeholder="Search in this chat" value={find} onChange={x=>setFind(x.target.value)}/></header>
  <div className="msgs" ref={box}>{shown.map(m=>{const mine=m.sender_id===u.id,d=day(m.created_at),sep=d!==prev;prev=d;return<div key={m.id} className="mwrap">{sep&&<div className="daysep">{d}</div>}<div className={'msg'+(mine?' mine':'')}>
    {room.group&&!mine&&<b className="who">{m.sender}</b>}{m.reply_to&&<div className="quote"><b>{m.reply_sender}</b>{m.reply_body||'Attachment'}</div>}
    {m.deleted?<i className="muted">This message was deleted</i>:<>{m.file_id&&<FileView id={m.file_id} name={m.file_name} mime={m.mime}/>}{m.body&&<p>{m.body}</p>}</>}
    <span className="meta-line">{m.edited&&!m.deleted?'edited · ':''}{time(m.created_at)}{mine&&<Ticks state={data.read>=m.id?'read':new Date(data.seen_at)>=new Date(m.created_at)?'delivered':'sent'}/>}</span>
    {!m.deleted&&<span className="mact"><button onClick={()=>{setReply(m);setEdit(null)}}>Reply</button>{m.body&&<button onClick={()=>navigator.clipboard?.writeText(m.body)}>Copy</button>}{mine&&m.body&&<button onClick={()=>{setEdit(m.id);setText(m.body);setReply(null)}}>Edit</button>}{(mine||u.role==='admin')&&<button onClick={()=>del(m)}>Delete</button>}</span>}</div></div>})}
   {!shown.length&&<p className="muted c">{find?'No message matches.':'No messages yet. Say hello.'}</p>}</div>
  {(reply||edit||file)&&<div className="compose-info">{reply&&<span>Replying to <b>{reply.sender}</b>: {reply.body||reply.file_name}</span>}{edit&&<span>Editing your message</span>}{file&&<span>📎 {file.name}</span>}<button className="x" onClick={()=>{setReply(null);setEdit(null);setFile(null);if(edit)setText('')}}>✕</button></div>}
  {emo&&<div className="emoji">{EMOJI.map(x=><button key={x} onClick={()=>{setText(t=>t+x);setEmo(false)}}>{x}</button>)}</div>}
  <form className="compose" onSubmit={send}><button type="button" title="Attach a file (max 3 MB)" onClick={()=>pickRef.current.click()} disabled={!!edit}>📎</button><input ref={pickRef} type="file" hidden onChange={x=>{attach(x.target.files[0]);x.target.value=''}}/><button type="button" title="Emoji" onClick={()=>setEmo(!emo)}>🙂</button>
   <textarea rows="1" placeholder="Type a message" value={text} onChange={x=>setText(x.target.value)} onKeyDown={x=>{if(x.key==='Enter'&&!x.shiftKey){x.preventDefault();send()}}}/><button className="btn" disabled={busy}>{edit?'Save':'Send'}</button></form></section>}
