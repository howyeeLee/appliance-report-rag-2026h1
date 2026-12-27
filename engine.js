// 离线检索：BM25 与 LSA 余弦相似度。表格先限定指标，跨公司按公司分组。
'use strict';
const engine=(()=>{
 const {refs,chunks}=library, {n,vocab,bm,length}=lookup, N=chunks.length;
 const avg=length.reduce((a,b)=>a+b,0)/N;
 const index=new Map(vocab.map((k,i)=>[k,i]));
 function decode(text){
   const raw=atob(text), vals=new Float32Array(raw.length/2);
   for(let i=0;i<vals.length;i++){
     const v=raw.charCodeAt(2*i)+256*raw.charCodeAt(2*i+1), exp=(v>>10)&31;
     vals[i]=(v&32768?-1:1)*(exp?1+(v&1023)/1024:(v&1023)/1024)*2**(exp?exp-15:-14);
   }return vals;
 }
 const vectors=decode(lookup.docs), proj=decode(lookup.terms);
 const names=refs.map(f=>f.name);
 const aliases=['美的','美菱','格力','苏泊尔','华帝','九阳','老板','tcl','美大','海信','澳柯玛','海尔','四川长虹'];
 const tokens=s=>(s.match(/[\u4e00-\u9fff]{2,}/g)||[]).flatMap(a=>Array.from(a.slice(1),(_,i)=>a.slice(i,i+2)));
 const fmt=x=>Number(x).toFixed(2),pct=x=>x==null?'不适用':(x>0?'+':'')+fmt(x)+'%';
 function rank(query,selected){
   const qv=new Float32Array(n), lex=new Float32Array(N);
   for(const t of new Set(tokens(query))){
     const v=index.get(t), list=bm[t];
     if(v!=null)for(let k=0;k<n;k++)qv[k]+=proj[v*n+k];
     if(!list)continue;
     const df=list.length/2,idf=Math.log(1+(N-df+.5)/(df+.5));
     for(let j=0;j<list.length;j+=2){
       const i=list[j], f=list[j+1];
       lex[i]+=idf*(2.4*f)/(f+1.4*(.25+.75*length[i]/avg));
     }
   }
   const norm=Math.hypot(...qv)||1, maxLex=Math.max(1,...lex);
   const out=[];
   for(let i=0;i<N;i++){
     const c=chunks[i]; if(!selected.includes(c.co))continue;
     let cos=0;
     for(let k=0;k<n;k++)cos+=vectors[i*n+k]*qv[k];
     cos/=norm;
     out.push({...c,score:+(.6*lex[i]/maxLex+.4*cos).toFixed(5),bm25:+lex[i].toFixed(3),cos:+cos.toFixed(4)});
   }
   return out.sort((a,b)=>b.score-a.score);
 }
 const onePer=(list,sel)=>sel.map(name=>list.find(c=>c.co===name)).filter(Boolean);
 const tag=i=>' ['+(i+1)+']';
 const dated=/20(?:1\d|2[0-57-9])年?|2026年?(下半年|全年|一季度|三季度|四季度)|明年|明季度|下个季度|预测|目标价|股价/;
 function ask(raw){
   const q=raw.trim().toLowerCase(),base={question:raw,cites:[],text:'',note:''};
   if(!q||dated.test(q))return {...base,text:'本库只比较 2026 年上半年报告及表中列示的上年同期。请调整报告期或查询范围。'};
   let sel=names.filter((name,i)=>q.includes(name.toLowerCase())||q.includes(aliases[i])||q.includes(refs[i].code));
   if(!sel.length&&q.includes('厨电三家'))sel=['老板电器','华帝股份','浙江美大'];
   if(!sel.length&&/13|十三|全部|全景|所有|哪些|谁|行业|样本|几家|各家|各公司/.test(q))sel=names.slice();
   if(!sel.length)return {...base,text:'请输入本库的公司名称、股票代码，或使用“13 家”查询全样本。'};
   let query=q;
   for(const i of names.keys())for(const t of [names[i].toLowerCase(),aliases[i],refs[i].code])query=query.replaceAll(t,' ');
   const region=/海外|境外|外销|国外|内销|国内/.test(q)&&/营收|收入|占比|增速|比重/.test(q);
   const fields=[];
   if(/营业收入|营收|收入增速|收入同比|销售收入|营业额/.test(q))fields.push('营业收入');
   if(/归母|净利(润)?(?!率)|亏损|转亏/.test(q)&&!/扣非|净利率|毛利率/.test(q))fields.push('归母净利润');
   if(/经营.*现金|经营净流|经营性净流量/.test(q))fields.push('经营现金流');
   if(/扣非|毛利率|净利率|分红|研发|原材料|应收|资产负债率|费用率/.test(q))fields.length=0;
   const ranked=rank(query+' '+(region?'分地区营业收入 占比':fields.join(' ')),sel);
   const out={...base,scope:sel,lines:[],type:'正文检索'};
   if(region&&!/毛利|关税|风险/.test(q)){
     out.type='地区收入';
     const foreign=/海外|境外|外销|国外/.test(q);
     let found=onePer(ranked.filter(c=>c.region&&(foreign?/海外|境外|外销|国外/:/国内|内销/).test(c.region)),sel);
     const growth=/增速最快|增速最高|增长最快/.test(q)&&!/占比/.test(q);
     found.sort((a,b)=>growth?b.growth-a.growth:b.now-a.now);
     if(found.length){
       out.cites=found;
       const top=found[0], fastest=[...found].sort((a,b)=>b.growth-a.growth)[0];
       out.text=found.length===1?top.co+'的'+top.region+'收入占比为 '+fmt(top.now)+'%，较上年同期'+(top.now>=top.prev?'提高 ':'下降 ')+fmt(Math.abs(top.now-top.prev))+' 个百分点。'+tag(0):
         '在可提取的 '+found.length+' 家中，按各自披露口径，'+top.co+(growth?'收入增速':'收入占比')+'最高。'+tag(0)+' 增速最快的是'+fastest.co+'（'+pct(fastest.growth)+'）。'+tag(found.indexOf(fastest));
       out.lines=found.map((c,i)=>c.co+' · '+c.region+'占比 '+fmt(c.now)+'%，上年 '+fmt(c.prev)+'%，收入同比 '+pct(c.growth)+'。'+tag(i));
       if(found.length>1)out.note='境外、海外、外销及主营业务外销的口径有差异，排序仅供核对原表。';
     }
     if(found.length<sel.length){
       out.note+=' 缺少匹配行的公司有'+sel.filter(s=>!found.some(f=>f.co===s)).join('、')+'。无法据此确定全样本排名。';
       if(!found.length)out.text='未提取到对应地区的完整收入行。';
     }
     return out;
   }
   if(fields.length){
     out.type='主要指标';
     for(const key of fields){
       const rows=onePer(ranked.filter(c=>c.metric===key),sel);
       const byGrowth=/增速|增长|同比|增幅|降幅/.test(q);
       const score=c=>byGrowth?(c.growth??-Infinity):c.now;
       rows.sort((a,b)=>score(b)-score(a));
       if(!rows.length)continue;
       const i0=out.cites.length;out.cites.push(...rows);
       if(rows.length>1){
         const valid=rows.filter(c=>Number.isFinite(score(c))),first=valid[0],last=valid.at(-1);
         const f=c=>byGrowth?pct(c.growth):fmt(c.now)+' 亿元';
         if(/负|亏损|转亏/.test(q)){
           const neg=rows.filter(c=>c.now<0&&(!/转亏/.test(q)||c.prev>0));
           out.text+=key+(/转亏/.test(q)?'由盈转亏':'为负')+'的有 '+neg.length+' 家。'+neg.map(c=>c.co+tag(rows.indexOf(c)+i0)).join('、')+'。';
         }else if(first){
           out.text+=key+(byGrowth?'同比增速':'')+'最高的是'+first.co+'（'+f(first)+'）'+tag(rows.indexOf(first)+i0)+'，最低的是'+last.co+'（'+f(last)+'）。'+tag(rows.indexOf(last)+i0);
         }
       }
       rows.forEach((c,j)=>out.lines.push(c.co+' · '+c.metric+' '+fmt(c.now)+' 亿元，上年同期 '+fmt(c.prev)+' 亿元，同比 '+pct(c.growth)+'。'+tag(i0+j)));
       if(rows.length===1&&fields.length===1)out.text=out.lines.pop();
     }
     if(/原因|为什么|为何|解释/.test(q))out.note='所引指标表仅给出金额和变化，无法单凭该表判断原因。';
     if(out.cites.some(c=>c.growth===null))out.note+=' “不适用”沿用原表，增速排名排除该项。';
     return out;
   }
   if(/以旧换新/.test(q)){
     const matches=onePer(ranked.filter(c=>c.text.replace(/\s/g,'').includes('以旧换新')),sel);
     out.type='跨文档核对';out.cites=matches;
     out.text=sel.length+' 家中有 '+matches.length+' 家的可检索文本出现“以旧换新”。';
     out.lines=matches.map((c,i)=>c.co+' · '+excerpt(c.text,'以旧换新',94)+tag(i));
     out.note='按公司去重，每家公司列一个例证。命中关键词不能证明补贴带来的净收益，也无法据此判断政策效果。';
     return out;
   }
   const usable=ranked.filter(c=>c.kind==='正文'&&c.bm25>0);
   out.cites=sel.length===1?usable.slice(0,3):onePer(usable,sel);
   if(!out.cites.length){out.text='在限定公司中未检索到可靠证据。';return out;}
   out.lines=out.cites.map((c,i)=>c.co+' · '+excerpt(c.text,query,166)+tag(i));
   out.text=out.lines.shift();
   out.note='以上为原文摘录，省略号标出截断处。若原文没有单独量化影响，不能用整体指标替代。';
   return out;
 }
 function excerpt(s,q,width){
   s=s.replace(/\s+/g,'');
   const words=[...new Set(tokens(q))];
   let best=0,max=-1;
   for(let i=0;i<s.length;i+=8){
     const seg=s.slice(i,i+width);
     let sc=words.filter(w=>seg.includes(w)).length;
     if(sc>max){best=i;max=sc;}
   }
   let k=best;
   if(q==='以旧换新')k=Math.max(0,s.indexOf(q)-30);
   let prefix=s.slice(0,k).lastIndexOf('。');
   if(k-prefix<25)k=prefix+1;
   return (k?'…':'')+s.slice(k,k+width)+(k+width<s.length?'…':'');
 }
 return {ask,names,rank};
})();
if(typeof module!=='undefined')module.exports=engine;

