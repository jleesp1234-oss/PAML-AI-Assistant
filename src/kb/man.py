import re, json
t=open('doc_raw.txt').read()
a=t.index('Table of Contents'); b=t.index('\n1 Overview')
toc=t[a:b]; body=t[b:]
heads=[]
for s in toc.split('\n'):
    m=re.match(r'(.*?)\s*\.{4,}\s*(\d+)\s*$', s.strip())
    if not m: continue
    h=re.sub(r'^\d+B(\d+\s+)?H?','',m.group(1)).strip()
    num=re.match(r'^\d+B(\d+)\s',m.group(1))
    heads.append((h, num.group(1) if num else None))
# locate headings in body
pos=0; found=[]
for h,num in heads:
    target=(num+' '+h) if num else h
    if h in ('References','Index'): 
        m=re.search(r'\n'+re.escape(num+' ')+r'H?\s*'+re.escape(h) if num else re.escape(h), body[pos:])
    m=re.search(r'\n\s*'+r'\s+'.join(map(re.escape,target.split()))+r'\s*\n', body[pos:])
    if not m and num: m=re.search(r'\n\s*'+re.escape(num)+r'\s+'+r'\s+'.join(map(re.escape,h.split()))+r'\s*\n', body[pos:])
    if not m: print('NF',target); continue
    found.append((h,num,pos+m.start(),pos+m.end())); pos=pos+m.end()
chap=''
out=[]
SYM={0x77:'ω',0x70:'π',0x61:'α',0x6b:'κ',0x6d:'μ',0x73:'σ',0x6e:'ν',0x62:'β',0x78:'ξ',0x63:'χ',0x72:'ρ',0x6c:'λ',0x64:'δ',0x66:'φ',0x47:'Γ',0x44:'Δ',0x46:'Φ',
 0x2d:'−',0x2b:'+',0x3d:'=',0x3c:'<',0x3e:'>',0x28:'(',0x29:')',0x7b:'{',0x7d:'}',0xb7:'•',0xa5:'∞',0xb4:'×',0xb3:'≥',0xa3:'≤',0xae:'→',0xbe:'—',0x20:' ',0xbb:'≈',0x65:'ε',0x71:'θ',0x74:'τ',0x79:'ψ',0x67:'γ'}
def sym(x):
    return ''.join((SYM.get(ord(c)-0xf000,'') if 0xf000<=ord(c)<=0xf0ff else c) for c in x)
def clean(x):
    x=sym(x)
    x=re.sub(r'\f','\n',x)
    lines=[]
    for l in x.split('\n'):
        s=l.strip()
        if s in ('PAML MANUAL','H') or re.fullmatch(r'\d{1,3}B?',s) or re.fullmatch(r'\d+B',s): continue
        lines.append(s)
    x='\n'.join(lines)
    paras=[re.sub(r'\s*\n\s*',' ',p).strip() for p in re.split(r'\n\s*\n',x)]
    paras=[p for p in paras if p]
    return paras
for k,(h,num,s,e) in enumerate(found):
    if num: chap=h
    if h in ('References','Index'): break
    nxt=found[k+1][2] if k+1<len(found) else len(body)
    paras=clean(body[e:nxt])
    # chunk ~900 chars
    cur=''; part=0
    for p in paras:
        if len(cur)+len(p)>1000 and cur:
            out.append({'src':'manual','cat':chap,'q':h,'a':cur.strip()}); cur=''
        cur+=p+'\n\n'
    if cur.strip(): out.append({'src':'manual','cat':chap,'q':h,'a':cur.strip()})
json.dump(out,open('manual.json','w'),ensure_ascii=False,indent=1)
print(len(found), len(out), sum(len(o['a']) for o in out))
from collections import Counter; print(Counter(o['cat'] for o in out))
