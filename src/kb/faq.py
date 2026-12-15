import re, json
t=open('faq_raw.txt').read()
toc_end=t.index('Data Files\nWhy don'); toc=t[:toc_end]; body=t[toc_end:]
titles=[]; buf=''
for s in toc.split('\n'):
    s=s.strip()
    if not s or s.startswith(('PAML FAQ','Ziheng','Last updated','Table of Contents')): buf=''; continue
    m=re.match(r'(.*?)\s*\.{4,}\s*\d+\s*$', s)
    if m: titles.append((buf+' '+m.group(1)).strip()); buf=''
    else: buf=(buf+' '+s).strip()
CATS={'Data Files','Windows, UNIX, and MAC OS X basics','Common mistakes and pitfalls','Windows Essentials','BASEML','CODEML','YN00','EVOLVER'}
def pat(title):
    words=title.split()
    return re.compile(r'\s+'.join(re.escape(w) for w in words))
pos=0; found=[]
for ti in titles:
    m=pat(ti).search(body,pos)
    if not m:
        m=pat(ti[:40].rsplit(' ',1)[0]).search(body,pos)
    if not m: print('NOTFOUND',ti); continue
    found.append((ti,m.start(),m.end())); pos=m.end()
out=[]; cat=''
for k,(ti,s,e) in enumerate(found):
    nxt=found[k+1][1] if k+1<len(found) else len(body)
    txt=body[e:nxt]
    # drop page footers/numbers
    txt=re.sub(r'\n\s*\d+\s*\n','\n',txt); txt=re.sub(r'\f','\n',txt)
    txt=re.sub(r'[ \t]+\n','\n',txt).strip()
    txt=re.sub(r'\n{3,}','\n\n',txt)
    if ti in CATS: cat=ti; 
    if ti in CATS and len(txt)<40: continue
    out.append({'src':'faq','cat':cat,'q':ti,'a':txt})
# rooted-tree message shares the next answer
for i,o in enumerate(out):
    if not o['a'] and i+1<len(out): o['a']=out[i+1]['a']
json.dump(out,open('faq.json','w'),ensure_ascii=False,indent=1)
print(len(out)); 
for o in out: print(o['cat'][:8],'|',o['q'][:70],'|',len(o['a']))
