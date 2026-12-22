import{notify}from'./ui_extra.jsx';
const B=import.meta.env.VITE_API||'/api';
export const api=async(p,o={})=>{const t=localStorage.getItem('t');
 const r=await fetch(B+p,{...o,headers:{'Content-Type':'application/json',...(t&&{Authorization:'Bearer '+t})},body:o.body&&JSON.stringify(o.body)});
 const d=await r.json().catch(()=>({}));if(!r.ok){if(r.status===401&&t){localStorage.clear();location.href='/login'}throw new Error(d.error||'Something went wrong')}
 if(d&&d.msg)notify(d.msg,false,d.link,o.quiet);
 return d};
export const inr=n=>'₹'+Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
export const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)}; // local date, not UTC
export const addDays=(d,n)=>new Date(new Date(d).getTime()+n*864e5).toISOString().slice(0,10);
export const dmy=d=>d?String(d).slice(0,10).split('-').reverse().join('-'):'';
const O=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'],T=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
export function words(n){n=Math.round(n);if(!n)return'Zero';if(n<20)return O[n];if(n<100)return T[n/10|0]+(n%10?' '+O[n%10]:'');
 for(const[v,l]of[[1e7,'Crore'],[1e5,'Lakh'],[1e3,'Thousand'],[100,'Hundred']])if(n>=v)return words(Math.floor(n/v))+' '+l+(n%v?' '+words(n%v):'')}
export const calc=(items,discount,shipping,rate,intra)=>{const r=x=>Math.round(x*100)/100,sub=items.reduce((a,i)=>a+(i.qty===''||i.qty===null?1:+i.qty||0)*(+i.price||0),0),tax=sub-sub*(+discount||0)/100+(+shipping||0),g=tax*rate/100,half=intra?r(g/2):0,igst=intra?0:r(g);
 return{subtotal:r(sub),discount:r(sub*(+discount||0)/100),cgst:half,sgst:half,igst,total:r(r(tax)+half*2+igst)}};
export const COMPANY={name:'VILSUN AUTOMATION INDIA LLP',gstin:'27ABBFV0316Q1ZW',iec:'ABBFV0316Q',pan:'ABBFV0316Q',email:'info@vilsunautomationindia.com',web:'www.vilsunautomation.com',phone:'9049815837',
 office:'Office No. 404, Gera’s Imperium Gateway, B-531, Nashik-Pune Highway, Kasarwadi, Pimpri-Chinchwad, Pune, Maharashtra-411039',
 factory:'Dattaguru Industries, Jadhavwadi, Chikhali Road, Chikhali, Pune, Maharashtra, 411062.',
 invoiceAddress:['Shop No.8, Aniket Heights Chikhali Road','Shahunagar','KSB Chowk, Chinchwad, Pune','Maharashtra -411019'],
 bank:[['Account Holder','VILSUN AUTOMATION INDIA LLP'],['Bank Name','RBL Bank'],['A/c No.','409561065813'],['IFSC Code','RATN0000052'],['Branch','Chinchwad']]};
export const TERMS={quotation:'Prices valid for 30 days.\nDelivery as per mutually agreed schedule.\nGST extra as shown above.',invoice:'Payment due as per invoice terms.\nGoods/services supplied as agreed.\nLate payment terms or additional notes.'};

export const amountWords=n=>{const r=Math.floor(Math.round(n*100)/100),p=Math.round(n*100)%100;return`INR ${words(r)}${p?' and '+words(p)+' Paise':''} Only`.toUpperCase()};
