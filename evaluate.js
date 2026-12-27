// node evaluate.js。标注依据为半年报原页。若检索结果发生变化，需重新核对。
const fs=require('fs'),path=require('path');
process.chdir(__dirname);
require('./library.js');require('./lookup.js');require('./questions.js');
const engine=require('./engine.js');
const checks=[
 ['正确','美的第52页。43.50% 减 42.69% 得 0.81 个百分点，5.54% 是收入同比。',['43.50','0.81','5.54']],
 ['正确','格力第7页。132.78 亿元，同比下降 7.87%，对应归母口径。',['132.78','-7.87']],
 ['正确','海尔第6页。经营净流入 97.52 亿元，较去年同期下降 12.45%。',['97.52','-12.45']],
 ['正确','老板第16页。厨电需求与厨房装修相关，楼市波动仍可能影响业绩。需合读相邻两块。',['厨房装修','经营业绩']],
 ['部分','苏泊尔第17页。找到成本压力和供应商合作措施，未找到单独归因于原材料的毛利率百分点数。分品类毛利率变化无法替代。',['原材料','供应商']],
 ['正确','TCL第22、13页。报告把泰国设厂与关税风险联系起来，冷柜分厂已投产，冰箱工厂在建。',['关税','冷柜','冰箱工厂']],
 ['部分','只覆盖8家标准地区行，且外销与境外口径有差异。TCL占比和老板增速仅在可提取子集中领先，无法推出13家结论。',['84.63','18.69','无法据此']],
 ['正确','逐份核对归母净利润的符号。浙江美大第7页、澳柯玛第5页，本期为负而上期为正，另11家本期均盈利。',['浙江美大','澳柯玛','2 家']],
 ['正确','三家第7页。华帝降幅最小，老板次之，浙江美大最大。所有增速均为负。',['-12.11','-13.78','-37.33']],
 ['正确','独立用 PDFium 对各页去空白检索，7家命中。逐家公司给出一处原文，只评是否出现该词。',['7 家','以旧换新']]
];
const target=[1,1,1,3,3,3,8,13,3,7];
const results=questions.map((q,i)=>{
 const r=engine.ask(q),[grade,why,keys]=checks[i], answer=[r.text,...r.lines,r.note].join('\n');
 const ok=keys.every(t=>answer.includes(t))&&target[i]===r.cites.length;
 if(!ok)process.exitCode=1;
 return {id:i+1,question:q,answer,grade:ok?grade:'需复核',why,blocks:r.cites.map(c=>({id:c.id,company:c.co,page:c.p,section:c.sec,kind:c.kind,bm25:c.bm25,cosine:c.cos,score:c.score,evidence:c.text}))};
});
const details=results.map(r=>'## '+r.id+'　'+r.question+'\n\n**'+r.grade+'**　'+r.why+'\n\n'+r.answer.trim().replaceAll('\n','  \n')+'\n\n召回块（按引用顺序）\n\n'+r.blocks.map(b=>'- '+b.id+'　'+b.company+'　'+b.section+'　P'+b.page+'　BM25 '+b.bm25+'，余弦 '+b.cosine).join('\n')).join('\n\n');
fs.mkdirSync('评测',{recursive:true});
fs.writeFileSync('评测/逐题结果.json',JSON.stringify(results,null,2));
fs.writeFileSync('评测/十题核对.md','# 2026 年家电半年报问答评测\n\n按每题全部子问判断。数值按原披露精度比较，原文题需有文字支撑，跨公司题还需覆盖要求的范围。具体分数仅用于定位检索结果，不代表可信概率。原始证据见同目录 JSON。\n\n'+details+'\n');
console.log(results.map(r=>r.id+' '+r.grade+' '+r.blocks.length).join('\n'));
