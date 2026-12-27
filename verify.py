"""独立使用 PDFium 读取原件，校验引文中的数字和以旧换新全样本覆盖。"""
import json,re,collections
from pathlib import Path
import pypdfium2 as pdf
B=Path(__file__).resolve().parent
d=json.loads((B/'library.js').read_text('utf8').split('=',1)[1].strip()[:-1])
metrics=collections.defaultdict(list)
for c in d['chunks']:
    if c['kind'] in ['主要指标','地区表']:metrics[c['co'],c['p']].append(c)
hits={};issues=[];count=0
for source in d['refs']:
    name=source['name']
    doc=pdf.PdfDocument(B/'pdfs'/source['file'])
    for i,page in enumerate(doc,1):
        txt=page.get_textpage()
        text=re.sub(r'\s','',txt.get_text_bounded())
        txt.close();page.close()
        if '以旧换新' in text:hits.setdefault(name,[]).append(i)
        for row in metrics[name,i]:
            count+=1
            for token in re.findall(r'-?\d[\d,]*(?:\.\d+)?',row['text'].split('\n')[-1]):
                if token not in text:issues.append((row['id'],token))
    doc.close()
print('表格行数',count,'原始数值缺失项',issues)
print('关键词命中页',hits)
assert not issues and count==sum(len(x) for x in metrics.values())
assert set(hits)=={c['co'] for c in d['chunks'] if '以旧换新' in re.sub(r'\s','',c['text'])}
