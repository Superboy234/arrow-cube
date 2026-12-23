# Boss 曲〈臨界〉：190 BPM、G 小調，最後升到降 B 小調。跑法與說明見 HANDOFF.md
import sys; from dsp import *
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'out',''); os.makedirs(OUT,exist_ok=True)
BPM=190; SX=60/BPM/4*SR; six=SX/SR; BARS=100; N=int((BARS*16)*SX+3.5*SR)
at=lambda b,s=0:int(round((b*16+s)*SX))
BUS={k:np.zeros((N,2)) for k in 'kick snare hat brk perc sub bass wall lead lead2 piano str brass arp chop fx'.split()}
def put(b,x,i,v=1.,pan=0.):
    if i<0: x=x[-i:]; i=0
    n=min(len(x),N-i)
    if n<=0: return
    g=np.array([min(1,1-pan),min(1,1+pan)])*v; BUS[b][i:i+n]+=x[:n]*g
CH=dict(Eb=([63,67,70,74],39),F=([60,65,69,72],41),Gm=([62,67,70,74],43),BbD=([62,65,70,74],38),Cm=([60,63,67,70],36),D7=([60,62,66,69],38),Ab=([60,63,68,72],44),Bb=([62,65,70,74],46),Dm=([62,65,69,72],38),GmBb=([62,67,70,74],46),EbG=([63,67,70,75],43),D4=([62,67,69,72],38))
SCALE=[7,9,10,0,2,3,5]
# ── 鼓組合成 ──
def mk_kick(root,d=.33,hard=1.):
    n=int(d*SR); t=np.arange(n)/SR; f=root+1500*np.exp(-t/.0035)+260*np.exp(-t/.022)+38*np.exp(-t/.075); x=np.sin(2*np.pi*np.cumsum(f)/SR)
    a=np.minimum(1,t/.0006)*(np.exp(-t/.45)); y=np.tanh(x*a*5*hard); y=peak(y,240,7,.9); y=peak(y,900,4,.8); y=np.tanh(y*2.2*hard+.12)-np.tanh(.12); y=filt(y,'low',7200); y=peak(y,420,-5,1.); y=peak(y,root*1.02,4,1.2)
    ck=filt(rng.standard_normal(n)*np.exp(-t/.0022),'high',2500)*.5; y=y+ck; y*=np.clip((d-t)/.03,0,1); return np.repeat((y/np.abs(y).max())[:,None],2,1)
def mk_punch(root,d=.2):
    n=int(d*SR); t=np.arange(n)/SR; f=root+900*np.exp(-t/.004)+120*np.exp(-t/.03); y=np.tanh(2.4*np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t/.09))+filt(rng.standard_normal(n)*np.exp(-t/.002),'high',3000)*.4; y*=np.clip((d-t)/.02,0,1); return np.repeat((y/np.abs(y).max())[:,None],2,1)
def mk_snare(tone=196,d=.24,nz=1.,dec=.075):
    n=int(d*SR); t=np.arange(n)/SR; b=np.sin(2*np.pi*np.cumsum(tone*(1+.9*np.exp(-t/.006)))/SR)*np.exp(-t/.05)+.6*np.sin(2*np.pi*np.cumsum(tone*1.72*(1+.5*np.exp(-t/.005)))/SR)*np.exp(-t/.032)
    w=rng.standard_normal((n,2)); w=.75*w.mean(1,keepdims=True)+.55*w; h=filt(filt(w,'high',1700),'low',11500)*np.exp(-t/dec)[:,None]; c=filt(w,'high',5500)*np.exp(-t/.007)[:,None]
    y=np.tanh((b[:,None]*1.15+h*.62*nz+c*.55)*1.9); y=peak(y,3400,3,1.); return y/np.abs(y).max()*np.clip((d-t)/.03,0,1)[:,None]
def mk_clap():
    n=int(.3*SR); t=np.arange(n)/SR; e=sum(np.where(t>=q,np.exp(-(t-q)/.006),0) for q in(0,.010,.021))+np.where(t>=.03,np.exp(-(t-.03)/.07),0); w=rng.standard_normal((n,2)); y=filt(filt(w,'high',900),'low',9000)*e[:,None]; y=np.tanh(y*1.3); return y/np.abs(y).max()
def metal(d,dec,hp,seed,bright=1.):
    n=int(d*SR); t=np.arange(n)/SR; r=np.random.default_rng(seed); y=np.zeros((n,2))
    for c in(0,1):
        for f in (2050,3040,3690,5220,5400,8000): y[:,c]+=sg.square(2*np.pi*f*(1+r.uniform(-.012,.012))*t+r.random()*6)
        y[:,c]=y[:,c]*.12+r.standard_normal(n)*.75*bright
    y=filt(y,'high',hp,4)*np.exp(-t/dec)[:,None]*np.clip((d-t)/.01,0,1)[:,None]; return y/np.abs(y).max()
K={r:mk_kick(hz(r)) for r in range(31,43)}; PUNCH=mk_punch(52); SN=[mk_snare(t) for t in(196,205,189)]; GH=[mk_snare(t,.12,.7,.03) for t in(215,230,205)]; CLAP=mk_clap(); HH=[metal(.07,.018,7800,s) for s in range(4)]; OH=[metal(.26,.10,7200,s+9) for s in range(2)]; RD=[metal(.5,.17,6200,s+20,.5) for s in range(2)]; CR=[metal(2.6,.75,4200,s+30) for s in range(3)]
KT=[]
def kick(b,s,root,v=1.):
    r=root
    while r<31: r+=12
    while r>42: r-=12
    i=at(b,s); put('kick',K[r],i,v); KT.append((i,v))
def punch(b,s,v=1.): i=at(b,s); put('kick',PUNCH,i,v*.9); KT.append((i,v*.7))
def snare(b,s,v=1.,k=0): put('snare',SN[k%3],at(b,s),v); 
def ghost(b,s,v=.3): put('brk',GH[rng.integers(3)],at(b,s),v,rng.uniform(-.15,.15))
def hat(b,s,v=.4,op=False): put('hat',(OH if op else HH)[rng.integers(2)],at(b,s)+int(rng.normal(0,40)),v*rng.uniform(.85,1.1),.25 if int(s)%4==2 else -.2)
def crash(b,s=0,v=.6,k=0): put('hat',CR[k%3],at(b,s),v)
def amen(b,var=0,v=1.):  # 程式化碎拍，四種切法
    P=[([0,2,10,11],[4,12],[7,9,15]),([0,2,10],[4,14],[7,9,11,12]),([0,3,8,10],[4,12],[2,6,7,9,14]),([0,2,6,10],[4,8,12,14],[7,9,11,13,15])][var%4]
    for s in P[0]: put('brk',PUNCH,at(b,s),.75*v)
    for s in P[1]: put('brk',SN[1],at(b,s),.7*v)
    for s in P[2]: ghost(b,s,.36*v)
    for s in range(0,16,2): put('brk',RD[s//2%2],at(b,s),(.34 if s%4 else .24)*v,.3)
def roll(b,s0,s1,v0,v1,div=1.):
    k=np.arange(s0,s1,div)
    for i,s in enumerate(k): u=(s-s0)/max(1e-9,s1-s0); x=SN[i%3]; put('snare',x[:int(SR*.14)],at(b,s),v0+(v1-v0)*u)
def tfill(b,s0=8,v=.8):
    for i,s in enumerate(np.arange(s0,16,4/3)): # 三連過門
        f=300*2**(-i/5); n=int(.17*SR); t=np.arange(n)/SR; y=np.tanh(1.8*np.sin(2*np.pi*np.cumsum(f*(1+.6*np.exp(-t/.02)))/SR)*np.exp(-t/.07)); put('perc',np.repeat(y[:,None],2,1),at(b,s),v*.6,-.5+i*.17); put('snare',SN[i%3],at(b,s),v*.55)
# ── 樂器 ──
LEAD=[]; HIT={}
def lead(b,mel,up=0,v=1.,octv=True,harm=None,bright=1.):
    for i,(s,m) in enumerate(mel):
        e=mel[i+1][0] if i+1<len(mel) else 16; m+=up; m-=12 if m>98 else 0; d=(e-s)*six*.93; p=at(b,s); LEAD.append((b*16+s,m,e-s))
        put('lead',saw7(m,d,v,.15,.8,.95,(15000*bright,7000*bright,.12),.9,glide=2**(-2/12) if d>.22 else 1.),p); put('lead',saw7(m-12,d,v*.55,.12,.7,.7,(9000*bright,3500*bright,.15)),p)
        n=int((d+.05)*SR); t=np.arange(n)/SR; vb=1+.004*np.sin(2*np.pi*5.8*t)*np.clip((t-.12)/.15,0,1); y=np.sign(np.sin(2*np.pi*np.cumsum(hz(m)*vb)/SR)-.35); y=filt(y,'low',7500)*np.minimum(1,t/.003)*np.clip((d+.05-t)/.05,0,1); put('lead2',np.repeat(y[:,None],2,1),p,.16*v)
        if octv: put('lead2',samp(PIANO,min(m,105),d+.15,.8*v),p,.55)
        if harm is not None:
            h=m-3
            while (h-up)%12 not in harm: h-=1
            put('lead',saw7(h,d,v*.5,.13,.7,1.,(10000,4500,.15)),p)
def wall(b,s,d,ch,up=0,v=1.,cut=9000,stab=False):
    c,_=CH[ch]; p=at(b,s); L=d*six*(.55 if stab else .96); r=np.random.default_rng(b*16+s)
    for j,m in enumerate(c+[c[0]+12] ): put('wall',saw7(m+up,L,v*.36,.17,.85,1.,(cut,cut*.45,.18),.75,.003,.05),p)
    put('wall',saw7(c[0]-12+up,L,v*.4,.1,.6,.5,(cut*.6,cut*.3,.2)),p)
def bass(b,s,d,m,v=1.,cut=2600,mode=0):
    while m>42+12*(d<=1 and s%4==3): m-=12
    while m<31: m+=12
    p=at(b,s); L=d*six*.9; n=int((L+.03)*SR); t=np.arange(n)/SR; e=np.minimum(1,t/.004)*np.clip((L+.03-t)/.03,0,1)
    put('sub',np.repeat((np.sin(2*np.pi*hz(m)*t)*e)[:,None],2,1),p,.9*v)
    f=hz(m); I=2.2*np.exp(-t/.09)+.8; mod=np.sin(2*np.pi*f*2*t+(np.sin(2*np.pi*f*3.01*t)*.7 if mode else 0)); y=np.sin(2*np.pi*f*t+I*mod)+.6*np.sin(2*np.pi*f*2.003*t+I*.8*np.sin(2*np.pi*f*t))
    x=saw7(m+12,L,1.,.2,.8,.8,(cut*2,cut,.08),1.3); y=np.tanh(y*2.2)*e; k=min(len(x),n); z=np.repeat(y[:k,None],2,1)*.42+x[:k]*.8; z=filt(np.tanh(z*1.9),'high',110); put('bass',z,p,.6*v)
def reese(b,d,m,v=1.,c0=500,c1=2200):
    while m>42: m-=12
    p=at(b); L=d*six; n=int(L*SR); t=np.arange(n)/SR; x=sum(saw7(m+12+q,L-.06,.6,.35,.9,1.,(9000,9000,1.)) for q in(0,-12)); k=min(n,len(x)); cu=c0+(c1-c0)*(.5-.5*np.cos(2*np.pi*t[:k]/(8*six))); y=np.stack([svf(x[:k,c].astype(np.float32),cu,1.6,0) for c in(0,1)],1); y=filt(np.tanh(y*2.4),'high',100); put('bass',y,p,.5*v); put('sub',np.repeat((np.sin(2*np.pi*hz(m)*t)*np.minimum(1,t/.01)*np.clip((L-t)/.04,0,1))[:,None],2,1),p,.8*v)
def run(b,ch,kind,up=0,v=.8,base=67,sc=None):
    c,_=CH[ch]; pc=sorted({z%12 for z in c}); 
    sp=pc if sc is None else sorted(SCALE); pool=[m for m in range(48,103) if m%12 in sp]; i0=min(range(len(pool)),key=lambda i:abs(pool[i]-base))
    Z={'roll':[0,1,2,3,1,2,3,4,2,3,4,5,3,4,5,6],'fall':[9,8,7,6,8,7,6,5,7,6,5,4,6,5,4,3],'wave':[0,2,4,6,7,6,4,2,1,3,5,7,8,7,5,3],'pedal':[7,0,6,0,5,0,6,0,7,1,8,1,7,1,6,1],'third':[0,2,1,3,2,4,3,5,4,6,5,7,6,8,7,9],'climb':[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],'dive':[13,12,11,10,11,10,9,8,9,8,7,6,7,6,5,4],'saw':[4,5,6,4,5,6,7,5,6,7,8,6,7,8,9,7]}[kind]
    for s,z in enumerate(Z):
        m=pool[min(len(pool)-1,i0+z)]+up; w=v*(1 if s%4==0 else .72)*rng.uniform(.93,1.05); put('piano',samp(PIANO,m,six*1.5,w,r=.16),at(b,s)+int(rng.normal(0,25)),1.,(m-78)/60)
        if s%4==0: put('piano',samp(PIANO,m-12,six*3,w*.7),at(b,s),1.,-.15)
def lh(b,ch,up=0,v=.8):
    _,r=CH[ch]
    for s,q in((0,0),(6,7),(8,12),(12,7)): put('piano',samp(PIANO,r+up-(0 if r<40 else 12)+q,six*5,v),at(b,s),1.,-.25)
def strings(b,s,d,m,v=.8,hi=True): put('str',samp(VLN if hi else CEL,m,d*six,v,a=.03,r=.22,skip=.12),at(b,s)-int(.03*SR),1.,.25 if hi else -.25)
def lag(bk,m,q=.4):  # 這個取樣要多久才響到四成，就提早多久下
    x=bk[min(bk,key=lambda z:abs(z-m))]; e=np.sqrt(np.maximum(0,sg.fftconvolve(x[:int(.4*SR)].mean(1)**2,np.ones(220)/220,'full')[:int(.4*SR)])); return min(int(.055*SR),int(np.argmax(e>e[:int(.3*SR)].max()*q)))
LAG={(id(b),k):lag(b,k) for b in (SPIC,SPIC2,TBN,HORN) for k in b}
early=lambda bk,m:LAG[id(bk),min(bk,key=lambda z:abs(z-m))]
def spic(b,s,m,v=.7): bk=SPIC if (int(s)//2)%2 else SPIC2; put('str',samp(bk,m,.25,v,r=.1),at(b,s)-early(bk,m),1.,-.3)
def horns(b,s,d,ms,v=.7):
    for m in ms: put('brass',samp(TBN if m<56 else HORN,m,d*six,v,a=.008,r=.14,skip=.05),at(b,s)-max(0,early(TBN if m<56 else HORN,m)-int(.05*SR*.6)),1.,(m-55)/40)
def arp(b,ch,up=0,v=1.,cut=5000,pat=(0,1,2,3,2,1,3,2)):
    c,_=CH[ch]
    for s in range(16):
        m=c[pat[s%8]]+12*(1+(s%8>3))+up; n=int(.11*SR); t=np.arange(n)/SR; f=hz(m); y=np.sign(np.sin(2*np.pi*f*t)-.5)*.5+np.sin(2*np.pi*f*t+3*np.exp(-t/.02)*np.sin(2*np.pi*f*4*t)); y=svf(y.astype(np.float32),np.full(n,float(cut)),1.2,0)*np.exp(-t/.045)*np.clip((.11-t)/.01,0,1); put('arp',np.repeat(y[:,None],2,1),at(b,s),.3*v*(1 if s%4==0 else .7),.7 if s%2 else -.7)
def chop(b,s,d,m,v=1.,vow=0):
    L=d*six*.9; x=saw7(m,L,1.,.05,.5,.3,(12000,12000,1.),glide=2**(-3/12)); F=[(780,1180,2650),(360,2250,3000),(480,900,2500)][vow]; y=sum(sg.sosfilt(sg.butter(2,[f*.88/(SR/2),f*1.12/(SR/2)],'band',output='sos'),x,axis=0)*g for f,g in zip(F,(1.,.8,.5)))*5; put('chop',np.tanh(y),at(b,s),.6*v)
def riser(b0,b1,v=.5,f0=300,f1=9000):
    i,j=at(b0),at(b1); n=j-i; u=np.arange(n)/n; w=rng.standard_normal((n,2)); cu=f0*(f1/f0)**u; y=np.stack([svf(w[:,c].astype(np.float32),cu,2.2,1) for c in(0,1)],1)*(u**1.8)[:,None]; t=np.arange(n)/SR; q=np.sin(2*np.pi*np.cumsum(180*2**(3*u))/SR)*u**2*.25; put('fx',y*.7+q[:,None],i,v)
def impact(b,s=0,v=.8):
    n=int(2.2*SR); t=np.arange(n)/SR; y=np.sin(2*np.pi*np.cumsum(32+90*np.exp(-t/.09))/SR)*np.exp(-t/.55); put('fx',np.repeat(np.tanh(y*1.6)[:,None],2,1),at(b,s),v*.7); put('fx',BD[:int(1.6*SR)]*np.exp(-np.arange(int(1.6*SR))/SR/.5)[:,None],at(b,s),v*.7); w=rng.standard_normal((n,2)); put('fx',filt(w,'low',2200)*np.exp(-t/.28)[:,None],at(b,s),v*.28)
def revcrash(b,s=0,v=.5): x=CR[0][:int(1.5*SR)][::-1]; put('fx',x*np.linspace(0,1,len(x))[:,None]**2,at(b,s)-len(x),v)
def tap(name,fn,vi):  # 記下鼓點給遊戲排音符：每格取最大力道
    def f(b,s=0,*a,**k):
        v=k.get('v',a[vi] if len(a)>vi else 1.); i=b*16+s
        if i==int(i): h=HIT.setdefault(int(i),{}); h[name]=round(max(h.get(name,0),float(v)),2)
        return fn(b,s,*a,**k)
    return f
kick,punch,snare,crash=tap('kick',kick,1),tap('punch',punch,0),tap('snare',snare,0),tap('crash',crash,0)
# ── 樂譜 ──
TC='Eb F Gm BbD Cm D7 Gm D7 Eb F Gm BbD Cm D7 Gm Gm'.split()
TH=[[(0,86),(3,87),(6,86),(8,82),(11,79),(14,82)],[(0,84),(3,86),(6,84),(8,81),(11,77),(14,81)],[(0,82),(3,86),(6,91),(10,89),(12,86)],[(0,89),(4,86),(6,84),(8,82),(12,84),(14,86)],[(0,87),(3,89),(6,87),(8,84),(11,82),(14,84)],[(0,86),(4,84),(8,90),(12,93)],[(0,94),(4,93),(6,91),(8,86),(12,91)],[(0,90),(4,86),(6,84),(8,81),(10,84),(12,81),(14,78)],
 [(0,86),(3,87),(6,86),(8,82),(10,84),(12,86),(14,87)],[(0,89),(3,91),(6,89),(8,84),(11,81),(14,84)],[(0,86),(2,87),(4,86),(6,82),(8,79),(10,82),(12,86),(14,91)],[(0,94),(6,93),(8,89),(12,86)],[(0,91),(3,89),(6,87),(8,84),(11,87),(14,91)],[(0,93),(2,90),(4,86),(6,84),(8,81),(10,84),(12,86),(14,90)],[(0,91),(6,94),(8,98),(12,97),(14,94)],[(0,91),(6,86),(8,91)]]
RC='Gm Gm Eb F Gm Gm Cm D7'.split()
RF=[[(0,79),(3,82),(6,86),(10,84),(12,82),(14,79)],[(0,81),(3,82),(6,81),(8,79),(11,74)],[(0,75),(3,79),(6,82),(10,87),(12,86),(14,82)],[(0,84),(3,81),(6,77),(8,81),(12,84),(14,86)],[(0,79),(3,82),(6,86),(10,84),(12,86),(14,87)],[(0,86),(2,87),(3,86),(6,82),(8,79),(10,82),(12,86),(14,91)],[(0,87),(3,84),(6,79),(10,84),(12,87),(14,91)],[(0,90),(2,86),(4,84),(6,81),(8,78),(10,81),(12,84),(14,90)]]
pcs=lambda ch:{z%12 for z in CH[ch][0]}
# 0–8 開場：鋼琴直接把主題丟出來，不鋪陳
for b in range(8):
    ch=TC[b]
    for i,(s,m) in enumerate(TH[b]):
        e=TH[b][i+1][0] if i+1<len(TH[b]) else 16; LEAD.append((b*16+s,m,e-s)); put('piano',samp(PIANO,m,(e-s)*six*1.3,.95),at(b,s),1.,.1); put('piano',samp(PIANO,m-12,(e-s)*six*1.2,.7),at(b,s),1.,-.1)
    # 開場一定要有東西數正拍，不然切分的旋律會被聽成正拍
    for s in (0,4,8,12): put('piano',samp(PIANO,CH[ch][1]-(12 if CH[ch][1]>=40 else 0)+(12 if s%8 else 0),six*3.6,.95 if s==0 else .75),at(b,s),1.,-.25)
    for m in CH[ch][0][:3]: strings(b,0,16,m+(0 if b<4 else 12),.32+.04*b)
    if b>=4:
        for s in range(0,16,2): spic(b,s,CH[ch][1]+(12 if s%8 else 0),.35+.07*(b-4))
        for s in (2,6,10,14): hat(b,s,.09)
        arp(b,ch,0,.4,1500+600*(b-4))
for b in range(8):
    for s in (0,4,8,12): punch(b,s,(.42 if b<4 else .62)+.04*(b%4)); hat(b,s,.30 if b<4 else .34)
    if b>=2: [put('snare',CLAP,at(b,s),.16+.05*(b-2)) for s in (4,12)]
crash(0,0,.35); impact(0,0,.6); riser(4,8,.5); roll(7,0,8,.25,.5,2); roll(7,8,16,.5,.95,1); revcrash(8)
# 8–24 主歌：碎拍、鋼琴跑句，合成器丟短句
for q in range(16):
    b=8+q; ch=RC[q%8]; r=CH[ch][1]; two=q>=8
    run(b,ch,['roll','fall','wave','saw','third','pedal','climb','dive'][(q*(3 if two else 1)+two)%8],0,.8,67 if q%2==0 else 70,sc=1 if q%4==3 else None); 
    lead(b,RF[q%8],0,.62 if two else .48,octv=False,harm=pcs(ch) if two else None,bright=.8); amen(b,q%4 if q%8<6 else 2+q%2,1.)
    for s in ((0,10) if q%2==0 else (0,6,10)): punch(b,s,.95)
    for s in (4,12): snare(b,s,.9,q)
    for s,d,o in (((0,3,0),(3,3,0),(6,2,12),(8,3,0),(11,3,0),(14,2,7)) if q%4!=2 else ((0,2,0),(2,2,12),(4,2,0),(6,2,7),(8,2,0),(10,2,12),(12,2,7),(14,2,0))): bass(b,s,d,r+o,.95)
    for s in range(16): hat(b,s,.34 if s%4==2 else .17,op=(s%8==6))
    if two:
        for s in (0,3,6,11): wall(b,s,2,ch,0,.55,6500,True)
        for s in range(0,16,2): spic(b,s,CH[ch][0][s//2%4]-12,.5)
    if q%8==7: tfill(b)
crash(8,0,.6); impact(8,0,.8); crash(16,0,.6,1); impact(16,0,.6); revcrash(16)
# 24–32 堆疊：和弦一階一階往上，最後一拍抽掉
BC='Cm Dm Eb F Cm Dm Eb D7'.split()
for q in range(8):
    b=24+q; ch=BC[q]; stop=q==7; wall(b,0,16 if not stop else 11,ch,0,.75,1500+q*1100); arp(b,ch,0,.9,2000+q*900) if not stop else None
    top=[84,86,87,89,91,93,94,90][q]
    if not stop: lead(b,[(0,top-12),(6,top-12),(12,top)],0,.45,bright=.4+.08*q); strings(b,0,16,top-12,.6)
    for s in ((0,4,8,12) if q<7 else (0,4,8)): kick(b,s,CH[ch][1],.75)
    if not stop: bass(b,0,14,CH[ch][1],.7,900+200*q)
for b,dv in((28,4),(29,4),(30,2)): roll(b,0,16,.3+.12*(b-28),.42+.14*(b-28),dv)
roll(31,0,8,.65,.8,1); roll(31,8,12,.8,1.,.5); riser(24,31,.35); riser(28,31.7,.6,500,12000); chop(31,12,3.5,79,1.1); revcrash(32,0,.8)
for i,m in enumerate([62,66,69,72,74,78,81,84]): put('piano',samp(PIANO,m,.2,.9),at(31,12+i*.5))
# 32–48 主題，第一次完整唱出來
def drop(b0,up,full):
    for q in range(16):
        b=b0+q; ch=TC[q]; r=CH[ch][1]+up; last=q%8==7; lead(b,TH[q],up,1.,harm=pcs(ch) if (full or q>=8) else None)
        brk=q%4==3
        if full and q in(4,5): # 換成一小節半速，讓耳朵喘一下
            for s in(0,6): kick(b,s,r,1.)
            snare(b,8,1.); put('snare',CLAP,at(b,8),.6); reese(b,16,r,1.)
        else:
            for s in((0,4,8,12) if not brk else (0,4,8,10,12,14)): kick(b,s,r,1. if s%4==0 else .8)
            for s in(4,12): snare(b,s,.95,q); put('snare',CLAP,at(b,s),.5)
            amen(b,q%4,.62)
            for s in range(16):
                if s%4: bass(b,s,1,r+(12 if s%4==3 and q%2 else 0),1. if s%4==2 else .72,3200)
            for s in range(2,16,4): hat(b,s,.55,True)
            for s in range(16): hat(b,s,.2)
        H=[(0,3),(3,3),(6,2),(8,3),(11,3),(14,2)] if q%4!=2 else [(0,6),(6,4),(10,6)]
        for s,d in H: wall(b,s,d,ch,up,.95,11000 if full else 9000,q%2==0)
        if full: run(b,ch,['wave','third','climb','fall','roll','pedal','saw','dive'][q%8],up,.85,70); 
        else: arp(b,ch,up,.8,6500,(0,2,1,3,2,3,1,2) if q%2 else (0,1,2,3,2,1,3,2))
        c=sorted(CH[ch][0],reverse=True); strings(b,0,8,c[q%2]+up,.75); strings(b,8,8,c[1+q%2]+up,.75)
        if full or q>=8: horns(b,0,6,[CH[ch][1]+up+12,c[2]+up-12],.6); horns(b,8,6,[CH[ch][1]+up+12,c[1]+up-12],.6)
        if q in(3,11): chop(b,12,2,CH[ch][0][3]+up,.8,1); chop(b,14,2,CH[ch][0][2]+up,.8,0)
        if last: tfill(b,8 if q==7 else 10.6667); 
    crash(b0,0,.7); impact(b0,0,1.); crash(b0+8,0,.6,1); crash(b0+4,0,.35,2); crash(b0+12,0,.35,2); revcrash(b0+8,0,.5)
drop(32,0,False)
# 48–64 中段：鼓抽掉，弦樂與鋼琴把主題攤慢來唱
DC='Eb F Dm Gm Cm F Bb D7 Eb F Gm BbD Ab Cm D4 D7'.split()
DM=[[(0,82),(8,79),(12,82)],[(0,84),(8,81)],[(0,86),(8,81),(12,84)],[(0,82),(12,81)],[(0,79),(8,75),(12,79)],[(0,81),(8,84)],[(0,86),(8,82),(12,86)],[(0,84),(8,81),(12,78)],[(0,87),(8,86),(12,82)],[(0,84),(8,89)],[(0,91),(8,86),(12,82)],[(0,89),(8,86)],[(0,87),(8,84),(12,80)],[(0,84),(8,87),(12,91)],[(0,93),(8,91)],[(0,90)]]
for q in range(16):
    b=48+q; ch=DC[q]; r=CH[ch][1]
    for i,(s,m) in enumerate(DM[q]):
        e=DM[q][i+1][0] if i+1<len(DM[q]) else 16; LEAD.append((b*16+s,m,e-s)); put('piano',samp(PIANO,m,(e-s)*six+.4,.95),at(b,s),1.1,.1)
        if q>=4: strings(b,s,e-s,m-(12 if q<8 else 0),.55+.03*q)
        if q>=8: strings(b,s,e-s,m-12,.6,False); lead(b,[(s,m-12)]+([(e,m-12)] if e<16 else []),0,.0) if False else None
    c=CH[ch][0]
    for s in range(0,16,2): put('piano',samp(PIANO,[r+12,c[0],c[1],c[2],c[3],c[2],c[1],c[0]][s//2],six*4,.5+.02*q),at(b,s),1.,-.25+s*.03)
    put('piano',samp(PIANO,r,1.3,.7),at(b),1.,-.3)
    for m in c[:3]: strings(b,0,16,m-12 if m>66 else m,.3+.02*q,m>62)
    if q>=8:
        horns(b,0,15,[r+12,c[1]-12],.35+.04*(q-8)); 
        for s in(0,): put('perc',samp({41:TIMP[1]},r if r<48 else r-12,1.6,.9),at(b,s))
        for s in(0,6): punch(b,s,.6)
        snare(b,8,.55); [hat(b,s,.16) for s in range(0,16,2)]; wall(b,0,16,ch,0,.3+.03*(q-8),900+q*150)
impact(48,0,.7); revcrash(56,0,.6); crash(56,0,.45,1); riser(60,64,.45)
# 64–72 第二次堆疊：整團齊奏的重音，拍子故意打歪，再加速到斷掉
E1=[('Gm',(0,3,6,10,12)),('Gm',(0,3,6,9,12,14)),('Ab',(0,3,6,10,12)),('D7',(0,2,4,6,8,10,12,14))]
for q in range(4):
    b=64+q; ch,H=E1[q]; r=CH[ch][1]
    for i,s in enumerate(H):
        d=(H[i+1] if i+1<len(H) else 16)-s; kick(b,s,r,1.); snare(b,s,.6,i); wall(b,s,d,ch,0,1.,8000,True); horns(b,s,d*.7,[r+12,CH[ch][0][1]-12,CH[ch][0][3]-12],.8); bass(b,s,min(2,d),r,1.); spic(b,s,CH[ch][0][0],.9)
    run(b,ch,['pedal','third','pedal','climb'][q],0,.95,67,sc=1 if q%2 else None); [hat(b,s,.3) for s in range(0,16,2)]
for q in range(4):
    b=68+q; ch=['Cm','Dm','Eb','D7'][q]; stop=q==3; wall(b,0,16 if not stop else 8,ch,q,.8,2500+q*2500); 
    if not stop: arp(b,ch,q,1.,3500+q*1500); bass(b,0,15,CH[ch][1]+q,.7,1500); run(b,ch,'climb',q,.8,62+q*3,sc=None)
    for s in ((0,4,8,12) if q<2 else range(0,16 if q<3 else 8,2)): kick(b,s,CH[ch][1]+q,.8)
roll(68,0,16,.35,.5,2); roll(69,0,16,.5,.65,1); roll(70,0,16,.65,.85,.6667); roll(71,0,8,.85,1.,.5); riser(64,71,.3); riser(68,71.5,.7,500,13000)
for i in range(16): put('piano',samp(PIANO,[69,72,75,78,81,84,87,90,93,90,93,96,93,96,99,102][i]-0,.25,.95),at(71,8+i*.5),1.,-.4+i*.05)
chop(71,14,2,82,1.2,1); revcrash(72,0,.9)
# 72–88 主題升小三度，全部的樂器一起
drop(72,3,True)
# 88–98 衝線：雙倍大鼓、輪流飛的跑句，收在一個乾淨的重音
FC='Eb F Gm BbD Eb F D7 D7 Gm Gm'.split(); FM=[TH[0],TH[1],TH[10],TH[11],TH[8],TH[9],TH[13],[(s,m) for s,m in zip(range(0,16,1),[78,81,84,86,81,84,86,90,84,86,90,93,86,90,93,96])],None,None]
for q in range(8):
    b=88+q; ch=FC[q]; r=CH[ch][1]+3; lead(b,FM[q],3,1.,harm=pcs(ch)); run(b,ch,['climb','dive','third','fall','wave','saw','climb','climb'][q],3,.9,67+q)
    for s in (range(0,16,2) if q<6 else range(16)): kick(b,s,r,1. if s%4==0 else (.82 if q<6 else .7))
    for s in((4,12) if q<6 else (0,4,8,12)): snare(b,s,1.,q); put('snare',CLAP,at(b,s),.5)
    amen(b,2+q%2,.6); [hat(b,s,.25) for s in range(16)]; [wall(b,s,d,ch,3,1.,12000,True) for s,d in((0,3),(3,3),(6,2),(8,3),(11,3),(14,2))]; horns(b,0,14,[r+12,CH[ch][0][1]-9],.7); [bass(b,s,1,r,.8) for s in range(1,16,2)]; strings(b,0,16,CH[ch][0][3]+3,.8)
crash(88,0,.7); impact(88,0,.9); crash(92,0,.5,1); roll(95,8,16,.7,1.,.5); riser(92,96,.4)
for s,v in((0,1.),(3,.9),(6,1.)): kick(96,s,46,v); snare(96,s,.9); wall(96,s,2.5,'Gm',3,1.1,12000,True); horns(96,s,2,[46,53,58,65],.9); lead(96,[(s,94 if s else 91),(s+2,94)],3,0.) if False else None; put('piano',samp(PIANO,82,.4,.9),at(96,s))
for i in range(12): put('piano',samp(PIANO,[58,61,65,70,73,77,82,85,89,94,97,101][i],.4,.95),at(96,9+i*.5),1.,-.4+i*.07)
kick(97,0,46,1.); snare(97,0,1.); impact(97,0,1.2); crash(97,0,.9); crash(97,0,.6,1); wall(97,0,14,'Gm',3,1.,9000); horns(97,0,12,[46,53,58,65],.9); [strings(97,0,14,m,.8) for m in(70,77,82,85)]; [put('piano',samp(PIANO,m,3.,1.),at(97)) for m in(34,46,58,65,70,73,82,94)]
# ── 混音 ──
def duck(depth,rel,floor=0.):
    g=np.ones(N); n=int(rel*SR); u=np.arange(n)/n; c=1-depth*(1-u)**1.4
    for i,v in KT:
        k=min(n,N-i)
        if k>0: g[i:i+k]=np.minimum(g[i:i+k],1-(1-c[:k])*v)
        j=max(0,i-60); g[j:i]=np.minimum(g[j:i],np.linspace(1,1-depth*v,i-j))
    return g[:,None]
rms=lambda x:np.sqrt((x[np.abs(x).max(1)>1e-4]**2).mean()) if np.abs(x).max()>1e-4 else 1
B=BUS; dk=duck(.82,.20); dm=duck(.55,.18); dl=duck(.42,.14)
def narrow(x,w): m=x.mean(1,keepdims=True); return m+(x-m)*w
for k,w in dict(piano=.5,str=.5,brass=.6,fx=.6,arp=.8).items(): B[k]=narrow(B[k],w)
def lev(k,db): B[k]*=10**(db/20)/rms(B[k])
B['brk']=np.tanh(filt(filt(B['brk'],'high',140),'low',12500)*1.6); B['wall']=ott(filt(peak(B['wall'],280,-3,1.2),'high',190),.45); B['lead']=ott(filt(B['lead'],'high',260),.4); B['bass']=ott(B['bass'],.4); B['piano']=comp(shelf(peak(filt(B['piano'],'high',95),320,-3,1.),4200,5.5),-20,2.5,.006,.09,3); B['str']=shelf(filt(B['str'],'high',160),5000,4); B['brass']=shelf(filt(B['brass'],'high',90),3000,4); B['chop']=filt(B['chop'],'high',300)
G=dict(kick=-11.5,snare=-15.5,hat=-24.5,brk=-20,perc=-18,sub=-19,bass=-19,wall=-18.2,lead=-16.6,lead2=-22.5,piano=-19.5,str=-23,brass=-23.5,arp=-27,chop=-22,fx=-23)
for k,v in G.items(): lev(k,v)
short=verb(B['snare']*.5+B['brk']*.12+B['perc']*.5,.55,.004,7000,350,5); plate=verb(B['lead']*.55+B['lead2']*.5+B['piano']*.55+B['str']*.75+B['brass']*.5+B['chop']*.6+B['arp']*.5+B['wall']*.18+B['fx']*.3,2.1,.022,6500,320,7)
echo=pingpong(B['lead']*.5+B['lead2']*.4+B['chop']*.8+B['arp']*.5,3*six); 
music=B['wall']*dk+(B['lead']+B['lead2'])*dl+B['piano']*dl+(B['str']+B['brass'])*dm+B['arp']*dm+B['chop']*dl+(plate*1.0+echo*.55)*dm
low=B['sub']*dk+B['bass']*dk; drums=B['kick']+B['snare']+B['hat']+B['brk']*duck(.35,.08)+B['perc']+short*.9
drums=.7*drums+.45*np.tanh(comp(drums,-22,4,.003,.08,6)); mix=music+low+drums+B['fx']
# 主奏＝鋸齒主奏與它的殘響、回音；開場與中段的鋼琴旋律留在伴奏
solo=(B['lead']+B['lead2'])*dl+(verb(B['lead']*.55+B['lead2']*.5,2.1,.022,6500,320,7)+pingpong(B['lead']*.5+B['lead2']*.4,3*six)*.55)*dm
# 中段本來就要小聲，段落之間留對比
au=np.ones(N); 
for a,z,g in((0,8,.82),(8,24,.9),(24,32,.86),(48,56,.62),(56,64,.78),(64,72,.92)): au[at(a):at(z)]=g
au=sg.fftconvolve(au,np.ones(1500)/1500,'same'); mix*=au[:,None]; solo=solo*au[:,None]
def master(x,drive):
    x=filt(x,'high',28); m=x.mean(1,keepdims=True); s=x-m; s=filt(s,'high',130); s=shelf(s,3500,2.2)*1.18; x=m+s; x=comp(x,-16,1.8,.03,.12,1); x=ott(x,.16); x=peak(x,3200,-1,1.4); x=shelf(x,9000,2.2)
    x=x*drive; x=.8*x+.2*np.tanh(x*1.4); a=np.abs(x); x=np.where(a<.75,x,np.sign(x)*(.75+.35*np.tanh((a-.75)/.35))); return limit(limit(x,.80),.80)
def lufs(x):
    y=sg.lfilter([1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,.73248077421585],x,axis=0); y=sg.lfilter([1,-2,1],[1,-1.99004745483398,.99007225036621],y,axis=0); h=int(.1*SR); p=(y**2).sum(1); c=np.concatenate([[0],np.cumsum(p)]); b=np.array([(c[i+4*h]-c[i])/(4*h) for i in range(0,len(p)-4*h,h)]); L=-.691+10*np.log10(b+1e-12); k=b[L>-70]; k=k[-.691+10*np.log10(k)>-.691+10*np.log10(k.mean())-10]; return -.691+10*np.log10(k.mean())
base=mix/np.abs(mix).max(); drv=1.
for _ in range(5): out=master(base,drv); L=lufs(out); drv*=10**((-9.0-L)/20)
out=master(base,drv); out[-int(1.2*SR):]*=np.linspace(1,0,int(1.2*SR))[:,None]**1.5; sf.write(OUT+'critical.wav',out.astype(np.float32),SR,subtype='FLOAT')
print('drive',round(drv,2),'LUFS',round(lufs(out),1),'peak',round(np.abs(out).max(),3),'len',round(N/SR,1))
if '--stems' in sys.argv:  # 伴奏用同一組母帶設定；主奏＝成品減伴奏，兩軌相加就是成品
    back=master((mix-solo)/np.abs(mix).max(),drv); back[-int(1.2*SR):]*=np.linspace(1,0,int(1.2*SR))[:,None]**1.5; sf.write(OUT+'critical-back.wav',back.astype(np.float32),SR,subtype='FLOAT'); sf.write(OUT+'critical-lead.wav',(out-back).astype(np.float32),SR,subtype='FLOAT')
    import json; bars=[]
    for a,z,seq,up in((0,8,TC,0),(8,24,RC*2,0),(24,32,BC,0),(32,48,TC,0),(48,64,DC,0),(64,72,'Gm Gm Ab D7 Cm Dm Eb D7'.split(),None),(72,88,TC,3),(88,98,FC,3)):
        for q in range(z-a): c,r=CH[seq[q]]; u=up if up is not None else max(0,q-4); bars.append(dict(c=[m+u for m in c],b=r+u))
    json.dump(dict(id='critical',bpm=BPM,steps=16,bars=bars,lead=sorted(set((int(s),int(m),int(d)) for s,m,d in LEAD)),hits={str(k):HIT[k] for k in sorted(HIT)},sections=[{'id':i,'from':a,'to':z} for i,a,z in(('intro',0,8),('verse',8,24),('build',24,32),('theme',32,48),('break',48,64),('build2',64,72),('climax',72,88),('finale',88,98))],seconds=round(N/SR,3)),open(OUT+'critical.json','w'),separators=(',',':'))
SEG=[('開場',0,8),('主歌',8,24),('堆疊',24,32),('主題',32,48),('中段',48,64),('二堆',64,72),('升調',72,88),('衝線',88,98)]
for n,a,z in SEG:
    y=out[at(a):at(z)]; m=y.mean(1); s=(y[:,0]-y[:,1])/2; F=np.abs(np.fft.rfft(m*np.hanning(len(m))))**2; fr=np.fft.rfftfreq(len(m),1/SR); T=F.sum(); print(n,f"{a*16*six:5.1f}s LUFS {lufs(y):6.1f} 側中 {10*np.log10((s**2).mean()/(m**2).mean()):5.1f}",' '.join(f"{10*np.log10(F[(fr>=p)&(fr<q)].sum()/T):.0f}" for p,q in((20,60),(60,150),(150,400),(400,1500),(1500,5000),(5000,10000),(10000,18000))),'crest',round(20*np.log10(np.abs(y).max()/np.sqrt((y**2).mean())),1))
if '-v' in sys.argv:
    for k in B: print(k,round(20*np.log10(rms(B[k])),1),round(np.abs(B[k]).max(),2))

print('單聲道損失',[round(lufs(np.repeat(out[at(a):at(z)].mean(1,keepdims=True),2,1))-lufs(out[at(a):at(z)]),1) for _,a,z in SEG])
# 旋律在成品裡聽不聽得到：該音的基音到五倍音，比起左右鄰近半音高多少
for nm,b0,up,T in(('主題',32,0,TH),('升調',72,3,TH),('開場',0,0,TH),('中段',48,0,DM)):
    v=[]
    for q in range(8):
        for i,(st,m) in enumerate(T[q]):
            m+=up; m-=12 if m>98 else 0; x=out[at(b0+q,st)+900:at(b0+q,st)+900+int(2.6*SX)].mean(1); F=np.abs(np.fft.rfft(x*np.hanning(len(x)),1<<16)); g=lambda z:sum(F[max(0,int(hz(z)*h*65536/SR)-6):int(hz(z)*h*65536/SR)+7].max() for h in(1,2,3)); v.append(20*np.log10(g(m)/np.mean([g(m+1.5),g(m-1.5),g(m+2.5),g(m-2.5)])))
    print(nm,'旋律突出',round(np.median(v),1),'dB，最弱一成',round(np.percentile(v,10),1))
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
f,t,Z=sg.spectrogram(out.mean(1),SR,nperseg=4096,noverlap=2048); fig,ax=plt.subplots(2,1,figsize=(15,8)); ax[0].pcolormesh(t,f,10*np.log10(Z+1e-12),vmin=-95,vmax=-25,rasterized=True); ax[0].set_yscale('log'); ax[0].set_ylim(30,20000); [ax[0].axvline(a*16*six,c='w') for _,a,_ in SEG]; e=np.abs(out).max(1); k=len(e)//3000; ax[1].plot(np.arange(3000)*k/SR,e[:3000*k].reshape(3000,k).max(1),lw=.5); r=np.sqrt((out[:3000*k]**2).mean(1).reshape(3000,k).mean(1)); ax[1].plot(np.arange(3000)*k/SR,r); ax[1].set_xlim(0,t[-1]); ax[0].set_xlim(0,t[-1]); plt.tight_layout(); plt.savefig(OUT+'critical.png',dpi=70)
