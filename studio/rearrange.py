# 重編包：22 首歌的編曲。用法 python3 rearrange.py id [id...]；旋律與和弦來自 songs.json（遊戲內原曲）
import sys,json,os
from kit import *
HERE=os.path.dirname(os.path.abspath(__file__)); D=json.load(open(HERE+'/songs.json'))
class X: pass
def layout(id,form):
    d=D[id]; pcs={}; o=[]
    for p in d['parts']:
        for q in p:
            for m in q['c']+[z for _,z in q['m']]: pcs[m%12]=pcs.get(m%12,0)+1
    sc=sorted(sorted(pcs,key=pcs.get)[-7:]); 
    for sec,p,a,z,tr in form:
        for i in range(a,z):
            q=d['parts'][p][i%8]; x=X(); x.sec,_,x.v=sec.partition('~'); x.lab=x.sec+x.v; x.i=i-a; x.n=z-a; x.last=i==z-1; x.first=i==a; x.b=len(o); x.c=[m+tr for m in q['c']]; x.r=q['b']+tr; x.h=([m+tr for m in q['half']['c']],q['half']['b']+tr) if q.get('half') else None
            ks=[k for k,_ in q['m']]+[d['steps']]; x.m=[(k,m+tr,min(ks[j+1]-k,8)) for j,(k,m) in enumerate(q['m'])]; x.sc=[(t+tr)%12 for t in sc]; x.St=d['steps']; o.append(x)
    for i,x in enumerate(o): x.nx=o[(i+1)%len(o)]
    for x in o: NEW.get(x.v,lambda x,o:0)(x,o)
    return o
# 長版的新材料：獨奏與放慢兩倍的主題
def near(x,m,k):
    p={q%12 for q in ch(x,k)}; return min((z for z in range(m-6,m+7) if z%12 in p),key=lambda z:(abs(z-m),z))
def solo(x,o): # 快速獨奏：每小節換句型，正拍落在和弦音，中間走音階；四小節一句，第四小節留長音
    St=x.St; hi=84+[0,3,5,2,4,7,5,0][x.i%8]; lo=hi-14; m=[]; kind=[0,1,2,3,1,0,2,4][x.i%8]
    if St==12: kind=kind%4
    if kind in(0,1): # 上行或下行跑句，每拍退兩步再前進
        d=1 if kind==0 else -1; p=near(x,lo if d>0 else hi,0)
        for k in range(St):
            if k%4==0: p=near(x,p-2*d if k else p,k)
            m.append((k,p,1)); p=stp(p,x.sc,d)
    elif kind==2: # 高低音交錯
        for k in range(St): m.append((k,near(x,hi-(k//4)*2,k) if k%2==0 else near(x,lo+4-(k//4),k),1))
    elif kind==3: # 三連重音，再接長音
        q=near(x,hi,0); m=[(0,q,1),(1,stp(q,x.sc,-1),1),(2,q,1),(3,near(x,q-4,3),3),(6,near(x,q-6,6),1),(7,stp(near(x,q-6,6),x.sc,1),1),(8,near(x,q+2,8),St-8)]
    else: # 最後一小節：一路衝上去
        p=near(x,lo-3,0)
        for k in range(St): m.append((k,p,1)); p=stp(p,x.sc,1 if k%4!=3 else -1)
    x.m=m
def slow(x,o): # 主題放慢兩倍，兩小節唱原本一小節
    a=[z for z in o if z.v=='ht' and z.b-z.i==x.b-x.i]; src=x.src=getattr(a[0],'srcs',None) or [z.m for z in a]; a[0].srcs=src; cs=a[0].__dict__.setdefault('cs',[(z.c,z.r,z.h) for z in a]); j=x.i//2; h=x.St//2; off=(x.i%2)*h; x.c,x.r,x.h=cs[j]
    x.m=[((k-off)*2,m,min(8,d*2)) for k,m,d in src[j] if off<=k<off+h] or [(0,near(x,79,0),8)]
NEW={'sl':solo,'ht':slow}
def half_time(S,x): # 半速段的鼓與低音
    b=x.b; P(S.k,b,'x.........x.....' if x.i%2==0 else 'x..x......x...x.'); S.sn(b,8,1.); S.cl(b,8,.7); [S.h(b,k,.5 if k%4==0 else .32) for k in range(0,16)]; P(S.gh,b,'......-....-..-.',.9)
    [S.reese(b,k,rt(x,k),d*.95,.9,c0,c1,q) for k,d,c0,c1,q in ((0,6,300,2200,3),(6,4,500,1400,2),(10,6,300,2800,1.5))]; S.wall(b,0,7.5,x.c,.8,7000); S.wall(b,10,5.5,x.c,.7,6000); x.last and S.fill(b,2)
def ch(x,k): return x.h[0] if x.h and k>=x.St/2 else x.c
def rt(x,k): return x.h[1] if x.h and k>=x.St/2 else x.r
def low(m,c,g=3):
    m-=g
    while m%12 not in {q%12 for q in c}: m-=1
    return m
def vo(c,lo,n=None): # 和弦從 lo 往上最近的排列
    r=sorted(lo+((q-lo)%12) for q in c); r=sorted(set(r)); return r if n is None else [r[i%len(r)]+12*(i//len(r)) for i in range(n)]
def stp(m,sc,n): # 沿音階走 n 步
    s=1 if n>0 else -1
    for _ in range(abs(n)):
        m+=s
        while m%12 not in sc: m+=s
    return m
def emb(x,lv=1): # 旋律加花：長音後補經過音，句尾接下一小節
    o=[]; m=x.m+[(x.St,x.nx.m[0][1],0)]
    for (k,p,d),(k2,p2,_) in zip(m,m[1:]):
        g=k2-k
        if g>=4 and lv>1: a=stp(p,x.sc,1 if p2>=p else -1); o+=[(k,p,g-2),(k2-2,a,1),(k2-1,stp(p2,x.sc,-1 if p2>=p else 1),1)]
        elif g>=3: o+=[(k,p,g-1),(k2-1,stp(p2,x.sc,-1 if p2>p else 1),1)]
        else: o.append((k,p,g))
    return o
def T(S,f,x,v=.8,tr=0,ln=None,cap=8,log=True,**kw):
    if x.v=='sl':
        if f==S.vln and not log: return # 弦樂跟不上十六分音符
        if not log and ln is not None: return
        ln=None
    if f==S.pno: kw.setdefault('bus','solo')
    if log: v*=1.3 if x.sec in('br','up') else 1.12
    for k,m,d in (ln or x.m):
        f(x.b,k,m+tr,min(d,cap),v*(1.08 if k%4==0 else .94),**kw)
        if log: S.L[S.at(x.b,k)]=(x.b*x.St+k,m+tr,d,x.sec)
def P(f,b,p,v=1.):
    for k,c in enumerate(p):
        if c!='.': f(b,k,v*{'x':1.,'o':.62,'-':.34}[c])
def gaps(x): # 旋律停下來的空檔（回應句用）
    return [(k+3,k+d) for k,_,d in x.m if d>=5]
def ans(S,f,x,v=.5,lo=72,**kw):
    for a,z in gaps(x):
        for i,k in enumerate(range(a,z)): c=vo(ch(x,k),lo,6); f(x.b,k,c[(i*2+x.i)%5],1,v,**kw)
def gt(S,key,c,lo,hi): # 走最近音的長音線條
    p=S.g.get(key,(lo+hi)//2); q=[m for m in range(lo,hi+1) if m%12 in {z%12 for z in c}]; r=min(q,key=lambda m:(abs(m-p)+(3 if m==p else 0),m)); S.g[key]=r; return r
def arp(S,f,x,pat,lo,v=.5,st=1,d=1,a=0,z=None,**kw):
    for i,k in enumerate(range(a,z or x.St,st)):
        q=pat[(k//st)%len(pat)]
        if q is not None: f(x.b,k,vo(ch(x,k),lo,8)[q],d,v*(1.1 if k%4==0 else .9),**kw)
def new(id,form,kit,hum=1.):
    d=D[id]; xs=layout(id,form); S=Song(id,d['bpm'],d['steps'],d.get('swing',0),len(xs),kit,hum); S.L={}; S.g={}; S.xs=xs; return S,xs
def std(*L): return [(s,p,0,n,t) for s,p,n,t in L]
# ───────────────────────── 日常 13 首 ─────────────────────────
def noon():
    S,xs=new('noon',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('br',0,4,0),('C',1,8,0),('out',0,4,0)),'pop',1.2)
    S.kit=dict(S.kit,k=KITS['lofi']['k'])
    for x in xs:
        b=x.b; s=x.sec; full=s in'ABC'
        c=vo(x.c,55); 
        if s!='br': S.strum(S.ep,b,0,c,5,.5,sp=.012); S.strum(S.ep,b,7,c[1:],3,.4,sp=.008); (x.i%2) and S.strum(S.ep,b,11,c,4,.42,sp=.01)
        else: arp(S,S.ny,x,[0,2,1,3,2,4,3,1],52,.6,2,4)
        if s=='in': [S.rim(b,k,.5) for k in(4,12)]; [S.h(b,k,.5) for k in range(0,16,2)]; x.i>1 and T(S,S.mal,x,.7,kind='kal') if False else None
        if s=='in' and x.i>1: [S.mal(b,k,m,.7,kind='kal') for k,m,d in x.m]
        if full or s=='out' or (s=='in' and x.i>1): P(S.k,b,'x......o..x.....' if x.i%2 else 'x.....-...x..o..',.95)
        if full:
            P(S.sn,b,'....x.......x...',.9); P(S.gh,b,'.......-.-.....-' if x.i%2 else '..........-....-',.8); [S.h(b,k,.55 if k%4 else .7) for k in range(0,16,2)]; S.h(b,15,.3); S.sh(b,2,.3) ; S.sh(b,10,.3)
            if x.last: S.gh(b,13,.5);S.gh(b,14,.6);S.sn(b,15,.7)
        if s=='out': P(S.rim,b,'....x.......x...',.6); [S.h(b,k,.5) for k in range(0,16,2)]
        if s!='in' or x.i>1:
            r=x.r; f=vo(x.c,r+3)[1]; n=x.nx.r; [S.cb(b,k,m,d,v) for k,m,d,v in((0,r,5,.95),(6,r+7 if (r+7)%12 in {q%12 for q in x.c} else f,3,.7),(10,r+12 if r<40 else r,3,.8),(14,n+(1 if n<r else -1),2,.7))]
        if s=='A':
            T(S,S.ep,x,.95,ln=x.m,pan=.05); [S.mal(b,k,m+12,.4,.3,'kal') for k,m,d in x.m if x.i>3]; ans(S,lambda b,k,m,d,v:S.mal(b,k,m,v,-.35,'kal'),x,.5,67)
        if s=='B': T(S,S.sax,x,.8,-12); ans(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.35,'kal'),x,.5,72); S.pad(b,0,16,vo(x.c,60)[:3],.35)
        if s=='br': T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.15,'vib'),x,.8); S.strn(b,0,16,gt(S,'v',x.c,60,72),.35)
        if s=='C':
            T(S,S.sax,x,.85,-12,ln=emb(x)); T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.25,'kal'),x,.55,log=False); m=gt(S,'v',x.c,64,76); S.strn(b,0,16,m,.5); S.strn(b,0,16,low(m,x.c),.4); S.ny(b,3,vo(x.c,60)[2],3,.4); S.ny(b,9,vo(x.c,60)[1],3,.4)
        if s=='out': T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,0,'kal'),x,.7)
    S.cr(4,.25); S.cr(20,.3)
    return S,dict(G=dict(keys=-19,wind=-20,gtr=-24,kick=-14,hat=-31,bass=-19),lufs=-13,wet=.25,duck=.15,echo=.15,T=1.2,ottd=.06,air=.8)
def soda():
    S,xs=new('soda',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('A',0,8,0),('br',1,4,0),('C',1,8,1),('out',0,4,1)),'pop')
    for x in xs:
        b=x.b;s=x.sec; r=x.r; n=x.nx.r
        [ (S.h(b,k,.55 if k%2==0 else .33)) for k in range(16)]; s!='br' and S.oh(b,14,.4)
        P(S.k,b,'x.....x...x.....' if x.i%2==0 else 'x..o..x...x....o'); P(S.sn,b,'....x.......x...'); P(S.gh,b,'.......-.-.....-',.9)
        if s in'BC': [S.cl(b,k,.5) for k in(4,12)]; [S.sh(b,k,.35) for k in range(0,16,2)]
        if x.last: S.fill(b,1)
        R=lambda k:rt(x,k)
        for k,o,d,v in ((0,0,2,1),(2,12,1,.7),(3,0,1,.6),(5,12,1,.6),(6,0,1.5,.9),(8,7,1,.6),(10,0,1.5,.9),(12,12,1,.7),(13,10,1,.5),(15,None,1,.7)):
            if s=='br' and k not in(0,6,10): continue
            m=n-1 if o is None else R(k)+o; m0=m
            while m0>50:m0-=12
            S.smp('bass','bass-electric',b,k,m0,d*.85,v,0,r=.03,jit=2); o in(0,None) and S.sub(b,k,m,d,.35*v)
        for k,v in ((2,.5),(3,.3),(6,.55),(9,.4),(10,.3),(14,.5)): S.strum(S.eg,b,k,vo(ch(x,k),62)[:3],.8,v,up=k%2,sp=.005,pan=.45)
        c=vo(x.c,55); S.strum(S.ep,b,0,c,3,.55,sp=.004); S.strum(S.ep,b,7,vo(ch(x,7),55),2,.5,sp=.004); S.strum(S.ep,b,10,vo(ch(x,10),55),4,.5,sp=.004)
        st_=(lambda v,ks:[S.brs(b,k,d,vo(ch(x,k),58),v) or S.tpt(b,k,vo(ch(x,k),70)[-1],d,v) for k,d in ks])
        if s=='in' and x.i>1: st_(.7,((0,1.5),(3,1.5),(14,1.5)))
        if s=='A':
            T(S,S.chip if False else S.ld,x,.75,octv=False,br=.6); T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.2,'vib'),x,.6,log=False); x.i%2 and st_(.6,((10,1),(13,1.5)))
        if s=='B': T(S,S.sax,x,.95,-12); T(S,S.tpt,x,.55,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],tr=0 if False else 0,log=False); x.i%4==3 and st_(.7,((12,1),(14,1.5)))
        if s=='br': T(S,lambda b,k,m,d,v:S.ep(b,k,m,d,v),x,.95); S.pad(b,0,16,c[:3],.4)
        if s=='C': T(S,S.ld,x,.85,octv=False,br=.7,ln=emb(x)); T(S,S.sax,x,.8,-12,log=False); st_(.7,((0,1),(7,1),(10,1.5)) if x.i%2 else ((0,1.5),)); S.strn(b,0,16,gt(S,'s',x.c,72,84),.5)
        if s=='out': T(S,S.sax,x,.8,-12); st_(.6,((0,1.5),(6,1),(10,1)))
        if x.first: S.cr(b,.45)
    return S,dict(G=dict(bass=-17,sub=-24,gtr=-25,keys=-22,brass=-22,lead=-20),lufs=-12,duck=.25,wet=.2,T=1.1,echo=.15)
def edmdrums(S,x,claps=True):
    b=x.b; [S.k(b,k) for k in(0,4,8,12)]; [S.oh(b,k,.5) for k in(2,6,10,14)]; [S.h(b,k,.35) for k in range(16)]
    if claps: [ (S.cl(b,k,.7),S.sn(b,k,.5)) for k in(4,12)]
def build(S,x,n=None): # 過門：小鼓越打越密
    i=x.i-(x.n-4); 
    if i<0: return
    S.roll(x.b,0,16,.2+.15*i,.35+.15*i,[4,4,2,1][i]); 
    if i==0: S.rise(x.b,x.b+4,.5)
    if i==3: S.rev(x.b+1)
def prism():
    S,xs=new('prism',std(('in',0,8,0),('A',0,8,0),('B',1,8,0),('A2',0,8,0),('br',1,8,0),('C',1,8,2),('C2',1,8,2),('out',0,4,2)),'edm')
    for x in xs:
        b=x.b;s=x.sec;c=vo(x.c,58); drop=s in('B','C','C2')
        if s in('in','A','A2','out'):
            arp(S,S.pl,x,[0,2,4,1,3,5,2,4],65,.5,1 if s!='in' else 2,cut=2500+500*x.i); S.pno(b,0,x.r,8,.6); [S.pno(b,k,m,d,.55) for k,d in((0,6),(6,4),(10,6)) for m in c]; S.sub(b,0,x.r,15,.5)
            P(S.k,b,'x.......' if s=='in' else 'x.....x...x.....',.8); P(S.cl if s!='in' else S.rim,b,'........x.......',.7); [S.h(b,k,.4) for k in range(0,16,2)]
        if s=='in': T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,0,'box'),x,.8)
        if s=='A': T(S,S.chop,x,.9,-12); T(S,S.soft,x,.6,cut=4000,log=False)
        if s=='A2': T(S,S.chop,x,.8); T(S,S.pno,x,.8,log=False); S.strn(b,0,16,gt(S,'s',x.c,67,79),.5); [S.cl(b,k,.35) for k in(4,12)]
        if s in('A','A2'): build(S,x)
        if s=='br': [S.pno(b,k,m,d,.65) for k,d in((0,8),(8,8)) for m in [x.r-0]+c]; T(S,S.pno,x,.9,0); S.strn(b,0,16,gt(S,'s',x.c,64,76),.6); S.strn(b,0,16,x.r+12,.5); [S.h(b,k,.35) for k in range(0,16,4)]; x.i<4 and S.rim(b,8,.6); S.pad(b,0,16,c,.5); build(S,x)
        if drop:
            pats=(((0,3),(3,3),(6,4),(10,2),(12,4)),((0,2),(2,1),(3,3),(6,2),(8,2),(10,1),(11,3),(14,2))); 
            for k,d in pats[x.i%2]: S.wall(b,k,d*.9,x.c,1.,11000); S.fmb(b,k,x.r,d*.9,.9)
            P(S.k,b,'x.....x...o.....' if x.i%2==0 else 'x..o..x...x....o'); S.sn(b,8,1.); S.cl(b,8,.8); [S.h(b,k,.45 if k%2==0 else .28) for k in range(16)]; [S.h(b,k+.5,.25) for k in(13,14,15) if x.i%2]
            T(S,S.ld,x,.9,ln=x.m if s=='B' else emb(x)); ans(S,S.chop,x,.8,67); arp(S,S.pl,x,[4,2,5,3],70,.35)
            if s=='C2': T(S,S.chop,x,.6,-12,log=False); T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.2,'box'),x,.6,12,log=False)
            if x.last or x.i==3: S.fill(b,1)
        if x.first: S.cr(b,.5 if drop else .3); drop and S.imp(b)
    return S,dict(lufs=-12,duck=.6,rel=.2,wet=.35,T=2.)
def edge():
    S,xs=new('edge',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('br',0,4,0),('C',1,8,0),('C2',0,4,0),('out',0,2,0)),'lofi',.7)
    for x in xs:
        b=x.b;s=x.sec; full=s in('A','B','C','C2')
        [S.rim(b,k,.75 if k%8==0 else .5) for k in range(0,16,4)]; s not in('in','br') and [S.rim(b,k,.25) for k in range(2,16,4)]
        arp(S,S.ny,x,[0,2,3,2,1,2,4,2],50,.6,2 if s in('in','br') else 1,2)
        S.cb(b,0,x.r,7,.9); S.cb(b,8 if s!='B' else 10,x.r,5,.7); full and S.cb(b,14,x.nx.r-1,2,.6)
        if s=='in' and x.i>1: S.strn(b,0,16,gt(S,'c',x.c,48,57),.5)
        if s=='A': T(S,S.ny,x,.95,pan=.1); x.i>3 and T(S,S.fl,x,.45,log=False); S.strn(b,0,16,gt(S,'c',x.c,46,57),.5)
        if s=='B': T(S,S.vln,x,.85); ans(S,S.ny,x,.6,64)
        if s=='br': T(S,lambda b,k,m,d,v:S.hrp(b,k,m,v),x,.9); S.strn(b,0,16,gt(S,'c',x.c,48,60),.45)
        if s in('A','B'): P(S.k,b,'x.....x...x.....' if s=='B' else 'x.........x.....'); P(S.sn,b,'....x.......x...',.75); [S.h(b,k,.4) for k in range(0,16,2)]; P(S.gh,b,'.......-.-......',.8)
        if s in('B','C','C2'): [S.spc(b,k,vo(ch(x,k),50)[[0,1,0,2][k//2%4]],.65 if k%4==0 else .5) for k in range(0,16,2 if s=='B' else 1)]
        if s in('C','C2'):
            P(S.k,b,'x..x..x...x..x..'); P(S.sn,b,'....x.......x...',1.); P(S.gh,b,'..-....-.-.-...-'); [S.h(b,k,.45) for k in range(0,16)]
            T(S,S.vln,x,.9,ln=emb(x) if s=='C' else x.m); T(S,S.vln,x,.6,-12,log=False); T(S,S.ny,x,.6,log=False); S.brs(b,0,14,vo(x.c,50)[:3],.6); [S.taiko(b,k,v) for k,v in((0,.9),(6,.5),(8,.6),(14,.5))]
        if x.last and full: S.fill(b,0,.7)
        if s=='out': T(S,S.ny,x,.8)
        if x.first and full: S.cr(b,.35)
    S.rev(24);S.rise(22,24,.3)
    return S,dict(G=dict(solo=-18,gtr=-18,str=-21,perc=-22,brass=-24),lufs=-12,air=1.5,wet=.3,T=1.5,duck=.15,echo=.1)
def pixel():
    S,xs=new('pixel',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('A2',0,8,0),('br',1,4,0),('C',1,8,2),('C2',0,8,2),('out',0,4,2)),'pop')
    for x in xs:
        b=x.b;s=x.sec; full=s not in('in','br'); big=s in('B','C','C2')
        arp(S,S.chip,x,[0,1,2,3],62,.4 if s!='br' else .6,1,1,bus='arp',vib=False,duty=.125,pan=-.3)
        for k in range(0,16,2): m=rt(x,k)+(12 if k%4==2 else 0); (S.tri if s in('in','br') or not big else S.eb)(b,k,m,1.6,.85); big and S.tri(b,k,m,1.6,.4)
        if s=='in': [S.k(b,k,.9) for k in(0,4,8,12)]; [S.h(b,k,.45) for k in(2,6,10,14)]; x.i>1 and [S.cl(b,k,.5) for k in(4,12)]; x.last and S.roll(b,8,16,.3,.8)
        if full:
            P(S.k,b,'x...x...x...x...' if s=='C2' else ('x..x..x...x.....' if x.i%2==0 else 'x..x..x...x.x...')); P(S.sn,b,'....x.......x...'); [S.h(b,k,.5 if k%4==0 else .32) for k in range(0,16,1 if big else 2)]; big and S.oh(b,14,.4); x.i%4==3 and S.fill(b,0 if x.last else 1)
        T1=x.m if s in('A','B') else emb(x)
        if full or s=='br': T(S,S.chip,x,.85,ln=T1); 
        if s in('A2','C','C2','B'): T(S,S.chip,x,.45,ln=[(k,low(m,ch(x,k)),d) for k,m,d in T1],duty=.5,pan=.35,log=False)
        if big: 
            for k,d in((0,3),(3,3),(6,4),(10,6)): [S.eg(b,k,m,d,.7,pan=.55,dist=1.) for m in(rt(x,k)+(12 if x.r<41 else 0),rt(x,k)+7+(12 if x.r<41 else 0))]; [S.eg(b,k,m,d,.7,pan=-.55,dist=1.) for m in(rt(x,k)+(12 if x.r<41 else 0),)]
        if s in('C','C2'): T(S,S.ld,x,.6,ln=T1,log=False,octv=False); S.strn(b,0,16,gt(S,'s',x.c,74,86),.6)
        if s=='A2': ans(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.3,'box'),x,.6,79); [S.pno(b,k,m,3,.5) for k in(0,6,10) for m in vo(x.c,57)]
        if s=='br': [S.pno(b,0,m,15,.6) for m in vo(x.c,55)]; S.h(b,0,.4);[S.k(b,k,.7) for k in(0,8)]; x.last and S.roll(b,0,16,.3,.9,2)
        if x.first and full: S.cr(b,.5)
    return S,dict(G=dict(gtr=-22,arp=-27,bass=-18,sub=-23),lufs=-11.5,duck=.25,wet=.2,T=1.2,echo=.2)
def plane():
    S,xs=new('plane',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('A2',0,8,0),('br',1,8,0),('C',1,8,2),('C2',1,8,2),('out',0,4,2)),'pop')
    for x in xs:
        b=x.b;s=x.sec;big=s in('B','C','C2');c=vo(x.c,54)
        # 鋼琴：左手八度走八分，右手和弦切分
        for k in range(0,16,4 if s in('in','br') else 2): S.pno(b,k,rt(x,k)+(0 if k%4==0 else 12),2,.6 if k%4==0 else .45)
        for k,d in((0,3),(3,3),(6,2),(10,3),(13,3)) if s!='br' else((0,8),(8,8)): [S.pno(b,k,m,d,.5) for m in vo(ch(x,k),57)]
        if s!='br': [S.k(b,k,.95) for k in(0,4,8,12)]; [S.h(b,k,.5) for k in(2,6,10,14)]
        if s not in('br','in'):
            [(S.sn(b,k,.8),S.cl(b,k,.4)) for k in(4,12)]; [S.h(b,k,.3) for k in range(16)]; [S.sh(b,k,.35) for k in range(0,16)]; 
            for k in range(0,16,2): S.eb(b,k,rt(x,k)+(12 if k in(6,14) else 0),1.6,.85)
            for k,u in((0,0),(3,1),(4,0),(6,1),(8,0),(10,0),(11,1),(12,0),(14,1)): S.strum(S.ag,b,k,vo(ch(x,k),50,5),1.5,.5 if k%4==0 else .35,up=u,sp=.008,pan=.5)
            x.i%4==3 and S.fill(b,0 if x.last else 1)
        if s=='in': x.i>1 and [S.cl(b,k,.5) for k in(4,12)]
        else: T(S,S.pno,x,1.,0,ln=x.m if s in('A','B','br') else emb(x)); 
        if s in('A2','B','C','C2'): T(S,S.pno,x,.7,12 if s!='A2' else -12,log=False)
        if big: T(S,S.vln,x,.7,log=False); S.strn(b,0,16,gt(S,'c',x.c,50,60),.5); S.wall(b,0,15,x.c,.35,5000,low=False)
        if s in('C','C2'): T(S,S.ld,x,.6,octv=False,br=.8,log=False); S.oh(b,2,.4);S.oh(b,10,.4); S.strn(b,0,16,gt(S,'d',x.c,76,88),.5)
        if s=='C2': S.brs(b,0,14,vo(x.c,50)[:3],.6)
        if s=='A': ans(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.35,'vib'),x,.45,73)
        if s=='br': S.strn(b,0,16,gt(S,'c',x.c,50,60),.6); S.strn(b,0,16,gt(S,'d',x.c,66,78),.5); S.ag(b,0,x.r+12,6,.5); arp(S,S.ag,x,[0,2,4,3],52,.45,2,3); build(S,x)
        if x.first and s!='in': S.cr(b,.45)
    return S,dict(G=dict(solo=-16,keys=-18,gtr=-26,str=-23,wall=-28,lead=-23),lufs=-11.5,air=1.5,duck=.25,wet=.25,T=1.5,echo=.1)
def skyline():
    S,xs=new('skyline',std(('in',0,8,0),('A',0,8,0),('B',1,8,0),('br',0,8,0),('C',1,8,0),('C2',1,8,0),('out',0,4,0)),'edm')
    for x in xs:
        b=x.b;s=x.sec;c=vo(x.c,57); drop=s in('B','C','C2')
        if s=='in': [S.k(b,k) for k in(0,4,8,12)]; [S.oh(b,k,.22) for k in(2,6,10,14)]; x.i>3 and [S.cl(b,k,.5) for k in(4,12)]; arp(S,S.pl,x,[0,None,2,1,None,3,None,2],60,.6,1,cut=1500+600*x.i); x.last and S.fill(b,1)
        if s=='A': edmdrums(S,x,x.i>=0); T(S,S.soft,x,.8,cut=3500); [S.pno(b,k,m,2,.6) for k in(0,3,6,10,13) for m in c]; [S.fmb(b,k,x.r,1.6,.7) for k in(2,6,10,14)]; arp(S,S.pl,x,[0,None,2,1,None,3,None,2],60,.4,1,cut=4500)
        if s=='br': [S.pno(b,k,m,d,.7) for k,d in((0,3),(3,3),(6,4),(10,3),(13,3)) for m in [x.r]+c]; T(S,S.pno,x,.95); T(S,S.pno,x,.6,12,log=False); S.strn(b,0,16,gt(S,'s',x.c,67,79),.6); S.pad(b,0,16,c,.4); [S.h(b,k,.4) for k in range(0,16,4)]; x.i<4 and S.k(b,0,.6); x.i>=4 and [S.k(b,k,.7) for k in((0,8) if x.i<6 else (0,4,8,12))]; build(S,x)
        if s=='A' and x.i>=4: build(S,x)
        if drop:
            edmdrums(S,x); T(S,S.ld,x,1.,ln=x.m if s!='C2' else emb(x))
            for j,(k,m,d) in enumerate(x.m): S.wall(b,k,min(d,4)*.9,x.c,.9,10000)
            for k in range(16): k%4 and S.fmb(b,k,x.r+(12 if k%4==3 and x.i%2 else 0),.9,1. if k%4==2 else .6)
            arp(S,S.pl,x,[5,3,4,2],70,.4,1,cut=7000)
            if s!='B': [S.pno(b,k,m,2,.6) for k in(0,3,6,10,13) for m in c]
            if s=='C2': T(S,S.ld,x,.5,12,octv=False,log=False); S.strn(b,0,16,gt(S,'t',x.c,79,90),.6)
            x.i%4==3 and S.fill(b,1)
        if s=='out': edmdrums(S,x); T(S,S.pno,x,.8); [S.fmb(b,k,x.r,1.6,.7) for k in(2,6,10,14)]; arp(S,S.pl,x,[0,None,2,1,None,3,None,2],60,.6)
        if x.first and s!='in': S.cr(b,.5); drop and S.imp(b)
    return S,dict(G=dict(kick=-12.5),lufs=-12,duck=.65,rel=.19,wet=.35,T=2.)
def drive():
    S,xs=new('drive',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('br',0,4,0),('C',1,8,0),('C2',0,8,0),('out',0,4,0)),'edm',.4)
    S.kit=dict(S.kit,s=[snare(175,1.4,.2,900,.4,.34)]*3)
    for x in xs:
        b=x.b;s=x.sec;big=s in('B','C','C2')
        for k in range(16):
            if s!='br': S.fmb(b,k,rt(x,k)+(12 if k%4==2 else 0),.85,.95 if k%4==0 else .7,cut=1300 if not big else 2400)
        S.pad(b,0,16,vo(x.c,55),.7,2600,a=.15)
        if s=='in': [S.k(b,k) for k in(0,4,8,12)]; [S.h(b,k,.45) for k in range(0,16,2)]; x.last and S.fill(b,0)
        elif s!='br': P(S.k,b,'x...x...x...x...' if big else 'x.......x.o.....'); [(S.sn(b,k),S.cl(b,k,.3)) for k in(4,12)]; [S.h(b,k,.5 if k%2==0 else .3) for k in range(16)]; big and [S.oh(b,k,.35) for k in(2,6,10,14)]; x.i%4==3 and S.fill(b,0 if x.last else 1,.9)
        arp(S,S.pl,x,[0,1,2,3,4,3,2,1],63,.45,1,cut=3800)
        if s=='A': T(S,S.ld,x,.8,br=.55); ans(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.3,'box'),x,.6,75)
        if s=='B': T(S,S.ld,x,.85,br=.8); T(S,S.ld,x,.5,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False,br=.6)
        if s=='br': T(S,S.sax,x,.95,-12); S.sub(b,0,x.r,15,.7); S.k(b,0,.9); S.k(b,8,.7); [S.h(b,k,.45) for k in range(0,16,2)]; S.rim(b,4,.5);S.rim(b,12,.5); x.last and S.fill(b,2)
        if s=='C': T(S,S.sax,x,.95,-12,ln=emb(x)); T(S,S.ld,x,.55,log=False,br=.7,octv=False); 
        if s=='C2': T(S,S.eg,x,.95,-12,ln=emb(x,2),dist=1.6,pan=0.); T(S,S.ld,x,.7,log=False,br=.8,octv=False)
        if big: [S.wall(b,k,d,x.c,.6,6000,low=False) for k,d in((0,6),(6,4),(10,6))]
        if s=='out': T(S,S.ld,x,.7,br=.5)
        if x.first: S.cr(b,.45); big and S.imp(b,.5)
    return S,dict(G=dict(pad=-25,arp=-28,gtr=-20,bass=-18,snare=-16.5,wall=-25),lufs=-11.5,duck=.4,rel=.17,wet=.35,T=2.2,echo=.3)
def rain():
    S,xs=new('rain',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('A2',0,8,0),('C',1,8,0),('out',0,4,0)),'lofi',1.8)
    for x in xs:
        b=x.b;s=x.sec;c=vo(x.c,53); w=.75 if s=='C' else .55
        S.pno(b,0,x.r,11,w+.12); S.pno(b,0,x.r-12 if x.r>40 else x.r,11,w*.5)
        if s in('in','A','out'): [S.pno(b,k,m,3,w*.75) for k in(4,8) for m in c[:3]]
        else: [S.pno(b,k,vo(x.c,x.r+7,6)[j],4,w*.75) for j,k in enumerate(range(2,12,2))]
        if s=='A' : T(S,S.pno,x,.85)
        if s=='in' and x.i>1: S.pno(b,0,x.m[0][1],10,.6)
        if s=='B': T(S,S.vln,x,.8); S.strn(b,0,12,gt(S,'c',x.c,46,56),.5); [S.hrp(b,k,vo(x.c,72,6)[j],.45) for j,k in enumerate((1,3,5,7)) if x.i%2]
        if s=='A2': T(S,S.pno,x,.85,ln=emb(x)); T(S,S.pno,x,.5,12,log=False); S.strn(b,0,12,gt(S,'v',x.c,60,72),.45); S.fl(b,6,gt(S,'f',x.c,72,82),6,.35)
        if s=='C': T(S,S.pno,x,.95); T(S,S.pno,x,.65,12,log=False); T(S,S.vln,x,.85,log=False); S.strn(b,0,12,low(x.m[0][1],x.c,4),.6); S.strn(b,0,12,gt(S,'c',x.c,46,56),.7); S.brs(b,0,11,vo(x.c,48)[:2],.4)
        if s=='out': T(S,lambda b,k,m,d,v:S.hrp(b,k,m,v),x,.8)
        if s in('A2','C'): S.k(b,0,.7); [S.gh(b,k,.55) for k in(4,8)]; [S.rd(b,k,.35) for k in(0,4,8)]; S.rd(b,6,.2); S.cb(b,0,x.r,9,.7)
        if s=='B': S.cb(b,0,x.r,10,.7); [S.sh(b,k,.35) for k in(0,4,8)]
    S.cr(20,.15); S.cr(28,.3); t=np.arange(S.N)/SR; w=S.r.standard_normal((S.N,2)); rn=filt(filt(w,'high',900),'low',7000)*.5; dr=(S.r.random((S.N,2))<.0009)*S.r.uniform(.2,1,(S.N,2)); rn+=filt(dr,'band',(1500,5000))*3; S.B['fx']+=(rn*np.minimum(1,t/1.5)[:,None]*(.85+.15*np.sin(2*np.pi*.07*t))[:,None]*np.clip((S.N/SR-t)/3,0,1)[:,None]).astype(np.float32)*.3
    return S,dict(G=dict(keys=-17.5,solo=-15,fx=-35,str=-20,kick=-22,snare=-28,hat=-33,wind=-27,gtr=-26,sub=-30,bass=-24,brass=-28),lufs=-14.5,wet=.4,T=2.4,echo=0,ottd=.04)
def shore():
    S,xs=new('shore',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('A2',0,8,0),('br',1,4,0),('C',1,8,0),('C2',0,8,0),('out',0,4,0)),'edm',.8)
    for x in xs:
        b=x.b;s=x.sec;big=s in('C','C2'); c=vo(x.c,55)
        arp(S,S.ny,x,[0,2,None,1,3,None,2,4],55,.55,1,2)
        if s!='br': [S.k(b,k,.9) for k in(0,4,8,12)]; [S.sh(b,k,.45 if k%4==2 else .28) for k in range(16)]
        if s not in('in','br'): [S.oh(b,k,.38) for k in(2,6,10,14)]; [S.cl(b,k,.5) for k in(4,12)]; [S.rim(b,k,.4) for k in(3,6,11)]; [S.fmb(b,k,rt(x,k)+o,d,v,cut=1400) for k,o,d,v in((2,0,1.6,1),(6,0,1.6,.9),(9,12,.8,.5),(10,0,1.6,.9),(14,7 if x.i%2 else 0,1.6,.8))]; [S.tom(b,k,f,.35,p) for k,f,p in((7,190,.3),(10,150,-.3),(15,220,.3))]
        S.pad(b,0,16,c,.5,1500+(900 if big else 0),a=.4)
        if s=='A': T(S,S.pl,x,.95,bus='lead',cut=6000); T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.1,'mar'),x,.6,log=False)
        if s=='B': T(S,S.fl,x,.85); ans(S,lambda b,k,m,d,v:S.mal(b,k,m,v,-.3,'mar'),x,.55,71)
        if s=='A2': T(S,S.pl,x,.9,bus='lead',cut=7000,ln=emb(x)); T(S,S.fl,x,.6,log=False); S.strn(b,0,16,gt(S,'s',x.c,67,79),.4)
        if s=='br': T(S,S.fl,x,.9); S.strn(b,0,16,x.r+12,.5); S.strn(b,0,16,gt(S,'s',x.c,64,76),.5); S.k(b,0,.6); [S.sh(b,k,.4) for k in range(0,16,4)]; S.roll(b,0,16,.15+.1*x.i,.25+.13*x.i,(4,4,2,1)[x.i]); 
        if big: T(S,S.ld,x,.75,br=.6,ln=emb(x)); T(S,S.pl,x,.7,12,bus='lead',log=False); [S.wall(b,k,d,x.c,.6,5500,low=False) for k,d in((0,3),(3,3),(6,4),(10,6))]; ans(S,S.chop,x,.6,67); S.strn(b,0,16,gt(S,'s',x.c,71,83),.5)
        if s=='C2': T(S,S.fl,x,.7,log=False)
        if x.last and s not in('in','out'): S.fill(b,1,.6)
        if s=='out': T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.1,'mar'),x,.8)
        if x.first: S.cr(b,.35)
    S.rise(28,32,.4); n=S.N; t=np.arange(n)/SR; S.B['fx']+=(filt(S.r.standard_normal((n,2)),'low',1800)*(np.maximum(0,np.sin(2*np.pi*t/(8*16*S.six)))**3)[:,None]*.12).astype(np.float32)
    return S,dict(G=dict(gtr=-22,wall=-25,pad=-27,lead=-19),lufs=-11.5,duck=.5,rel=.19,wet=.35,T=2.,echo=.3)
def bazaar():
    S,xs=new('bazaar',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('A2',0,8,0),('br',1,4,0),('C',1,8,0),('C2',0,8,0),('out',0,4,0)),'pop',1.3)
    M=lambda p,kd='mar':(lambda b,k,m,d,v:S.mal(b,k,m,v,p,kd))
    for x in xs:
        b=x.b;s=x.sec;big=s in('C','C2')
        [S.tom(b,k,f,v,p) for k,f,v,p in((0,130,.8,-.3),(3,260,.45,.3),(4,320,.6,.35),(6,190,.5,-.1),(7,260,.4,.3),(8,130,.7,-.3),(10,190,.55,-.1),(11,260,.4,.3),(12,320,.65,.35),(14,190,.45,-.1),(15,260,.35,.3))]; [S.sh(b,k,.5 if k%4==0 else .3) for k in range(16)]
        if s!='in' or x.i>1: [S.cl(b,k,.55) for k in(4,12)]; P(S.k,b,'x.....x...x.....' if not big else 'x...x...x...x...',.9)
        s!='in' and [S.rim(b,k,.45) for k in((0,3,6,10,12) if x.i%2==0 else (2,4,8,11,14))]
        for k,o,d in((0,0,3),(3,0,2),(6,7,2),(8,0,2),(11,0,2),(14,None,2)):
            if s!='in' or x.i>1: S.cb(b,k,x.nx.r-2 if o is None else rt(x,k)+o,d,.85)
        arp(S,M(-.35),x,[0,2,1,3,None,2,1,None],60,.55)
        for k,u in((2,0),(3,1),(6,0),(10,0),(11,1),(14,0)): s!='in' and S.strum(S.ny,b,k,vo(ch(x,k),57),1.2,.4,up=u,sp=.007,pan=.4)
        if s=='A': T(S,M(.1),x,1.); T(S,M(.1),x,.45,12,log=False)
        if s=='B': T(S,S.fl,x,.9); T(S,M(.15),x,.5,-12,log=False)
        if s=='A2': T(S,S.sax,x,.85,-12); T(S,M(.1),x,.7,12,ln=emb(x),log=False); 
        if s=='br': T(S,S.ny,x,1.,pan=0.); S.strn(b,0,16,gt(S,'c',x.c,48,58),.5); x.last and S.fill(b,2)
        if big: T(S,S.fl,x,.85,ln=emb(x)); T(S,M(.1),x,.8,log=False); T(S,S.tpt,x,.5,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],log=False); S.strn(b,0,16,gt(S,'v',x.c,67,79),.5); [S.h(b,k,.4) for k in range(0,16,2)]; [S.brs(b,k,1.5,vo(ch(x,k),53)[:3],.5) for k in(0,6)]
        if s=='C2': T(S,S.sax,x,.6,-12,log=False)
        if s=='out': T(S,M(.1),x,.9)
        if s not in('in','br') and x.i%4==3: [S.tom(b,k,260-(k-12)*30,.8,(k-13.5)*.25) for k in(12,13,14,15)]
        if x.first and s!='in': S.cr(b,.35)
    return S,dict(G=dict(perc=-18,keys=-18,gtr=-25,wind=-18,bass=-19,brass=-26,str=-25),lufs=-12,air=1.5,duck=.15,wet=.22,T=1.1,echo=.08)
def wheat():
    S,xs=new('wheat',std(('in',0,4,0),('A',0,8,0),('B',1,8,0),('A2',0,8,0),('br',1,8,0),('C',1,8,2),('C2',0,8,2),('out',0,4,2)),'lofi',1.3)
    for x in xs:
        b=x.b;s=x.sec;big=s in('C','C2'); fid=S.vln
        ar=[0,2,3,4,3,2]
        for k in range(0,12,1 if s in('A2','C','C2') else 2): S.ag(b,k,vo(x.c,50,6)[ar[(k//(1 if s in('A2','C','C2') else 2))%6]] if k else x.r+(12 if x.r<40 else 0),3,.6 if k%6==0 else .42)
        if s not in('in','br'): [S.strum(S.ag,b,k,vo(x.c,55,4),2.5,v,up=u,sp=.01,pan=.5) for k,v,u in((0,.5,0),(4,.35,1),(6,.45,0),(8,.3,1),(10,.35,1))]
        if s!='in' or x.i>1: S.cb(b,0,x.r,5,.9); S.cb(b,6,x.r+7,4,.7); 
        if s!='br': S.k(b,0,.95); (s!='in' or x.i>1) and S.rim(b,6,.5); [S.sh(b,k,.5 if k%6==0 else .32) for k in range(0,12,2)]
        if s not in('in','br','out'): S.cl(b,6,.6); S.sn(b,6,.5); S.k(b,10 if x.i%2 else 4,.5); x.last and [S.tom(b,k,220-k*9,.7,(k-9)*.12) for k in(6,8,9,10,11)]
        if big: [S.h(b,k,.4) for k in range(0,12,2)]; S.taiko(b,0,.7); S.taiko(b,6,.4)
        if s=='A': T(S,S.fl,x,.8); 
        if s=='B': T(S,fid,x,.85); x.i%2 and [S.hrp(b,k,vo(x.c,67,6)[j],.45) for j,k in enumerate((1,3,5,7,9,11))]
        if s=='A2': T(S,S.fl,x,.8,ln=emb(x)); T(S,S.vln,x,.5,ln=[(k,low(m,x.c),d) for k,m,d in x.m],log=False)
        if s=='br': T(S,S.ag,x,.95,pan=0.); S.strn(b,0,12,gt(S,'c',x.c,48,57),.5); S.strn(b,0,12,gt(S,'v',x.c,62,74),.4); [S.sh(b,k,.3) for k in(0,6)]; x.i>3 and S.k(b,0,.6); x.last and S.roll(b,4,12,.2,.6)
        if big: T(S,fid,x,.9,ln=emb(x)); T(S,S.fl,x,.75,log=False); T(S,fid,x,.55,ln=[(k,low(m,x.c),d) for k,m,d in x.m],log=False); S.strn(b,0,12,gt(S,'c',x.c,50,60),.6); [S.pno(b,k,m,5,.5) for k in(0,6) for m in vo(x.c,57)]
        if s=='C2': S.brs(b,0,11,vo(x.c,50)[:3],.5)
        if s=='out': T(S,S.fl,x,.7)
        if x.first and s!='in': S.cr(b,.3)
    return S,dict(G=dict(solo=-18,gtr=-19,wind=-18,str=-20,keys=-27,brass=-28,perc=-23,snare=-23,kick=-16),lufs=-12,air=1.,wet=.28,T=1.5,echo=0,ottd=.07)
def orbit():
    S,xs=new('orbit',std(('in',0,2,0),('A',0,8,0),('B',1,8,0),('C',0,8,0),('out',1,2,0)),'lofi',1.)
    for x in xs:
        b=x.b;s=x.sec
        S.k(b,0,.8); S.k(b,2,.4); S.k(b,8,.65) # 心跳
        S.pad(b,0,16,vo(x.c,54),.7,1300 if s!='C' else 2600,a=1.2); S.sub(b,0,x.r,15.5,.7)
        arp(S,S.pl,x,[0,2,4,1,3,5,2,4],66,.45 if s in('in','out') else .55,2 if s in('in','A','out') else 1,cut=2200 if s!='C' else 4500)
        [S.sh(b,k,.35 if k%4==0 else .2) for k in range(0,16,2)]
        V=lambda p,kd:(lambda b,k,m,d,v:S.mal(b,k,m,v,p,kd))
        if s=='A': T(S,V(.1,'vib'),x,.85); S.strn(b,0,16,gt(S,'c',x.c,48,57),.4) if x.i>3 else None
        if s=='B': T(S,S.fl,x,.75,-12); T(S,V(.2,'box'),x,.5,log=False); S.strn(b,0,16,gt(S,'c',x.c,48,57),.55); [S.hrp(b,k,vo(x.c,64,8)[j],.45,-.3) for j,k in enumerate((8,9,10,11,12,13)) if x.i%2]
        if s in('B','C'): [S.rim(b,k,.35) for k in(4,12)]; [S.h(b,k,.28) for k in range(0,16,2)]
        if s=='C': T(S,S.soft,x,.8,cut=3000); T(S,V(.1,'vib'),x,.8,log=False); m=gt(S,'v',x.c,68,80); S.strn(b,0,16,m,.6); S.strn(b,0,16,low(m,x.c),.5); S.strn(b,0,16,gt(S,'c',x.c,48,57),.6); S.gh(b,4,.7);S.gh(b,12,.7); S.k(b,10,.4); S.brs(b,0,15,vo(x.c,52)[:3],.4); [S.hrp(b,k,vo(x.c,64,8)[j],.4,.3) for j,k in enumerate((2,3,4,5,6,7)) if x.i%2]
        if s=='out': T(S,V(0,'box'),x,.7)
        if x.first: S.cr(b,.2); S.rev(b,.3)
    S.rise(16,18,.25)
    return S,dict(G=dict(pad=-21,arp=-24,sub=-22,kick=-19,keys=-19,str=-22,hat=-34,perc=-29),lufs=-14,wet=.5,T=3.4,duck=.2,rel=.3,echo=.4,ottd=.05)
# ───────────────────────── Boss 9 首 ─────────────────────────
def bk(S,x,v=0): # 碎拍
    b=x.b; p=[('x.x.......xx....','....x..-.-..x..-'),('x.x...x...x.....','....x..-.-..x.--'),('x..x..x...xx....','....x..-.-....x-'),('x.x...x..xx.....','.-..x-.-.-..x.xx')][(x.i+v)%4]; P(S.k,b,p[0]); 
    for k,c in enumerate(p[1]): c=='x' and S.sn(b,k); c=='-' and S.gh(b,k,.38)
    [S.h(b,k,.5 if k%4==0 else .33) for k in range(0,x.St,1 if v else 2)]; [S.rd(b,k,.35) for k in range(0,x.St,4)]
def boss_drop(S,x,n=1.): x.first and (S.cr(x.b,.55),S.imp(x.b,.7))
def ext(id,tr,intro=8): # 長版：外層→間奏→第一次高潮→獨奏→半速→第二次堆疊→升調大高潮→尾奏
    if len(D[id]['parts'])==6: return std(('in',0,intro,0),('A',0,8,0),('B',1,8,0),('C',2,8,0),('B2',1,8,0),('br',3,8,0),('up',3,8,0),('D',4,8,0),('E',5,8,0),('C2~sl',2,8,0),('C2~sl',4,8,0),('br~ht',4,8,0),('br',0,8,0),('up',2,8,0),('D',4,8,tr),('E',5,8,tr),('D2~sl',2,8,tr),('D2',4,8,tr),('out',0,8,tr))
    return std(('in',0,intro,0),('A',0,8,0),('B',1,8,0),('A2',0,8,0),('B2',1,8,0),('br',0,8,0),('up',1,8,0),('C',1,8,0),('C2',0,8,0),('A2~sl',0,8,0),('B2~sl',1,8,0),('br~ht',1,8,0),('br',1,8,0),('up',0,8,0),('C',1,8,tr),('C2',0,8,tr),('C2~sl',1,8,tr),('C3',1,8,tr),('out',0,8,tr))
def bf(id,a=0,b=1,tr=1): # Boss 段落：前奏、外層兩段、間奏、最後一層、過門、核心
    six=len(D[id]['parts'])==6
    if six: return std(('in',0,8,0),('A',0,8,0),('B',1,8,0),('C',2,8,0),('br',3,8,0),('B2',1,8,0),('C2',2,8,0),('up',3,8,0),('D',4,8,0),('E',5,8,0),('D2',4,8,0),('out',0,4,0))
    return std(('in',0,8,0),('A',0,8,0),('B',1,8,0),('br',0,8,0),('A2',0,8,0),('B2',1,8,0),('up',1,8,0),('C',1,8,tr),('C2',0,8,tr),('C3',1,8,tr),('out',0,4,tr))
def bosss():
    S,xs=new('boss',ext('boss',2),'dnb')
    fid=S.vln
    for x in xs:
        b=x.b;s=x.sec;big=s[0]=='C'; mid=s in('A2','B2')
        pt=[0,2,1,2,3,2,1,2]; [S.spc(b,k,vo(ch(x,k),50,5)[pt[k%8]],.75 if k%4==0 else .5) for k in range(0,16,1 if s not in('in','br') else 2)]
        if s in('in','br','out'): [S.taiko(b,k,v,58) for k,v in((0,1.),(4,.55),(8,.8),(12,.55))+(((14,.5),(15,.6)) if x.i%2 else ())]; [S.h(b,k,.35) for k in(0,4,8,12)]
        if s in('A','B') or mid or big:
            (bk(S,x) if s in('A','B') else bk(S,x,1)); [S.taiko(b,k,.6,58) for k in((0,6,12) if x.i%2 else (0,))]
            r=rt(x,0); r=r+12 if r<36 else r
            ks=(0,1,2,4,6,7,8,10,12,13,14) if not big else tuple(range(0,16,1)) if x.i%4==3 else (0,1,2,3,4,6,7,8,9,10,12,14)
            for k in ks: [S.eg(b,k,q,.8 if k%4 else 1.6,.8,pan=p,dist=1.8) for q,p in((r,-.7),(r+7,-.7),(r,.7),(r+7,.7))]
            [S.fmb(b,k,rt(x,k),1.8,.8) for k in range(0,16,2)]
            x.i%4==3 and S.fill(b,2 if x.last else 0)
        S.brs(b,0,14 if s!='B' else 6,vo(x.c,48)[:3],.75 if big or s=='B2' else .5) if s not in('A',) else None
        if s=='in': x.i>3 and T(S,fid,x,.6,-12)
        if s=='A': T(S,S.ld,x,.8,br=.7); T(S,fid,x,.7,log=False)
        if s=='B': T(S,fid,x,.9,ln=emb(x)); T(S,S.tpt,x,.7,0,log=False); T(S,S.ld,x,.5,octv=False,log=False)
        if s=='br': T(S,S.vln,x,.9,-12); S.strn(b,0,16,gt(S,'v',x.c,69,81),.5); S.org(b,0,x.r+12,16,.4); [S.org(b,0,m,16,.25) for m in vo(x.c,57)]
        if mid: T(S,S.ld,x,.95,ln=emb(x)); T(S,fid,x,.7,log=False); arp(S,S.hpc,x,[0,2,1,3],69,.35,log=False) if False else arp(S,S.pl,x,[0,2,1,3],69,.45)
        if s=='up': T(S,S.tpt,x,.8,0); S.k(b,0);S.k(b,8); [S.org(b,0,m,16,.35) for m in [x.r]+vo(x.c,57)]; build(S,x); [S.taiko(b,k,.7,58) for k in(0,4,8,12)]
        if big: T(S,S.ld,x,1.,ln=emb(x,2)); T(S,fid,x,.8,12 if s=='C3' else 0,log=False); T(S,S.ld,x,.5,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False); S.wall(b,0,15,x.c,.6,7000); arp(S,S.pl,x,[4,2,5,3],69,.5)
        if s=='C3': [S.org(b,0,m,16,.4) for m in vo(x.c,57)]
        if x.v=='sl': T(S,S.eg,x,1.,-12,dist=1.5,pan=0.,log=False)
        if x.v=='ht': half_time(S,x); T(S,S.ld,x,.8,br=.8,log=False)
        x.first and s not in('in',) and boss_drop(S,x)
    return S,dict(G=dict(str=-20,gtr=-20,brass=-22,wall=-24,perc=-21,pad=-27,lead=-16.5,solo=-19),lufs=-11.0,duck=.4,rel=.12,wet=.28,T=1.6,echo=.12)
def whitenight():
    S,xs=new('whitenight',ext('whitenight',1,4),'dnb'); fid=S.vln
    for x in xs:
        b=x.b;s=x.sec;big=s[0]=='C'
        c=vo(x.c,64,9); pt=[0,1,2,3,4,5,4,3,2,3,4,5,6,5,4,2] if x.i%2==0 else [6,5,4,3,5,4,3,2,4,3,2,1,3,2,1,0]
        if s in('A','B','A2','B2') or big: [S.pno(b,k,vo(ch(x,k),64,9)[pt[k]],1,.62 if k%4==0 else .42,pan=(k%8-4)*.06) for k in range(16)]
        else: [S.pno(b,k,vo(ch(x,k),x.r+12,7)[[0,2,3,4,5,4,3,2][k//2]],3,.6) for k in range(0,16,2)]
        S.pno(b,0,x.r,8,.75); S.pno(b,0,x.r-12 if x.r>38 else x.r,8,.6); S.pno(b,8,rt(x,8),6,.6)
        if s=='in': [S.k(b,k,.95) for k in(0,4,8,12)]; [S.h(b,k,.5) for k in range(0,16,2)]; [S.rd(b,k,.35) for k in(0,4,8,12)]; [S.pno(b,k,vo(ch(x,k),64,9)[pt[k]],1,.5 if k%4==0 else .32,bus='keys') for k in range(16)]; T(S,S.pno,x,1.25); T(S,S.pno,x,.95,12,log=False); S.strn(b,0,16,gt(S,'v',x.c,68,80),.6); x.i>1 and [S.gh(b,k,.4) for k in(2,6,7,10,14,15)]; x.i>1 and [S.sn(b,k,.6) for k in(4,12)]; S.sub(b,0,x.r,15,.6); x.i==0 and S.cr(b,.5); x.last and S.roll(b,8,16,.4,1.); x.i==2 and S.rise(b,b+2,.4)
        if s in('A','B','A2','B2') or big:
            bk(S,x,1 if s!='A' else 0); big and [S.k(b,k,.9) for k in(0,4,8,12)]; S.reese(b,0,rt(x,0),8 if x.h else 15.6,.8,350,1500 if not big else 2400); x.h and S.reese(b,8,rt(x,8),7.6,.8); x.i%4==3 and S.fill(b,1 if not x.last else 2)
            S.strn(b,0,8 if x.h else 16,gt(S,'c',x.c,49,60),.55)
        if s=='A': T(S,S.pno,x,1.,0); T(S,S.pno,x,.7,12,log=False); T(S,fid,x,.4,log=False)
        if s=='B': T(S,fid,x,.95); T(S,S.ld,x,.65,octv=False,log=False,br=.7)
        if s in('A2','B2'): T(S,S.ld,x,.9,ln=emb(x)); T(S,fid,x,.75,log=False); T(S,S.pno,x,.8,log=False)
        if s=='br': T(S,S.fl,x,.8,0); S.strn(b,0,16,gt(S,'v',x.c,64,76),.5); S.strn(b,0,16,gt(S,'c',x.c,49,57),.5); S.k(b,0,.6); [S.h(b,k,.35) for k in(0,4,8,12)]
        if s=='up': T(S,fid,x,1.); T(S,S.soft,x,.8,cut=4500,log=False); S.strn(b,0,16,gt(S,'c',x.c,49,57),.6); [S.k(b,k,.7) for k in(0,8)]; build(S,x); [S.h(b,k,.4) for k in(0,4,8,12)]
        if big: T(S,S.ld,x,1.,ln=emb(x,2)); T(S,fid,x,.8,log=False); T(S,S.pno,x,.9,12 if s!='C2' else 0,log=False); T(S,S.ld,x,.5,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False); S.wall(b,0,8 if x.h else 15,x.c,.55,7000,low=False); S.brs(b,0,14,vo(x.c,50)[:3],.5) if s=='C3' else None
        if s=='out': T(S,S.pno,x,.9); [S.h(b,k,.4) for k in(0,4,8,12)]; S.k(b,0,.7)
        if x.v=='sl': T(S,S.pno,x,1.1,log=False); T(S,S.pno,x,.7,-12,log=False)
        if x.v=='ht': half_time(S,x); T(S,S.ld,x,.8,br=.8,log=False)
        x.first and s!='in' and boss_drop(S,x)
    return S,dict(G=dict(keys=-16.5,str=-21,wall=-27,lead=-16.5,solo=-16),lufs=-11.0,duck=.4,rel=.12,wet=.32,T=2.,echo=.12)
def overload():
    S,xs=new('overload',ext('overload',2),'chip')
    S.kit=dict(KITS['dnb'],k=kick(50,240,.5,.1,2.6,.22))
    for x in xs:
        b=x.b;s=x.sec;big=s[0]=='C';on=s in('A','B','A2','B2') or big
        arp(S,S.chip,x,[0,1,2,3,4,3,2,1],65,.5,1,1,bus='arp',vib=False,duty=.125,pan=-.25 if x.i%2 else .25)
        if s!='br': [S.k(b,k) for k in(0,4,8,12)]
        if s=='in': [S.oh(b,k,.22) for k in(2,6,10,14)]; T(S,S.chip,x,.8,duty=.5) if x.i>3 else None; [S.tri(b,k,rt(x,k),1.6,.8) for k in(2,6,10,14)]; x.i>3 and [S.cl(b,k,.5) for k in(4,12)]; x.last and S.roll(b,8,16,.4,.9)
        if on:
            [S.fmb(b,k,rt(x,k)+(12 if k%8==6 else 0),1.7,1.,cut=3200) for k in(2,6,10,14)]; [S.fmb(b,k,rt(x,k),.8,.5) for k in(3,7,11,15)]
            [S.oh(b,k,.5) for k in(2,6,10,14)]; [S.h(b,k,.35) for k in range(16)]; [(S.sn(b,k,.8),S.cl(b,k,.5)) for k in(4,12)]; big and P(S.gh,b,'.......-.-.-..--'); x.i%4==3 and (S.roll(b,8,16,.4,1.) if x.last else S.fill(b,1))
        if s=='A': T(S,S.chip,x,.95); T(S,S.ld,x,.6,octv=False,log=False)
        if s=='B': T(S,S.chop,x,.95,-12 if x.i<4 else 0); T(S,S.ld,x,.7,log=False,br=.8); [S.wall(b,k,d,x.c,.8,9000) for k,d in((0,3),(3,3),(6,4),(10,6))]
        if s in('A2','B2'): T(S,S.ld,x,.95,ln=emb(x)); T(S,S.chip,x,.6,12,log=False,cap=2); [S.wall(b,k,d,x.c,.8,9000) for k,d in((0,3),(3,3),(6,2),(8,3),(11,3),(14,2))]
        if s=='br': [S.pno(b,k,m,d,.65) for k,d in((0,3),(3,3),(6,4),(10,6)) for m in [x.r]+vo(x.c,57)]; T(S,S.chop,x,.9); S.pad(b,0,16,vo(x.c,57),.5); S.k(b,0,.7); S.cl(b,8,.5); [S.h(b,k,.4) for k in range(0,16,4)]
        if s=='up': T(S,S.chip,x,.8,duty=.5); S.pad(b,0,16,vo(x.c,57),.6,3000); build(S,x); S.fmb(b,0,x.r,14,.6)
        if big: T(S,S.ld,x,1.,ln=emb(x,2)); T(S,S.chip,x,.7,log=False,ln=emb(x,2)); T(S,S.ld,x,.55,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False); [S.wall(b,k,d,x.c,1.,11000) for k,d in((0,3),(3,3),(6,2),(8,3),(11,3),(14,2))]; ans(S,S.chop,x,.8,68); s=='C3' and T(S,S.chop,x,.6,log=False)
        if s=='out': T(S,S.chip,x,.9); [S.tri(b,k,rt(x,k),1.6,.8) for k in(2,6,10,14)]; [S.oh(b,k,.4) for k in(2,6,10,14)]
        if x.v=='sl': T(S,S.chip,x,1.,log=False)
        if x.v=='ht': half_time(S,x); T(S,S.ld,x,.8,br=.8,log=False)
        x.first and s!='in' and boss_drop(S,x)
    return S,dict(G=dict(arp=-27,wall=-23,lead=-18,chop=-23),lufs=-11.0,duck=.55,rel=.13,wet=.25,T=1.5,echo=.15)
def lantern():
    S,xs=new('lantern',ext('lantern',2),'dnb'); fid=S.vln
    for x in xs:
        b=x.b;s=x.sec;big=s[0]=='C';on=s in('A','B','A2','B2') or big; c=vo(x.c,62,7)
        [S.koto(b,k,vo(ch(x,k),62,7)[[0,1,3,2,4,2,3,1][k%8]],2,.6 if k%4==0 else .4,-.35) for k in range(0,16,2 if s in('in','br','A') else 1)]
        tk=((0,1.,58),(3,.6,58),(4,.5,95),(6,.8,58),(8,.9,58),(10,.5,95),(11,.6,95),(12,.8,58),(14,.5,95),(15,.6,95)) if x.i%2 else ((0,1.,58),(4,.6,95),(6,.7,58),(8,.9,58),(12,.7,95),(14,.6,58)); 
        [S.taiko(b,k,v*(.75 if on else 1.),f,(-.25 if f<70 else .3)) for k,v,f in tk]
        if s in('in','br'): [S.rim(b,k,.6) for k in(0,4,8,12)]
        if s=='in': x.i>3 and T(S,S.fl,x,.8); S.sub(b,0,x.r,14,.5)
        if on:
            (bk(S,x,0) if s in('A','B') else ([S.k(b,k) for k in(0,4,8,12)],[S.sn(b,k) for k in(4,12)],P(S.gh,b,'.......-.-.....-'),[S.oh(b,k,.45) for k in(2,6,10,14)],[S.h(b,k,.35) for k in range(16)])); [S.fmb(b,k,rt(x,k),1.7,.9) for k in((2,6,10,14) if s not in('A','B') else (0,3,6,8,11,14))]; x.i%4==3 and [S.taiko(b,k,.6+.05*(k-8),95 if k%2 else 58,(k-12)*.08) for k in range(8,16)]
        if s=='A': T(S,S.koto,x,1.,pan=.1); T(S,S.koto,x,.6,-12,pan=.1,log=False); T(S,S.ld,x,.5,octv=False,log=False,br=.6)
        if s=='B': T(S,S.fl,x,1.); T(S,S.koto,x,.7,log=False,pan=.2); T(S,S.ld,x,.45,-12,octv=False,log=False,br=.6)
        if s in('A2','B2'): T(S,S.ld,x,.9,ln=emb(x)); T(S,S.koto,x,.9,log=False,ln=emb(x,2),pan=.15); T(S,fid,x,.6,log=False); S.wall(b,0,15,x.c,.45,6000,low=False)
        if s=='br': T(S,S.fl,x,.9); S.strn(b,0,16,gt(S,'c',x.c,48,57),.5); S.pad(b,0,16,vo(x.c,57),.5)
        if s=='up': T(S,S.koto,x,1.,pan=0.); T(S,S.koto,x,.6,12,pan=0.,log=False); S.strn(b,0,16,gt(S,'c',x.c,48,57),.6); S.strn(b,0,16,gt(S,'v',x.c,67,79),.6); [S.k(b,k,.8) for k in(0,8)]; build(S,x)
        if big: T(S,S.ld,x,1.,ln=emb(x,2)); T(S,S.koto,x,.95,log=False,ln=emb(x,2),pan=.15); T(S,S.fl,x,.8,log=False); T(S,fid,x,.75,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],log=False); [S.wall(b,k,d,x.c,.8,8500) for k,d in((0,6),(6,4),(10,6))]
        if s=='out': T(S,S.koto,x,1.,pan=0.)
        if x.v=='sl': T(S,S.koto,x,1.1,pan=0.,log=False)
        if x.v=='ht': half_time(S,x); T(S,S.ld,x,.8,br=.8,log=False)
        x.first and s!='in' and boss_drop(S,x)
    return S,dict(G=dict(gtr=-18.5,wind=-19,perc=-19,wall=-24,lead=-19,str=-24),lufs=-11.0,duck=.4,rel=.13,wet=.3,T=1.8,echo=.12)
def abyss():
    S,xs=new('abyss',ext('abyss',1),'dnb')
    for x in xs:
        b=x.b;s=x.sec;big=s[0]=='C';on=s in('A','B','A2','B2') or big
        [S.rim(b,k,.5) for k in(0,4,8,12)] if s in('in','br','up') else None
        S.pad(b,0,16,vo(x.c,52),.6,900 if not big else 1800,a=.3)
        if s in('in','br'): S.reese(b,0,x.r,15.6,.6,150,350+100*x.i,16); S.k(b,0,.9); S.k(b,10,.6); [S.h(b,k,.4) for k in range(0,16,2)]; arp(S,S.pl,x,[0,None,None,2,None,None,1,None],64,.6,1,cut=2500); x.i>3 and S.gh(b,8,.8); x.last and S.fill(b,0)
        if on:
            if s in('A','A2') and x.i<8 and s=='A': P(S.k,b,'x.....x....x....'); S.sn(b,8); S.cl(b,8,.5); [S.h(b,k,.45 if k%2==0 else .3) for k in range(16)]; P(S.gh,b,'....-......-..-.')
            else: bk(S,x,1)
            seq=[((0,3,400,2600,3),(3,3,300,1800,3),(6,2,500,3200,2),(8,2,300,900,2),(10,4,400,3000,1.33),(14,2,600,3800,1)),((0,2,300,3000,2),(2,1,900,900,1),(3,3,400,2400,1.5),(6,4,300,2800,4),(10,2,900,3600,1),(12,4,300,3400,1))][x.i%2]
            [S.reese(b,k,rt(x,k)+(0 if q!=len(seq)-1 else (12 if x.i%4==3 else 0)),d*.92,1.,c0,c1,r) for q,(k,d,c0,c1,r) in enumerate(seq)]; x.i%4==3 and S.fill(b,2 if x.last else 1)
        if s=='in' and x.i>3: T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,0,'box'),x,.8)
        if s=='A': T(S,S.ld,x,.8,br=.6)
        if s=='B': T(S,S.ld,x,.85,br=.8); T(S,S.pno,x,.7,12,log=False); arp(S,S.pl,x,[0,2,1,3],67,.45)
        if s=='br': T(S,S.pno,x,.9); T(S,S.pno,x,.5,-12,log=False); S.strn(b,0,16,gt(S,'v',x.c,64,76),.5)
        if s in('A2','B2'): T(S,S.ld,x,.95,ln=emb(x)); T(S,S.chop,x,.7,-12,log=False); arp(S,S.pl,x,[0,2,1,3,4,2,3,1],67,.5)
        if s=='up': T(S,S.soft,x,.9,cut=3500); [S.k(b,k,.8) for k in(0,8)]; S.reese(b,0,x.r,15.6,.6,200,400+250*x.i,4); build(S,x)
        if big: T(S,S.ld,x,1.,ln=emb(x,2)); T(S,S.ld,x,.55,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False); arp(S,S.pl,x,[4,2,5,3,6,4,5,2],67,.55); T(S,S.pno,x,.7,log=False); S.wall(b,0,15,x.c,.5,6000,low=False); S.brs(b,0,14,vo(x.c,48)[:3],.6); s=='C3' and [S.k(b,k,.8) for k in(4,12)]
        if s=='out': T(S,S.pno,x,.8); S.reese(b,0,x.r,15.6,.6,150,600,8); S.k(b,0); S.sn(b,8,.8); [S.h(b,k,.4) for k in range(0,16,2)]
        if x.v=='sl': T(S,S.pl,x,1.,bus='lead',cut=9000,log=False)
        if x.v=='ht': half_time(S,x); T(S,S.ld,x,.8,br=.8,log=False)
        x.first and s!='in' and boss_drop(S,x)
    return S,dict(G=dict(bass=-15.5,wall=-26,pad=-29,brass=-25,lead=-17.3,keys=-21),lufs=-11.0,duck=.45,rel=.11,wet=.28,T=1.8,echo=.18)
def masquerade():
    S,xs=new('masquerade',(lambda f:f[:3]+[('A3',0,0,8,0),('B3',1,0,8,0)]+f[3:])(bf('masquerade',tr=1)),'dnb'); fid=S.vln
    for x in xs:
        b=x.b;s=x.sec;big=s[0]=='C';on=s in('A','B','A2','B2','A3','B3') or big
        c=vo(x.c,57,8)
        if s in('in','br','out'): S.hpc(b,0,x.r,4,.8); [S.hpc(b,k,m,2,.55) for k in(4,8) for m in c[:3]]; S.k(b,0,.8); [S.rim(b,k,.45) for k in(4,8)]; [S.h(b,k,.35) for k in(0,4,8)]
        else: [S.hpc(b,k,vo(x.c,69,8)[([0,1,2,3,4,3,2,1,2,3,4,5] if x.i%2==0 else [5,4,3,4,3,2,3,2,1,2,1,0])[k]],1.5,.5 if k%4==0 else .36,pan=.25) for k in range(12)]
        if on:
            hv=big or s in('A2','B2')
            P(S.k,b,'x.....x.....' if not hv else ('x...x...x...' if x.i%2==0 else 'x..x..x..x..')); [S.sn(b,k,v) for k,v in(((4,.6),(8,1.)) if not hv else ((4,.9),(8,1.)))]; P(S.gh,b,'..-..-....-.',.9); [S.h(b,k,.45 if k%4==0 else .3) for k in range(0,12,1 if hv else 2)]; [S.rd(b,k,.3) for k in(0,4,8)]
            [S.fmb(b,k,x.r+o,d,v) for k,o,d,v in((0,0,3.6,1.),(4,7,3,.7),(8,12,3,.7))]; [S.spc(b,k,m,.6) for k in(4,8,10) for m in vo(x.c,57)[:3]]; x.i%4==3 and (S.roll(b,6,12,.4,.9) if not x.last else [S.tom(b,k,250-k*12,.8,(k-9)*.15) for k in(4,6,7,8,9,10,11)])
        if s=='in': T(S,S.hpc,x,.95,0) if x.i>1 else None
        if s in('A','A3'): T(S,S.hpc,x,1.,ln=x.m if s=='A' else emb(x)); T(S,S.hpc,x,.7,-12,log=False); T(S,S.ld,x,.55,octv=False,log=False,br=.6)
        if s in('B','B3'): T(S,fid,x,.95); T(S,S.ld,x,.6,octv=False,log=False); [S.org(b,0,m,11.5,.4) for m in [x.r]+vo(x.c,57)]
        if s=='br': T(S,S.fl,x,.85,0); S.strn(b,0,12,gt(S,'c',x.c,48,57),.6); T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,.2,'box'),x,.5,log=False)
        if s in('A2','B2'): T(S,S.ld,x,.9,ln=emb(x)); T(S,fid,x,.75,log=False); [S.org(b,0,m,11.5,.45) for m in [x.r]+vo(x.c,57)]; T(S,S.hpc,x,.8,log=False)
        if s=='up': [S.org(b,0,m,12,.7) for m in [x.r]+vo(x.c,57)]; T(S,lambda b,k,m,d,v:S.org(b,k,m,d,v,bus='lead'),x,.9); S.k(b,0,.8);[S.h(b,k,.35) for k in(0,4,8)]; x.i>=4 and S.roll(b,0,12,.2+.12*(x.i-4),.35+.15*(x.i-4),(4,4,2,1)[x.i-4]); x.i==4 and S.rise(b,b+4)
        if big: T(S,S.ld,x,1.,ln=emb(x,2)); T(S,fid,x,.85,log=False); T(S,S.ld,x,.55,ln=[(k,low(m,x.c),d) for k,m,d in x.m],octv=False,log=False); [S.org(b,0,m,11.5,.5) for m in [x.r]+vo(x.c,57)]; [S.wall(b,k,d,x.c,.7,8000) for k,d in((0,4),(4,4),(8,4))]; S.brs(b,0,10,vo(x.c,48)[:3],.6)
        if s=='out': T(S,S.hpc,x,.9)
        x.first and s!='in' and boss_drop(S,x)
    return S,dict(G=dict(keys=-18.5,pad=-23,str=-21,wall=-25,lead=-16.5,solo=-18.5,brass=-26),lufs=-11.0,duck=.35,rel=.12,wet=.3,T=2.,echo=.1)
def stampede():
    S,xs=new('stampede',bf('stampede'),'dnb')
    for x in xs:
        b=x.b;s=x.sec;hard=s in('A','B','C','B2','C2','D','E','D2');cl=s in('D','E','D2')
        if s=='in': [S.k(b,k,.9) for k in(0,4,8,12)]; [S.oh(b,k,.22) for k in(2,6,10,14)]; [S.fmb(b,k,x.r,1.7,.9,sq=True) for k in(2,6,10,14)]; x.i>3 and T(S,S.pl,x,.8,bus='lead',cut=5000); x.i>3 and [S.cl(b,k,.5) for k in(4,12)]; x.last and S.roll(b,0,16,.3,.9,1)
        if hard:
            [S.k(b,k,1.,rt(x,k)) for k in(0,4,8,12)]; x.i%2 and S.k(b,14,.8,rt(x,14)); (cl and x.i%4==3) and [S.k(b,k,.8,x.r) for k in(13,15)]
            [S.fmb(b,k,rt(x,k),1.6,.75,sq=True) for k in(2,6,10,14)]; [S.oh(b,k,.45) for k in(2,6,10,14)]; [S.h(b,k,.3) for k in range(16)]; [(S.cl(b,k,.8),S.sn(b,k,.6)) for k in(4,12)]; x.last and S.roll(b,8,16,.4,1.)
        nl=x.m
        if s=='A': T(S,S.ld,x,.85,br=.8)
        if s=='B': T(S,S.pl,x,1.,bus='lead',cut=8000); T(S,S.ld,x,.55,-12,octv=False,log=False); arp(S,S.pl,x,[0,2,1,3],66,.45)
        if s in('C','C2'): T(S,S.ld,x,.95); S.wall(b,0,15,x.c,.7,8000); arp(S,S.pl,x,[4,2,3,1],66,.45)
        if s=='B2': T(S,S.ld,x,.9,ln=nl); T(S,S.chop,x,.6,-12,log=False); [S.wall(b,k,d,x.c,.6,7000) for k,d in((0,3),(3,3),(6,4),(10,6))]
        if s=='br': [S.pno(b,k,m,8,.7) for k in(0,8) for m in [x.r]+vo(x.c,57)]; T(S,S.pno,x,.95); T(S,S.pno,x,.55,12,log=False); S.strn(b,0,16,gt(S,'v',x.c,66,78),.6); S.strn(b,0,16,gt(S,'c',x.c,47,57),.6); [S.h(b,k,.4) for k in range(0,16,4)]; S.k(b,0,.6)
        if s=='up': T(S,S.ld,x,.75,br=.5); S.strn(b,0,16,gt(S,'v',x.c,66,78),.6); S.wall(b,0,16,x.c,.6,1500+900*x.i); [S.k(b,k,.8) for k in((0,8) if x.i<4 else (0,4,8,12))]; build(S,x)
        if cl: T(S,S.ld,x,1.,ln=nl if s!='D2' else emb(x,2)); T(S,S.ld,x,.55,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False); [S.wall(b,k,d,x.c,.9,10000) for k,d in((0,3),(3,3),(6,3),(9,3),(12,4))]; arp(S,S.pl,x,[4,2,5,3],66,.45); s!='D' and S.strn(b,0,16,gt(S,'t',x.c,78,90),.6); s=='D2' and S.brs(b,0,14,vo(x.c,50)[:3],.6)
        if s=='out': [S.k(b,k,1.,x.r) for k in(0,4,8,12)]; T(S,S.ld,x,.8); [S.oh(b,k,.45) for k in(2,6,10,14)]
        x.first and s!='in' and boss_drop(S,x)
    return S,dict(G=dict(kick=-12.5,bass=-21,sub=-26,lead=-17.5,wall=-23),lufs=-11.0,duck=.7,rel=.16,wet=.35,T=2.2,echo=.18)
def circuit():
    S,xs=new('circuit',ext('circuit',2),'dnb')
    for x in xs:
        b=x.b;s=x.sec;on=s in('A','B','C','B2','C2','D','E','D2');cl=s in('D','E','D2')
        arp(S,S.pl,x,[0,2,4,2,3,1,4,2],63,.5 if s!='br' else .4,1,cut=(1200+400*x.i) if s in('in','up') else 5000,pan=.2 if x.i%2 else -.2)
        if s=='in': S.k(b,0);S.k(b,8,.8); [S.h(b,k,.45) for k in range(0,16,2)]; [S.rim(b,k,.5) for k in(4,12)]; S.sub(b,0,x.r,15,.6); x.i>3 and T(S,S.soft,x,.7,cut=2500); x.last and S.fill(b,1)
        if on:
            bk(S,x,1 if s!='A' else 0); x.i%4==3 and S.fill(b,1 if not x.last else 2); cl and [S.oh(b,k,.35) for k in(2,6,10,14)]
            if s in('A','C','D'): S.reese(b,0,rt(x,0),9.5,.9,350,1600,8); S.reese(b,10,rt(x,10),5.6,.9,500,2600,3)
            else: [S.reese(b,k,rt(x,k)+o,d*.92,.95,400,2600,r) for k,d,o,r in((0,3,0,3),(3,3,0,3),(6,2,12,2),(8,3,0,1.5),(11,3,0,3),(14,2,0,1))]
        if s=='A': T(S,S.ld,x,.85,br=.7)
        if s=='B': T(S,S.pl,x,1.,bus='lead',cut=8000); T(S,S.chip,x,.5,log=False); 
        if s in('C','C2'): T(S,S.ld,x,.95); S.wall(b,0,15,x.c,.7,7500,low=False); T(S,S.ld,x,.5,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False)
        if s=='B2': T(S,S.ld,x,.9); T(S,S.pno,x,.7,log=False); S.wall(b,0,15,x.c,.5,5500,low=False)
        if s=='br': T(S,S.ep,x,.95); S.strum(S.ep,b,0,vo(x.c,55),15,.6); S.strn(b,0,16,gt(S,'v',x.c,63,75),.5); S.sub(b,0,x.r,15,.6); P(S.k,b,'x.........x.....',.8); S.rim(b,8,.6); [S.h(b,k,.4) for k in range(0,16,2)]
        if s=='up': T(S,S.ld,x,.75,br=.5); S.reese(b,0,x.r,15.6,.7,200,500+250*x.i,4); S.k(b,0);S.k(b,8); build(S,x)
        if cl: T(S,S.ld,x,1.,ln=x.m if s=='E' else emb(x,2 if s=='D2' else 1)); T(S,S.ld,x,.55,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False); [S.wall(b,k,d,x.c,.8,9500,low=False) for k,d in((0,6),(6,4),(10,6))]; T(S,S.pno,x,.7,log=False); S.strn(b,0,16,gt(S,'t',x.c,75,87),.6); s!='D' and [S.k(b,k,.7) for k in(4,12)]
        if s=='out': T(S,S.pl,x,.9,bus='lead'); S.reese(b,0,x.r,15.6,.7,300,900,8); S.k(b,0); S.sn(b,8,.8); [S.h(b,k,.4) for k in range(0,16,2)]; S.rim(b,4,.5)
        if x.v=='sl': T(S,S.pl,x,1.,bus='lead',cut=9000,log=False)
        if x.v=='ht': half_time(S,x); T(S,S.ld,x,.8,br=.8,log=False)
        x.first and s!='in' and boss_drop(S,x)
    return S,dict(G=dict(bass=-16.5,wall=-24,lead=-18),lufs=-11.0,duck=.45,rel=.11,wet=.28,T=1.8,echo=.18)
def comet():
    S,xs=new('comet',ext('comet',2),'edm')
    S.kit=dict(KITS['dnb'],k=kick(50,220,.5,.11,2.4,.24))
    for x in xs:
        b=x.b;s=x.sec;on=s in('A','B','C','B2','C2','D','E','D2');cl=s in('D','E','D2')
        if s=='in': [S.pno(b,k,m,d,.6) for k,d in((0,3),(3,3),(6,4),(10,6)) for m in [x.r]+vo(x.c,57)]; T(S,lambda b,k,m,d,v:S.mal(b,k,m,v,0,'box'),x,.8,12 if False else 0); [S.k(b,k,.8) for k in((0,8) if x.i<4 else (0,4,8,12))]; [S.h(b,k,.45) for k in range(0,16,4 if x.i<4 else 2)]; x.i>3 and [S.cl(b,k,.5) for k in(4,12)]; x.last and S.roll(b,8,16,.3,.9)
        if on:
            if s in('C','C2'): P(S.k,b,'x.....x...x.....'); S.sn(b,8); S.cl(b,8,.8); [S.h(b,k,.42 if k%2==0 else .28) for k in range(16)]
            else: [S.k(b,k) for k in(0,4,8,12)]; [S.oh(b,k,.45) for k in(2,6,10,14)]; [S.h(b,k,.33) for k in range(16)]; [(S.sn(b,k,.8),S.cl(b,k,.6)) for k in(4,12)]; P(S.gh,b,'.......-.-.....-',.8)
            x.i%4==3 and (S.roll(b,8,16,.4,1.) if x.last else S.fill(b,1))
        P1=((0,3),(3,3),(6,2),(8,3),(11,3),(14,2)); P2=((0,3),(3,3),(6,4),(10,6))
        if s=='A': T(S,S.chop,x,.9,0); T(S,S.ld,x,.6,octv=False,log=False,br=.7); [S.fmb(b,k,rt(x,k),1.7,.9) for k in(2,6,10,14)]; [S.pno(b,k,m,d*.9,.6) for k,d in P2 for m in vo(x.c,58)]
        if s=='B': T(S,S.pl,x,1.,bus='lead',cut=9000); T(S,S.chip,x,.4,log=False); [S.fmb(b,k,rt(x,k),1.7,.9) for k in(2,6,10,14)]; [S.wall(b,k,d*.85,x.c,.6,6000) for k,d in P2]
        if s in('C','C2'): T(S,S.ld,x,.95); [S.wall(b,k,d*.9,x.c,1.,11000) for k,d in P2]; [S.fmb(b,k,rt(x,k),d*.9,.9) for k,d in P2]; ans(S,S.chop,x,.8,65); arp(S,S.pl,x,[4,2,5,3],68,.4)
        if s=='B2': T(S,S.ld,x,.9); T(S,S.pno,x,.7,log=False); [S.fmb(b,k,rt(x,k),1.7,.9) for k in(2,6,10,14)]; [S.wall(b,k,d*.85,x.c,.8,8500) for k,d in P1]
        if s=='br': [S.pno(b,k,m,8,.65) for k in(0,8) for m in [x.r]+vo(x.c,57)]; T(S,S.pno,x,.95); T(S,S.pno,x,.55,12,log=False); S.strn(b,0,16,gt(S,'v',x.c,65,77),.6); S.strn(b,0,16,gt(S,'c',x.c,48,58),.5); [S.h(b,k,.4) for k in range(0,16,4)]; S.k(b,0,.6)
        if s=='up': T(S,S.chop,x,.9); S.wall(b,0,16,x.c,.6,1500+900*x.i); S.strn(b,0,16,gt(S,'v',x.c,65,77),.6); [S.k(b,k,.8) for k in((0,8) if x.i<4 else (0,4,8,12))]; build(S,x)
        if cl: T(S,S.ld,x,1.,ln=x.m if s=='E' else emb(x,2 if s=='D2' else 1)); T(S,S.ld,x,.55,ln=[(k,low(m,ch(x,k)),d) for k,m,d in x.m],octv=False,log=False); [S.wall(b,k,d*.9,x.c,1.,12000) for k,d in P1]; [S.fmb(b,k,rt(x,k),1.7,1.) for k in(2,6,10,14)]; T(S,S.pno,x,.7,12 if s=='D' else 0,log=False); S.strn(b,0,16,gt(S,'t',x.c,77,89),.6); s=='D2' and T(S,S.chop,x,.6,log=False)
        if s=='out': [S.k(b,k,.9) for k in(0,4,8,12)]; T(S,S.pl,x,.9,bus='lead'); [S.pno(b,k,m,d*.9,.6) for k,d in P2 for m in vo(x.c,58)]; [S.oh(b,k,.4) for k in(2,6,10,14)]; [S.fmb(b,k,rt(x,k),1.7,.8) for k in(2,6,10,14)]
        if x.v=='sl': T(S,S.pno,x,1.1,log=False); T(S,S.chip,x,.5,log=False)
        if x.v=='ht': half_time(S,x); T(S,S.ld,x,.8,br=.8,log=False)
        x.first and s!='in' and boss_drop(S,x)
    return S,dict(G=dict(lead=-18,wall=-21.5,keys=-20.5),lufs=-11.0,duck=.6,rel=.14,wet=.32,T=2.,echo=.18)
FN=dict(noon=noon,soda=soda,prism=prism,edge=edge,pixel=pixel,plane=plane,skyline=skyline,drive=drive,rain=rain,shore=shore,bazaar=bazaar,wheat=wheat,orbit=orbit,boss=bosss,whitenight=whitenight,overload=overload,lantern=lantern,abyss=abyss,masquerade=masquerade,stampede=stampede,circuit=circuit,comet=comet)
ARCHIVED={'masquerade','stampede'} # 玩家要求原曲就封存，預設不產生
def report(S,y):
    m=y.mean(1);sd=(y[:,0]-y[:,1])/2; r=lambda a:10*np.log10((a**2).mean()+1e-12); L=[]
    secs=[]; 
    for x in S.xs:
        if x.first: secs.append([x.lab,x.b,x.b+x.n])
    F=np.abs(np.fft.rfft(m[:len(m)//8192*8192].reshape(-1,8192)*np.hanning(8192),axis=1))**2; f=np.fft.rfftfreq(8192,1/SR); P_=F.sum(0); band=lambda a,z:10*np.log10(P_[(f>=a)&(f<z)].sum()/P_.sum())
    h=512; q=m[:len(m)//h*h].reshape(-1,h); sp=np.abs(np.fft.rfft(q*np.hanning(h),axis=1)); fl=np.maximum(0,np.diff(np.log1p(30*sp),axis=0)).sum(1); g=lambda b0,b1,o:np.mean([fl[max(0,int((S.at(b,k))/h)-2):int(S.at(b,k)/h)+2].max() for b in range(b0,b1) for k in range(o,S.st,4)])
    tp=np.abs(sg.resample_poly(y[:len(y)//2],4,1)).max()
    a,z=secs[0][1:]; print(f"{S.id:11s} 超標{S.over:4.1f}dB {S.bars*S.st*S.six:5.0f}s LUFS {LUFS(y):5.1f} TP {20*np.log10(tp):4.1f} 側/中 {r(sd)-r(m):5.1f} 低{band(20,120):5.1f} 中低{band(120,500):5.1f} 中{band(500,2000):5.1f} 中高{band(2000,6000):5.1f} 高{band(6000,16000):5.1f} 開頭拍/弱 {g(a,z,0):.0f}/{g(a,z,2):.0f} | "+' '.join(f"{n}{r(y[S.at(p):S.at(e)]):.0f}" for n,p,e in secs),flush=True)
def main(ids,out):
    import time,subprocess
    for id in ids:
        t=time.time(); S,k=FN[id](); dy={'in':.72,'br':.62,'up':.72,'out':.7,'A':.8,'B':.86,'A2':.88,'B2':.9} if k['lufs']>-12.1 else {'in':.8,'br':.78,'out':.72,'A':.9}; y=S.mix(k.pop('G',{}),au=[(x.b,x.b+x.n,(.92 if x.v=='ht' else dy.get(x.sec,1.))) for x in S.xs if x.first],**k); y=y[:min(len(y),S.at(S.bars)+int(2.5*SR))]; y=y*np.clip((len(y)-np.arange(len(y)))/(1.5*SR),0,1)[:,None]
        sf.write(f'{out}/{id}.wav',y,SR,subtype='PCM_16'); subprocess.run(['ffmpeg','-y','-v','error','-i',f'{out}/{id}.wav','-b:a','160k',f'{out}/{id}.mp3'],check=True); report(S,y)
        secs=[dict(name=x.lab,bar=x.b,time=round(S.at(x.b)/SR,4)) for x in S.xs if x.first]
        json.dump(dict(id=id,bpm=S.bpm,steps=S.st,swing=S.sw,bars=S.bars,end=round(S.at(S.bars)/SR,4),sections=secs,lead=[[round(i/SR,4),q[0],q[1],q[2]] for i,q in sorted(S.L.items())]),open(f'{out}/{id}.json','w'),ensure_ascii=False,separators=(',',':')); print('  秒',round(time.time()-t),len(S.L),'音',flush=True)
if __name__=='__main__': os.makedirs(HERE+'/out/rearrange',exist_ok=True); main(sys.argv[1:] or [i for i in FN if i not in ARCHIVED],HERE+'/out/rearrange')
