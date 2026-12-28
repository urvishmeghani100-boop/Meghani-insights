"use strict";
(()=>{
 const select=document.getElementById("dailyNseSymbol"),panel=document.getElementById("dailyNseData");
 const branch="https://raw.githubusercontent.com/urvishmeghani100-boop/Meghani-insights/daily-market-data/daily/market.json";
 const desk="https://meghani-equity-desk.urvish-megha-6847.chatgpt.site/";
 const view=(tag,text,classes)=>{const n=document.createElement(tag);n.textContent=text;if(classes)n.className=classes;return n};
 const external=(name,url)=>{if(!/^https:\/\//.test(url||""))return view("span",name);const a=view("a",name,"text-teal-800 font-semibold underline");a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a};
 const num=n=>n==null?"—":Number(n).toLocaleString("en-IN",{maximumFractionDigits:2});
 const stamp=t=>t?new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(t)+" IST":"unavailable";
 let edition={};
 function draw(){const symbol=select.value,d=edition[symbol];if(!d)return;const q=d.quote||{},r=d.ratios||{},news=d.news||{};
  panel.replaceChildren();const values=view("div","","grid grid-cols-2 md:grid-cols-4 gap-3 border-y border-slate-200 py-3");
  const list=[["NSE quote",q.price!=null?"₹"+num(q.price):"—"],["Price / earnings",r.pe!=null?num(r.pe)+"×":"—"],["Price / book",r.pb!=null?num(r.pb)+"×":"—"],["Return on equity",r.roe!=null?num(r.roe)+"%":"—"]];
  for(const [label,value] of list){const box=view("div","");box.append(view("span",label,"block text-xs text-slate-600"), view("strong",value,"block mt-1 text-lg text-slate-900"));values.append(box)}
  panel.append(values);const when=view("p","","mt-2 text-xs text-slate-600");when.append(external("Quote",q.url)," as of "+stamp(q.asOf)+" · ",external("Ratios",r.url)," retrieved "+stamp(r.retrieved)+".");panel.append(when);
  if(q.asOf&&Date.now()-q.asOf>4*86400000)panel.append(view("p","The available quote is more than four days old.","mt-2 text-sm text-amber-800"));
  const recent=(news.items||[]).filter(n=>Date.now()-n.date<7*86400000&&n.date<=Date.now()+300000);
  const info=document.createElement("details"), summary=view("summary","Company news and filings ("+recent.length+")","cursor-pointer text-sm font-semibold text-teal-800");
  info.className="mt-3";info.append(summary);
  if(recent.length){const ul=view("ul","","list-disc pl-5 text-sm space-y-1 mt-2");recent.forEach(n=>{const li=view("li","");li.append(external(n.title,n.link)," · "+n.source+" · "+stamp(n.date));ul.append(li)});info.append(ul)}else{info.append(view("p","No source items from the past seven days are available.","text-sm text-slate-600"))}
  info.append(view("p","Feed retrieved "+stamp(news.retrieved)+".","mt-1 text-xs text-slate-600"));panel.append(info);
  const line=view("p","","mt-3 text-sm");line.append(external("Open private research memo",desk+"?symbol="+encodeURIComponent(symbol)));panel.append(line)
 }
 select.addEventListener("change",draw);
 async function read(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);try{const r=await fetch(url,{cache:"no-store",signal:controller.signal});if(!r.ok)throw Error();const data=await r.json();if(!data.HDFCBANK)throw Error();return data}finally{clearTimeout(timer)}}
 (async()=>{const [local,live]=await Promise.allSettled([read("./daily/market.json"),read(branch)]);
 for(const symbol of Array.from(select.options,o=>o.value)){const a=local.value?.[symbol]||{},b=live.value?.[symbol]||{};const pick=(key,field)=>((b[key]?.[field]||0)>=(a[key]?.[field]||0)?b[key]||a[key]:a[key])||{};edition[symbol]={quote:pick("quote","asOf"),ratios:pick("ratios","retrieved"),news:pick("news","retrieved")}}
 if(!local.value&&!live.value){panel.textContent="The watchlist feed could not be loaded. ";panel.append(external("Open the private research desk",desk));return}draw()})()
})();
