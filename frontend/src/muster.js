// Attendance muster in the same layout as the company's monthly sheet.
import{addDays}from'./lib.js';
const WD=['SUN','MON','TUE','WED','THU','FRI','SAT'],MONTHS=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];

export function buildMuster(data,month){
 const y=+month.slice(0,4),m=+month.slice(5),count=new Date(y,m,0).getDate();
 const days=[...Array(count)].map((_,i)=>{const date=addDays(month+'-01',i);return{date,n:i+1,wd:WD[new Date(date+'T00:00:00Z').getUTCDay()]}});
 const rec={};data.records.forEach(r=>rec[r.staff_id+'|'+r.date]=r);
 const byNo=type=>data.staff.filter(s=>s.type===type).sort((a,b)=>String(a.emp_no).localeCompare(String(b.emp_no),undefined,{numeric:true})).map(row);
 const row=(s,i)=>{let total=0;const notes=[];
  const cells=days.map(d=>{const r=rec[s.id+'|'+d.date];let v='';
   if(r?.status==='P'){v=1;total+=1}else if(r?.status==='H'){v='HD';total+=.5;notes.push(`Half day ${d.n}`)}else if(r?.status==='A')v='ABS';else if(d.wd==='SUN')v='W/OFF';
   if(r&&+r.ot_hours)notes.push(`OT ${+r.ot_hours}h on ${d.n}`);if(r?.night)notes.push(`Night ${d.n}`);return v});
  return{sr:i+1,name:s.name,emp:s.emp_no||'',cells,total,remarks:notes.join(', ')}};
 return{title:`ATTENDANCE MUSTER FOR THE MONTH OF ${MONTHS[m-1]}.${y}  VILSUN ENGINEERING`,days,month,
  office:byNo('office'),factory:byNo('factory')}}

export async function musterXlsx(mu){
 const{default:ExcelJS}=await import('exceljs');const wb=new ExcelJS.Workbook(),n=mu.days.length,TOT=4+n,REM=5+n;
 const ws=wb.addWorksheet('Muster',{pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.2,right:.2,top:.3,bottom:.3,header:0,footer:0}},views:[{state:'frozen',xSplit:3,ySplit:3}]});
 ws.columns=[{width:5},{width:28},{width:9},...mu.days.map(()=>({width:6})),{width:8},{width:44}];
 const thin={style:'thin',color:{argb:'FF000000'}},all={top:thin,left:thin,bottom:thin,right:thin};
 const fill=a=>({type:'pattern',pattern:'solid',fgColor:{argb:'FF'+a}});
 const style=(c,o={})=>{c.border=all;c.alignment={vertical:'middle',horizontal:o.left?'left':'center',wrapText:true};c.font={name:'Calibri',size:o.size||9,bold:!!o.bold,color:{argb:'FF'+(o.color||'000000')}};if(o.fill)c.fill=fill(o.fill)};
 ws.mergeCells(1,1,1,REM);ws.getCell(1,1).value=mu.title;style(ws.getCell(1,1),{bold:true,size:13,color:'1F2A9E'});ws.getRow(1).height=22;
 const h1=['SR.','NAME','EMP',...mu.days.map(d=>d.n),'TOTAL','REMARKS - OVER TIME/ HALF DAY'],h2=['No','SURNAME','NO.',...mu.days.map(d=>d.wd),'',''];
 [h1,h2].forEach((h,r)=>h.forEach((v,i)=>{const c=ws.getCell(2+r,i+1);c.value=v;style(c,{bold:true,fill:i+1===TOT?'70AD47':i+1===REM?'CC99FF':'FFFF99'})}));
 ws.mergeCells(2,TOT,3,TOT);ws.mergeCells(2,REM,3,REM);
 let at=4;const first=ws.getColumn(4).letter,last=ws.getColumn(3+n).letter;
 const put=(rows,color)=>{rows.forEach(p=>{[p.sr,p.name,p.emp,...p.cells].forEach((v,i)=>{const c=ws.getCell(at,i+1);c.value=v===''?null:v;style(c,{left:i===1,bold:i===1,fill:i<3?color:undefined})});
   const t=ws.getCell(at,TOT);t.value={formula:`COUNTIF(${first}${at}:${last}${at},1)+COUNTIF(${first}${at}:${last}${at},"HD")*0.5`,result:p.total};style(t,{bold:true,fill:'FF9900'});
   const rm=ws.getCell(at,REM);rm.value=p.remarks||null;style(rm,{left:true});ws.getRow(at).height=p.remarks.length>55?26:17;at++})};
 put(mu.office,'FF99CC');
 for(let i=1;i<=REM;i++){const c=ws.getCell(at,i);c.value=i===2?'FACTORY EMPLOYEE':null;style(c,{bold:true,fill:'00B050',left:i===2})}at++;
 put(mu.factory,'FFE699');
 return new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
