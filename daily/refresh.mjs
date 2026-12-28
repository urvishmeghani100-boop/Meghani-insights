import fs from "node:fs/promises";
const STOCKS={HDFCBANK:["HDFC Bank","Banking"],RELIANCE:["Reliance Industries","Diversified"],TCS:["Tata Consultancy Services","IT services"],MARUTI:["Maruti Suzuki","Automobiles"],HAVELLS:["Havells India","Electrical equipment"],LT:["Larsen & Toubro","Engineering"]};
const DAY=86400000, cache=new Map();
const valid=s=>typeof s==="string"&&/^[A-Z0-9][A-Z0-9&-]{0,19}$/.test(s);
const safeNum=n=>Number.isFinite(n)?n:null;
const istDay=t=>new Date(Number(t)+19800000).toISOString().slice(0,10);
function decode(s=""){return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(_,x)=>{const names={amp:"&",quot:'"',apos:"'",lt:"<",gt:">",nbsp:" "};if(x[0]!=="#")return names[x.toLowerCase()]||"";const n=x[1].toLowerCase()==="x"?parseInt(x.slice(2),16):Number(x.slice(1));return n>0&&n<=1114111?String.fromCodePoint(n):""});}
const strip=s=>decode((s||"").replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim();
function parseQuote(j,sym){
  const a=j.chart?.result?.[0],m=a?.meta;
  if(!m||m.symbol?.toUpperCase()!==sym+".NS"||m.currency!=="INR"||!(m.regularMarketPrice>0)||!m.regularMarketTime)throw Error("No quote");
  const pts=(a.timestamp||[]).map((t,i)=>[istDay(t*1000),safeNum(a.indicators?.quote?.[0]?.close?.[i])]).filter(p=>p[1]>0);
  const asOf=m.regularMarketTime*1000, date=istDay(asOf);
  const prior=pts.filter(p=>p[0]<date).at(-1)?.[1]??null;
  return {name:m.longName||m.shortName||sym,price:m.regularMarketPrice,asOf,prior,points:pts,source:"Yahoo Finance",url:"https://finance.yahoo.com/quote/"+encodeURIComponent(sym)+".NS/"};
}
function parseRatios(html,url,at){
  const values={};for(const match of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)){
    const title=match[1].match(/<span class="name">([\s\S]*?)<\/span>/i),num=match[1].match(/<span class="number">\s*([+-]?[\d,.]+)\s*<\/span>/i);
    if(title&&num)values[strip(title[1])]=safeNum(Number(num[1].replace(/,/g,"")));
  }
  const pe=values["Stock P/E"]??null,roe=values.ROE??null,book=values["Book Value"]??null,price=values["Current Price"]??null;
  if([pe,roe,book].every(v=>v===null))throw Error("No ratios");
  const company=strip(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]).split(/ share price| financial results/i)[0];
  return {pe,roe,book,pb:book>0&&price>0?price/book:null,price,company:company.slice(0,110),retrieved:at,source:"Screener",url,scope:url.endsWith("/consolidated/")?"Consolidated":"Standalone"};
}
function parseNews(xml,now){
  if(!/<(?:rss|feed)\b/i.test(xml))throw Error("No feed");
  const found=[],seen=new Set();
  for(const [,item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
    const tag=t=>decode((item.match(new RegExp("<"+t+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+t+">","i"))||[])[1]||"").trim();
    const source=strip(tag("source")),raw=strip(tag("title")),date=Date.parse(tag("pubDate")),link=tag("link");
    const title=(source&&raw.endsWith(" - "+source)?raw.slice(0,-source.length-3):raw).slice(0,320);
    if(!Number.isFinite(date)||date>now+300000||now-date>7*DAY||!title||!/^https:\/\/news\.google\.com\//.test(link)||seen.has(title.toLowerCase()))continue;
    if(/stock price, news, quote|share price.{0,22}live NSE|share price today.{0,8}live updates/i.test(title))continue;
    seen.add(title.toLowerCase());found.push({title,source:source||"Google News",date,link});
  }
  return {items:found.sort((a,b)=>b.date-a.date).slice(0,5),retrieved:now};
}
async function upstream(url,timeout=7500,init={}){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
 try{const res=await fetch(url,{...init,signal:ctrl.signal,headers:{"User-Agent":"MeghaniInsights/1.0",...init.headers}});if(!res.ok){const e=Error("Upstream request failed");e.status=res.status;throw e}return await res.text()}finally{clearTimeout(timer)}
}
const chartUrl=s=>"https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(s)+".NS?range=3mo&interval=1d";
const ratioUrl=s=>"https://www.screener.in/company/"+encodeURIComponent(s)+"/consolidated/";
const newsUrl=name=>"https://news.google.com/rss/search?"+new URLSearchParams({q:'"'+name+'" when:7d',hl:"en-IN",gl:"IN",ceid:"IN:en"});
const exchangeSource="https://www.nseindia.com/companies-listing/corporate-filings-announcements";
function exchangeDate(s){
 const m=/^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(s||"");
 if(!m)return NaN;const month=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].indexOf(m[2]);if(month<0)return NaN;
 return Date.UTC(+m[3],month,+m[1],+m[4],+m[5],+m[6])-19800000;
}
async function headlines(symbol,name,now){
 try{const data=parseNews(await upstream(newsUrl(name),6500),now);return {...data,provider:"Google News"}}catch{}
 const url="https://www.nseindia.com/api/corporate-announcements?index=equities&symbol="+encodeURIComponent(symbol);
 const list=JSON.parse(await upstream(url,6500));if(!Array.isArray(list))throw Error("No filings feed");
 const items=list.filter(a=>a.symbol===symbol).map(a=>({title:(String(a.desc||"Exchange filing")+" · "+String(a.sm_name||name)).slice(0,280),date:exchangeDate(a.an_dt),source:"NSE corporate filing",link:a.attchmntFile||exchangeSource})).filter(a=>a.date<=now+300000&&a.date>=now-7*DAY&&/^https:\/\/(?:[a-z0-9-]+\.)*nseindia\.(?:in|com)\//.test(a.link)).sort((a,b)=>b.date-a.date).slice(0,5);
 return {items,retrieved:now,provider:"NSE filings",sourceUrl:exchangeSource};
}

const file=process.argv[2];if(!file)throw Error("Provide the market snapshot path.");
const edition=JSON.parse(await fs.readFile(file,"utf8"));
let livePrices=0;
async function update(symbol,name){
 const now=Date.now(),prior=edition[symbol]||{},url=ratioUrl(symbol);
 const jobs={
   quote:async()=>parseQuote(JSON.parse(await upstream(chartUrl(symbol),15000)),symbol),
   ratios:async()=>parseRatios(await upstream(url,15000),url,now),
   news:async()=>headlines(symbol,name,now)
 };
 const entries=await Promise.all(Object.entries(jobs).map(async([field,fn])=>{
   try{const value=await fn();if(field==="quote")livePrices++;if(field==="news"&&!value.items.length&&prior.news?.items?.some(n=>n.date>=now-7*DAY))return [field,prior.news];return [field,value]}
   catch{console.warn(symbol,field,"unavailable; kept the last dated source");return [field,prior[field]||{}]}
 }));
 edition[symbol]=Object.fromEntries(entries);
}
const stocks=Object.entries(STOCKS);for(let i=0;i<stocks.length;i+=2){await Promise.all(stocks.slice(i,i+2).map(([s,[name]])=>update(s,name)))}
if(!livePrices)throw Error("All price feeds failed. Previous edition preserved.");
await fs.writeFile(file+".tmp",JSON.stringify(edition)+"\n");await fs.rename(file+".tmp",file);console.log("Quotes retrieved for",livePrices,"of",stocks.length,"stocks.");

