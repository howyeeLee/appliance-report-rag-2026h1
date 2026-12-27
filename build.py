"""重建半年报知识库。首次可传 --download，已有抽取缓存可用 --cache 目录。"""
from pathlib import Path
import json, argparse, re, urllib.request, base64, collections, os
os.environ.setdefault("OPENBLAS_NUM_THREADS","2")
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.decomposition import TruncatedSVD
from sklearn.preprocessing import normalize
B=Path(__file__).resolve().parent
P=B/'pdfs'
def parse(f):
    import pdfplumber
    pages=[]
    sec='封面及目录'
    with pdfplumber.open(f) as pdf:
        for n,page in enumerate(pdf.pages,1):
            text=page.extract_text() or ''
            for line in text.splitlines():
                head=re.match(r'^\s*第[一二三四五六七八九十]+节\s*(.{2,30})$',line)
                if head and '..' not in line:
                    sec=head[1].strip()
                    break
            tables=[]
            for table in page.extract_tables():
                rows=['| '+' | '.join((cell or '').replace('\n',' ').strip() for cell in row)+' |' for row in table]
                if len(rows)>1:rows.insert(1,'| '+' | '.join(['---']*len(table[0]))+' |')
                tables.append('\n'.join(rows))
            if tables:text+='\n\n[表格]\n'+'\n\n'.join(tables)
            pages.append(dict(page=n,section=sec,text=text))
            page.close()
    return dict(pages=pages)
def add(f,pg,kind,txt,extra=None):
    key=f"{f['code']}-{pg['page']:03d}"
    counts[key]+=1
    obj=dict(id=f"{key}-{counts[key]:02d}",co=f['name'],p=pg['page'],sec=pg['section'],kind=kind,text=txt.strip())
    if extra:obj.update(extra)
    chunks.append(obj)
def split(f,pg):
    text,_,tables=pg['text'].partition('[表格]')
    lines=text.strip().splitlines()
    if lines and '半年度报告' in lines[0]:lines=lines[1:]
    # 每块不跨 PDF 页；正文保留连续句，表头随块重复。
    raw='\n'.join(lines)
    for i in range(0,len(raw),575):
        part=raw[i:i+660]
        if part.strip(): add(f,pg,'正文',part)
        if i+660>=len(raw):break
    for table in tables.strip().split('\n\n'):
        rows=table.strip().splitlines()
        if not rows: continue
        header=rows[:2]; group=[]
        for line in rows[2:]:
            if group and sum(map(len,group))+len(line)>720:
                add(f,pg,'表格','\n'.join(header+group));group=[]
            group.append(line)
        if group or len(rows)<=2:add(f,pg,'表格','\n'.join(header+group))
    # 按披露行提取地区数据。主营外销和境外口径分别标注。
    if pg['page']<65:
        for m in re.finditer(r'^(海外|境外(?:地区)?|国外|外销(?:-主营业务)?|内销(?:-主营业务)?|国内)\s+([\d,.]+)\s+([\d.]+)%\s+([\d,.]+)\s+([\d.]+)%\s+(-?[\d.]+)%',text,re.M):
            unit='千元' if f['code']=='000333' else '元'
            title='分地区营业收入 | 金额（'+unit+'） | 占比 | 上年同期金额 | 上年占比 | 收入同比'
            add(f,pg,'地区表',title+'\n'+m[0],dict(region=m[1],now=float(m[3]),prev=float(m[5]),growth=float(m[6])))
def financial(f,pages):
    # 利用报告首页指标表，处理千元、换行、跨页和上年基数为负数的情形。
    data={}
    for p in pages[3:10]:
        s=p['text'].split('[表格]')[0]
        for field,pat in [('营业收入','营业收入'),('归母净利润','归属于上市公司股东的净'),('经营现金流','经营活动产生的现金流量')]:
            if field in data:continue
            m=re.search(r'^'+pat+r'[^\d\-]{0,20}?\s+(-?[\d,]+(?:\.\d+)?)\s+(-?[\d,]+(?:\.\d+)?)\s+(-?[\d.]+%?|不适用)',s,re.M)
            if not m:continue
            a,b,t=m.groups()
            unit='千元' if f['code']=='000333' else '元'
            scale=1e5 if unit=='千元' else 1e8
            if len(a)<6 or len(b)<6:continue
            growth=None if '不适用' in t else float(t.strip('%'))
            row=m[0].replace('\n',' ')
            add(f,p,'主要指标',f'{field} | 本期（{unit}） | 上年同期（{unit}） | 同比（%）\n'+row,
              dict(metric=field,now=float(a.replace(',',''))/scale,prev=float(b.replace(',',''))/scale,growth=growth))
            data[field]=row
    if len(data)!=3:raise ValueError((f['name'],data))
def terms(text):
    return [s[i:i+2] for s in re.findall(r'[\u4e00-\u9fff]{2,}',text) for i in range(len(s)-1)]
def encode(a):
    a=np.ascontiguousarray(a.astype('<f2'))
    return base64.b64encode(a.tobytes()).decode()
def save(name,thing):
    (B/name).write_text('globalThis.'+name[:-3]+'='+json.dumps(thing,ensure_ascii=False,separators=(',',':'))+';\n','utf8')
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--download',action='store_true')
    ap.add_argument('--cache',type=Path,default=B/'cache')
    args=ap.parse_args()
    refs=sorted(json.loads((P/'_manifest.json').read_text('utf8')),key=lambda f:f['code'])
    chunks=[]; counts=collections.Counter();pages_total=0
    for f in refs:
        path=P/f['file']
        if args.download and not path.exists():
            with urllib.request.urlopen(f['url'].replace('http:','https:'),timeout=60) as r:body=r.read()
            if not body.startswith(b'%PDF'):raise ValueError('下载结果并非 PDF')
            path.write_bytes(body)
        cache=args.cache/(path.stem+'.json')
        if not cache.exists():
            cache.parent.mkdir(exist_ok=True,parents=True)
            cache.write_text(json.dumps(parse(path),ensure_ascii=False),'utf8')
        pages=json.loads(cache.read_text('utf8'))['pages']
        for p in pages:
            if f['code']=='600336' and p['page'] in [4,5]:p['section']='公司简介和主要财务指标'
            split(f,p)
        financial(f,pages)
        pages_total+=len(pages)
    # BM25 的倒排表和向量投影来自同一份完整语料。
    labels=[c['sec']+' '+c['text'] for c in chunks]
    vec=TfidfVectorizer(analyzer=terms,min_df=3,sublinear_tf=True,max_features=18000,dtype=np.float32)
    X=vec.fit_transform(labels)
    model=TruncatedSVD(n_components=128,random_state=42,n_iter=5)
    doc=normalize(model.fit_transform(X))
    idx=collections.defaultdict(list)
    lengths=[]
    for k,label in enumerate(labels):
        tokens=terms(label); lengths.append(len(tokens))
        for word,freq in collections.Counter(tokens).items():
            idx[word].extend([k,freq])
    save('library.js',dict(refs=refs,pages=pages_total,chunks=chunks))
    save('lookup.js',dict(n=128,docs=encode(doc),terms=encode(model.components_.T*vec.idf_[:,None]),
          vocab=vec.get_feature_names_out().tolist(),bm={s:r for s,r in idx.items() if len(r)>=4},length=lengths))
    print(len(chunks),pages_total,len(vec.vocabulary_),len(idx))
    for c in chunks:
        if c['kind']=='地区表':print(c['co'],c['id'],c['region'],c['now'])


