# 重編包共用：樂器、鼓組、效果、混音與母帶。每首歌一個 Song，照小節呼叫編曲函式
from dsp import *
import zlib
TJ=DL+'tj/'
NT={'C':0,'Cs':1,'D':2,'Ds':3,'E':4,'F':5,'Fs':6,'G':7,'Gs':8,'A':9,'As':10,'B':11}
def tj(name):
    import subprocess; o={}
    for f in sorted(glob.glob(TJ+name+'/package/*.mp3')):
        m=re.match(r'([A-G]s?)(\d)\.mp3',os.path.basename(f)); 
        if not m: continue
        x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout,np.float32).reshape(-1,2); p=np.abs(x).max(); i=np.argmax(np.abs(x).max(1)>p*.03); x=x[max(0,i-30):]
        e=np.sqrt((x[:int(.5*SR)]**2).mean()); o[NT[m[1]]+12*(int(m[2])+1)]=(x/(e+1e-9)*.18).astype(np.float32)
    if name=='trumpet': o[60]=o.pop(48); o[70]=o.pop(58) # 原檔標低了八度
    return o
_B={}
def B_(n):
    if n not in _B: _B[n]={'violin':VLN,'cello':CEL,'spic':SPIC,'horn':HORN,'tbn':TBN,'piano':PIANO}.get(n) or tj(n)
    return _B[n]
_L={}
def lagof(n,m):
    b=B_(n); k=min(b,key=lambda z:abs(z-m))
    if (n,k) not in _L:
        x=b[k][:int(.4*SR)].mean(1); e=np.sqrt(np.maximum(0,sg.fftconvolve(x**2,np.ones(220)/220,'full')[:len(x)])); _L[n,k]=min(int(.06*SR),int(np.argmax(e>e[:int(.3*SR)].max()*.4)))
    return _L[n,k]
# ── 鼓 ──
def st(x): return np.repeat(x[:,None],2,1)
def nrm(y): return (y/np.abs(y).max()).astype(np.float32)
def kick(root=50,sweep=160,click=.3,dec=.12,drive=1.5,d=.3):
    n=int(d*SR); t=np.arange(n)/SR; y=np.tanh(drive*np.sin(2*np.pi*np.cumsum(root+sweep*np.exp(-t/.018)+sweep*3*np.exp(-t/.003))/SR)*np.exp(-t/dec)); y+=filt(rng.standard_normal(n)*np.exp(-t/.002),'high',2500)*click; return nrm(st(y*np.clip((d-t)/.03,0,1)))
def snare(tone=190,nz=1.,dec=.09,hp=1500,crk=.5,d=.28):
    n=int(d*SR); t=np.arange(n)/SR; b=np.sin(2*np.pi*np.cumsum(tone*(1+.7*np.exp(-t/.007)))/SR)*np.exp(-t/.06)+.5*np.sin(2*np.pi*tone*1.68*t)*np.exp(-t/.035); w=rng.standard_normal((n,2)); w=.75*w.mean(1,keepdims=True)+.5*w
    y=np.tanh(1.6*(b[:,None]+filt(filt(w,'high',hp),'low',11000)*np.exp(-t/dec)[:,None]*.6*nz+filt(w,'high',5500)*np.exp(-t/.006)[:,None]*crk)); return nrm(y*np.clip((d-t)/.03,0,1)[:,None])
def clapx():
    n=int(.3*SR); t=np.arange(n)/SR; e=sum(np.where(t>=q,np.exp(-(t-q)/.006),0) for q in(0,.01,.021))+np.where(t>=.03,np.exp(-(t-.03)/.065),0); return nrm(np.tanh(filt(filt(rng.standard_normal((n,2)),'high',900),'low',9000)*e[:,None]*1.3))
def metal(d,dec,hp,seed,br=1.):
    n=int(d*SR); t=np.arange(n)/SR; r=np.random.default_rng(seed); y=np.zeros((n,2))
    for c in(0,1):
        for f in(2050,3040,3690,5220,5400,8000): y[:,c]+=sg.square(2*np.pi*f*(1+r.uniform(-.012,.012))*t+r.random()*6)
        y[:,c]=y[:,c]*.12+r.standard_normal(n)*.75*br
    return nrm(filt(y,'high',hp,4)*np.exp(-t/dec)[:,None]*np.clip((d-t)/.01,0,1)[:,None])
def tomx(f,d=.32):
    n=int(d*SR); t=np.arange(n)/SR; return nrm(st(np.tanh(1.7*np.sin(2*np.pi*np.cumsum(f*(1+.55*np.exp(-t/.025)))/SR)*np.exp(-t/(.09+12/f)))+.12*filt(rng.standard_normal(n),'low',2500)*np.exp(-t/.02)))
def rimx(f=1700):
    n=int(.06*SR); t=np.arange(n)/SR; return nrm(st(np.sin(2*np.pi*f*t)*np.exp(-t/.007)+.6*np.sin(2*np.pi*f*1.51*t)*np.exp(-t/.004)+.3*rng.standard_normal(n)*np.exp(-t/.002)))
def shk():
    n=int(.09*SR); t=np.arange(n)/SR; return nrm(filt(rng.standard_normal((n,2)),'high',5200)*(np.minimum(1,t/.02)*np.exp(-np.maximum(0,t-.02)/.018))[:,None])
def hardk(root):
    d=.32; n=int(d*SR); t=np.arange(n)/SR; x=np.sin(2*np.pi*np.cumsum(root+1500*np.exp(-t/.0035)+260*np.exp(-t/.022)+38*np.exp(-t/.075))/SR)*np.exp(-t/.45); y=np.tanh(5*x); y=peak(peak(y,240,7,.9),900,4,.8); y=filt(np.tanh(2.2*y+.12)-np.tanh(.12),'low',7200); y=peak(peak(y,420,-5,1.),root*1.02,4,1.2)+filt(rng.standard_normal(n)*np.exp(-t/.0022),'high',2500)*.5; return nrm(st(y*np.clip((d-t)/.03,0,1)))
HARD={m:hardk(hz(m)) for m in range(31,43)}
KITS=dict(
 pop=dict(k=kick(52,150,.35,.13,1.6),s=[snare(190+4*i,1,.10,1400,.5) for i in range(3)],g=[snare(205,.7,.03,1800,.2,.13)]),
 lofi=dict(k=kick(50,90,.12,.15,1.9),s=[filt(snare(175+5*i,1.1,.08,900,.15),'low',5200) for i in range(3)],g=[filt(snare(180,.8,.03,900,.1,.13),'low',4500)]),
 edm=dict(k=kick(47,190,.5,.17,2.2,.34),s=[snare(200,1.1,.12,1500,.7) for i in range(3)],g=[snare(215,.7,.03,1800,.3,.12)]),
 dnb=dict(k=kick(54,210,.5,.085,2.1,.2),s=[snare(205+6*i,1,.075,1600,.75,.24) for i in range(3)],g=[snare(222,.8,.028,1800,.3,.12)]),
 chip=dict(k=kick(55,420,0,.07,1.2,.16),s=[snare(260,1.2,.05,2500,.2,.15) for i in range(3)],g=[snare(280,1.,.02,2800,.1,.08)]))
CYM=dict(h=[metal(.07,.017,7600,s) for s in range(4)],o=[metal(.28,.10,7000,s+9) for s in range(2)],r=[metal(.6,.2,6000,s+20,.45) for s in range(2)],c=[metal(2.8,.8,4200,s+30) for s in range(3)])
CLAP=clapx(); RIM=[rimx(1700),rimx(1300)]; SHK=[shk() for _ in range(4)]; TOM={}
class Song:
    BUS='kick snare hat perc sub bass wall pad lead keys gtr str brass wind arp chop fx solo'.split()
    def __init__(s,id,bpm,steps,swing,bars,kit='pop',hum=1.):
        s.id=id; s.bpm=bpm; s.st=steps; s.sw=swing; s.six=60/bpm/4; s.SX=s.six*SR; s.bars=bars; s.kit=KITS[kit]; s.hum=hum; s.N=int(bars*steps*s.SX+4*SR); s.B={k:np.zeros((s.N,2),np.float32) for k in s.BUS}; s.KT=[]; s.r=np.random.default_rng(zlib.crc32(id.encode()))
    def at(s,b,k=0.): sh=s.sw if (abs(k-round(k))<1e-6 and int(round(k))%2) else 0; return int(round((b*s.st+k+sh)*s.SX))
    def put(s,bus,x,i,v=1.,pan=0.):
        if i<0: x=x[-i:]; i=0
        n=min(len(x),s.N-i)
        if n>0: s.B[bus][i:i+n]+=x[:n]*np.array([min(1,1-pan),min(1,1+pan)],np.float32)*v
    def j(s,ms=4): return int(s.r.normal(0,ms*s.hum)*SR/1000)
    # 鼓
    def k(s,b,k,v=1.,hard=None):
        x=s.kit['k']
        if hard is not None:
            m=hard
            while m<31:m+=12
            while m>42:m-=12
            x=HARD[m]
        i=s.at(b,k); s.put('kick',x,i,v); s.KT.append((i,v))
    def sn(s,b,k,v=1.): s.put('snare',s.kit['s'][int(k)%3],s.at(b,k)+s.j(2),v)
    def gh(s,b,k,v=.3): s.put('snare',s.kit['g'][0],s.at(b,k)+s.j(3),v*s.r.uniform(.8,1.1))
    def cl(s,b,k,v=.6): s.put('snare',CLAP,s.at(b,k),v)
    def h(s,b,k,v=.4): s.put('hat',CYM['h'][s.r.integers(4)],s.at(b,k)+s.j(2),v*(1.2 if k%4==0 else .85)*s.r.uniform(.82,1.12),.22)
    def oh(s,b,k,v=.4): s.put('hat',CYM['o'][s.r.integers(2)],s.at(b,k),v,.18)
    def rd(s,b,k,v=.35): s.put('hat',CYM['r'][s.r.integers(2)],s.at(b,k)+s.j(2),v,-.3)
    def cr(s,b,v=.5,i=0): s.put('hat',CYM['c'][i%3],s.at(b),v,(-1)**i*.2)
    def rim(s,b,k,v=.5): s.put('perc',RIM[int(k)%2],s.at(b,k)+s.j(2),v,-.25)
    def sh(s,b,k,v=.4): s.put('perc',SHK[s.r.integers(4)],s.at(b,k)-int(.014*SR)+s.j(2),v*s.r.uniform(.8,1.1),.4)
    def tom(s,b,k,f,v=.7,pan=0.): f=round(f); TOM.setdefault(f,tomx(f)); s.put('perc',TOM[f],s.at(b,k)+s.j(1),v,pan)
    def roll(s,b,a,z,v0,v1,dv=1.):
        ks=np.arange(a,z,dv)
        for i,q in enumerate(ks): s.put('snare',s.kit['s'][i%3][:int(.13*SR)],s.at(b,float(q)),v0+(v1-v0)*i/max(1,len(ks)-1))
    def fill(s,b,kind=0,v=.8):
        S_=s.st
        if kind==0: [s.tom(b,S_-4+i,230-i*38,v,-.4+i*.27) for i in range(4)]
        elif kind==1: s.roll(b,S_-4,S_,v*.5,v,1); s.tom(b,S_-2,150,v*.8)
        else: [ (s.tom(b,S_-8+i*4/3,260*2**(-i/5),v,-.5+i*.2),s.gh(b,S_-8+i*4/3,.5)) for i in range(6)]
    # 取樣樂器：n 是樂器名，bus 是混音軌
    def smp(s,bus,n,b,k,m,d,v=1.,pan=0.,r=.12,skip=0.,a=.002,jit=4):
        bk=B_(n); s.put(bus,samp(bk,m,max(.05,d*s.six),v*s.r.uniform(.93,1.05),a=a,r=r,skip=skip),s.at(b,k)-(0 if skip else lagof(n,m))+s.j(jit)-int(.03*SR if skip else 0),1.,pan)
    def pno(s,b,k,m,d,v=.8,pan=None,bus='keys'): s.smp(bus,'piano',b,k,m,d,v,(m-66)/55 if pan is None else pan,r=.18)
    def ny(s,b,k,m,d,v=.7,pan=-.25): s.smp('gtr','guitar-nylon',b,k,m,d,v,pan)
    def ag(s,b,k,m,d,v=.7,pan=-.25): s.smp('gtr','guitar-acoustic',b,k,m,d,v,pan)
    def eg(s,b,k,m,d,v=.7,pan=.3,dist=0.):
        x=samp(B_('guitar-electric'),m,d*s.six,v,r=.08)
        if dist: x=filt(filt(np.tanh(filt(x,'high',110)*dist*2.4),'low',4600),'high',90)*.5*v
        s.put('gtr',x,s.at(b,k)+s.j(2)-lagof('guitar-electric',m),1.,pan)
    def strum(s,f,b,k,ch,d,v=.6,up=False,sp=.011,**kw):
        for i,m in enumerate(sorted(ch,reverse=up)): f(b,k+i*sp/s.six,m,d,v*(.8+.2*(i==0)),**kw)
    def eb(s,b,k,m,d,v=.9):
        while m>45:m-=12
        while m<28:m+=12
        s.smp('bass','bass-electric',b,k,m,d*.95,v,0,r=.06,jit=2); s.sub(b,k,m,d,.35*v)
    def cb(s,b,k,m,d,v=.9):
        while m>46:m-=12
        while m<28:m+=12
        s.smp('bass','contrabass',b,k,m,d,v,0,r=.1,jit=3); s.sub(b,k,m,d,.25*v)
    def sub(s,b,k,m,d,v=.8):
        while m>42:m-=12
        while m<29:m+=12
        n=int(d*s.six*.95*SR); t=np.arange(n)/SR; e=np.minimum(1,t/.006)*np.clip((n/SR-t)/.03,0,1); f=hz(m); s.put('sub',st((np.sin(2*np.pi*f*t)+.18*np.sin(4*np.pi*f*t))*e),s.at(b,k),v)
    def fmb(s,b,k,m,d,v=.8,cut=2600,sq=False):
        while m>42:m-=12
        while m<31:m+=12
        s.sub(b,k,m,d,.75*v); L=d*s.six*.9; n=int((L+.03)*SR); t=np.arange(n)/SR; e=np.minimum(1,t/.004)*np.clip((L+.03-t)/.03,0,1); f=hz(m); y=np.sin(2*np.pi*f*t+(2.2*np.exp(-t/.09)+.8)*np.sin(4*np.pi*f*t)); x=saw7(m+12,L,1.,.2,.8,.7,(cut*2,cut,.08),1.3); q=min(len(x),n); s.put('bass',filt(np.tanh((st((np.tanh(3*np.sin(2*np.pi*f*t)) if sq else np.tanh(y*1.2))*e)[:q]*.45+x[:q]*.8)*1.05)*1.3,'high',95),s.at(b,k),.6*v)
    def reese(s,b,k,m,d,v=.8,c0=400,c1=1600,rate=8.):
        while m>42:m-=12
        while m<29:m+=12
        s.sub(b,k,m,d,.7*v); L=d*s.six; x=sum(saw7(m+12+q,L-.05,.6,.35,.9,1.,(9000,9000,1.)) for q in(0,-12)); t=np.arange(len(x))/SR; cu=c0+(c1-c0)*(.5-.5*np.cos(2*np.pi*t/(rate*s.six))); s.put('bass',filt(np.tanh(np.stack([svf(x[:,c].astype(np.float32),cu,1.7,0) for c in(0,1)],1)*1.4)*1.3,'high',95),s.at(b,k),.5*v)
    def _syn(s,bus,y,b,k,v,pan): s.put(bus,st(y) if y.ndim==1 else y,s.at(b,k),v,pan)
    def ep(s,b,k,m,d,v=.6,pan=0.): # 電鋼琴：兩組 FM
        L=d*s.six; n=int((L+.18)*SR); t=np.arange(n)/SR; f=hz(m); y=np.sin(2*np.pi*f*t+(1.5*v+.35)*np.exp(-t/.5)*np.sin(2*np.pi*f*t*1.001))*np.exp(-t/1.5)+.22*np.sin(2*np.pi*f*t+.9*np.exp(-t/.06)*np.sin(2*np.pi*f*14*t))*np.exp(-t/.35); tr=1+.16*np.sin(2*np.pi*4.6*t)*np.array([[1],[-1]]); y=(np.tanh(y*1.1)*np.minimum(1,t/.002)*np.clip((L+.18-t)/.16,0,1)*tr).T; s.put('keys',y,s.at(b,k)+s.j(5),v*.5,pan)
    def mal(s,b,k,m,v=.6,pan=0.,kind='vib',bus='keys'): # 鐵琴、馬林巴、卡林巴、音樂盒
        P=dict(vib=((1,1,1.6),(4,.22,.35),(9.9,.05,.08)),mar=((1,1,.28),(3.93,.3,.07),(9.2,.1,.03)),kal=((1,1,.75),(2.0,.1,.3),(5.4,.14,.06)),box=((1,.8,.9),(3.01,.35,.5),(6.2,.2,.2),(11.,.06,.08)))[kind]; n=int(min(2.6,P[0][2]*3)*SR); t=np.arange(n)/SR; f=hz(m); sc=2**((72-m)/30); y=sum(a*np.sin(2*np.pi*f*r*t)*np.exp(-t/(q*sc)) for r,a,q in P if f*r<18000)
        if kind=='vib': y=y*(1+.14*np.sin(2*np.pi*5*t))
        y+=filt(s.r.standard_normal(n)*np.exp(-t/.003),'band',(600,4000))*.25; s.put(bus,st(y*np.clip((n/SR-t)/.05,0,1)),s.at(b,k)+s.j(3),v*.45,pan)
    def pl(s,b,k,m,d,v=.6,pan=0.,cut=4500,bus='arp'): # 合成撥弦
        x=saw7(m,min(d*s.six,.35),1.,.12,.6,.6,(cut,cut*.12+200,.06),1.1,.002,.08); t=np.arange(len(x))/SR; s.put(bus,x*np.exp(-t/.16)[:,None],s.at(b,k),v,pan)
    def chip(s,b,k,m,d,v=.5,pan=0.,duty=.25,bus='lead',vib=True):
        L=d*s.six*.92; n=int((L+.02)*SR); t=np.arange(n)/SR; f=hz(m)*(1+(.005*np.sin(2*np.pi*6*t)*np.clip((t-.16)/.1,0,1) if vib else 0)); H=np.arange(1,max(2,int(16000/hz(m)))+1)[:28]; ph=2*np.pi*np.cumsum(np.broadcast_to(f,(n,)))/SR; y=sum(np.sin(np.pi*h*duty)/h*np.cos(h*ph) for h in H); s.put(bus,st(y*np.minimum(1,t/.002)*np.clip((L+.02-t)/.018,0,1)*(.65+.35*np.exp(-t/.12))),s.at(b,k),v*.55,pan)
    def tri(s,b,k,m,d,v=.8):
        while m>50:m-=12
        n=int(d*s.six*.92*SR); t=np.arange(n)/SR; y=np.round(sg.sawtooth(2*np.pi*hz(m)*t,.5)*7)/7; s.put('bass',st(filt(y,'low',5000)*np.clip((n/SR-t)/.01,0,1)*np.minimum(1,t/.003)),s.at(b,k),v*.7); s.sub(b,k,m,d,.35*v)
    def ld(s,b,k,m,d,v=1.,br=1.,octv=True,gl=True,bus='lead',w=.95): # 鋸齒主奏
        L=d*s.six*.93; p=s.at(b,k); s.put(bus,saw7(m,L,v,.15,.8,w,(14000*br,6500*br,.12),.9,glide=2**(-2/12) if gl and L>.22 else 1.),p)
        if octv: s.put(bus,saw7(m-12,L,v*.5,.12,.7,.7,(9000*br,3500*br,.15)),p)
    def hpc(s,b,k,m,d,v=.6,pan=0.,bus='keys'): # 大鍵琴
        x=saw7(m,min(d*s.six,.7),1.,.02,.25,.4,(15000,3500,.2),1.4,.001,.05)+.5*saw7(m+12,min(d*s.six,.5),1.,.02,.2,.4,(15000,5000,.15),1.,.001,.05)[:len(saw7(m,min(d*s.six,.7),1.))] if d*s.six<=.5 else saw7(m,.7,1.,.02,.25,.4,(15000,3500,.2),1.4,.001,.05); t=np.arange(len(x))/SR; s.put(bus,filt(x,'high',300)*np.exp(-t/.3)[:,None],s.at(b,k)+s.j(2),v,pan)
    def org(s,b,k,m,d,v=.5,pan=0.,bus='pad'): # 管風琴
        L=d*s.six; n=int((L+.08)*SR); t=np.arange(n)/SR; f=hz(m); y=sum(a*np.sin(2*np.pi*f*r*t*(1+c)) for r,a in((.5,.5),(1,1),(2,.7),(3,.3),(4,.4),(6,.15),(8,.2)) if f*r<14000 for c in(0,.0012)); s.put(bus,st(y*.25*np.minimum(1,t/.012)*np.clip((L+.08-t)/.07,0,1)),s.at(b,k),v,pan)
    def koto(s,b,k,m,d,v=.7,pan=0.,bus='gtr'): # 箏：撥弦模型，起音略高再落下
        n=int(min(1.6,max(.35,d*s.six+.4))*SR); t=np.arange(n)/SR; f=hz(m)*(1+.018*np.exp(-t/.02)); ph=2*np.pi*np.cumsum(f)/SR; y=sum(abs(np.sin(np.pi*h*.13))/h**.75*np.sin(h*ph*(1+.00012*h*h))*np.exp(-t*(1.8+.55*h)) for h in range(1,min(26,int(15000/hz(m)))+1)); y+=filt(s.r.standard_normal(n)*np.exp(-t/.004),'band',(1200,6000))*.35; s.put(bus,st(y*np.clip((n/SR-t)/.05,0,1)),s.at(b,k)+s.j(2),v*.45,pan)
    def taiko(s,b,k,v=.9,f=62,pan=0.):
        n=int(.9*SR); t=np.arange(n)/SR; r=np.random.default_rng(int(f)); y=np.sin(2*np.pi*np.cumsum(f*(1+.35*np.exp(-t/.03)))/SR)*np.exp(-t/.22)+.4*np.sin(2*np.pi*f*1.6*t)*np.exp(-t/.1)+filt(r.standard_normal(n),'band',(250,2800))*np.exp(-t/.018)*.9; s.put('perc',st(np.tanh(1.6*y)),s.at(b,k)+s.j(2),v*.8,pan)
    def soft(s,b,k,m,d,v=.7,cut=2200,bus='lead'): L=d*s.six; s.put(bus,saw7(m,L,v,.1,.5,.6,(cut*1.4,cut,.3),.8,.03,.14),s.at(b,k))
    def wall(s,b,k,d,ch,v=1.,cut=9000,low=True,rel=.05):
        L=d*s.six*.96; p=s.at(b,k); c=sorted(ch); c=[m if m>57 else m+12 for m in c]
        for m in c+[c[0]+12]: s.put('wall',saw7(m,L,v*.36,.17,.85,1.,(cut,cut*.5,.2),.75,.004,rel),p)
        if low: s.put('wall',saw7(c[0]-12,L,v*.36,.1,.6,.5,(cut*.6,cut*.3,.2),rel=None) if False else saw7(c[0]-12,L,v*.36,.1,.6,.5,(cut*.6,cut*.3,.2)),p)
    def pad(s,b,k,d,ch,v=.6,cut=1800,a=.35):
        for m in ch: s.put('pad',saw7(m,d*s.six,v*.4,.2,.8,1.,(cut,cut,1.),.7,min(a,d*s.six*.4),.6),s.at(b,k))
    def strn(s,b,k,d,m,v=.7,hi=None,pan=None): hi=m>=60 if hi is None else hi; s.smp('str','violin' if hi else 'cello',b,k,m,d,v,(.25 if hi else -.25) if pan is None else pan,r=.24,skip=.12,a=.04)
    def vln(s,b,k,m,d,v=.8): # 主旋律提琴：跳過慢起音，從已拉開處切入，逐音拉齊音量
        x=samp(B_('violin' if m>=55 else 'cello'),m,d*s.six,1.,a=.02,r=.14,skip=.32); q=x[int(.02*SR):max(int(.08*SR),int(d*s.six*SR))]; x=x/(np.sqrt((q**2).mean())+1e-6)*.15; s.put('solo',x,s.at(b,k)-int(.008*SR)+s.j(3),v,.05)
    def spc(s,b,k,m,v=.7): s.smp('str','spic',b,k,m,.25/s.six,v,-.3,r=.1)
    def brs(s,b,k,d,ch,v=.6): [s.smp('brass','tbn' if m<56 else 'horn',b,k,m,d,v,(m-55)/40,r=.14) for m in ch]
    def tpt(s,b,k,m,d,v=.7,pan=.15): s.smp('brass','trumpet',b,k,m,d,v,pan)
    def fl(s,b,k,m,d,v=.7,pan=.15): s.smp('wind','flute',b,k,m,d,v,pan,r=.1)
    def sax(s,b,k,m,d,v=.8,pan=0.): s.smp('wind','saxophone',b,k,m,d,v,pan,r=.1)
    def hrp(s,b,k,m,v=.6,pan=.3,d=8): s.smp('gtr','harp',b,k,m,d,v,pan,r=.5)
    def chop(s,b,k,m,d,v=.8,vow=0,pan=0.):
        x=saw7(m,d*s.six*.9,1.,.05,.5,.3,(12000,12000,1.),glide=2**(-3/12)); F=[(780,1180,2650),(360,2250,3000),(480,900,2500)][vow%3]; y=sum(sg.sosfilt(sg.butter(2,[f*.88/(SR/2),f*1.12/(SR/2)],'band',output='sos'),x,axis=0)*g for f,g in zip(F,(1.,.8,.5)))*5; s.put('chop',np.tanh(y*.6)*1.4,s.at(b,k),.6*v,pan)
    def rise(s,b0,b1,v=.5,f0=300,f1=9000):
        i,j=s.at(b0),s.at(b1); n=j-i; u=np.arange(n)/n; w=s.r.standard_normal((n,2)); cu=f0*(f1/f0)**u; s.put('fx',np.stack([svf(w[:,c].astype(np.float32),cu,2.2,1) for c in(0,1)],1)*(u**1.8)[:,None],i,v)
    def imp(s,b,v=.7):
        n=int(2.*SR); t=np.arange(n)/SR; s.put('fx',st(np.tanh(1.6*np.sin(2*np.pi*np.cumsum(33+85*np.exp(-t/.09))/SR)*np.exp(-t/.5))),s.at(b),v*.7); s.put('fx',filt(s.r.standard_normal((n,2)),'low',2200)*np.exp(-t/.28)[:,None],s.at(b),v*.25)
    def rev(s,b,v=.5): x=CYM['c'][0][:int(1.4*SR)][::-1]; s.put('fx',x*np.linspace(0,1,len(x))[:,None]**2,s.at(b)-len(x),v)
    # 混音
    def mix(s,G,duck=0.,rel=.16,wet=.3,T=1.6,lufs=-12.,air=0.,tape=False,echo=.25,au=None,ottd=.12):
        B=s.B; P=dict(kick=-14,snare=-18,hat=-29,perc=-25,sub=-22,bass=-19,wall=-22,pad=-28,lead=-19,keys=-20,gtr=-21,str=-25,brass=-25,wind=-20,arp=-28,chop=-24,fx=-27,solo=-20); P.update(G)
        HP=dict(hat=5000,perc=70,bass=35,wall=180,pad=170,lead=220,keys=95,gtr=95,str=150,brass=95,wind=200,arp=280,chop=300,fx=30,solo=180); W=dict(keys=.6,gtr=.75,str=.6,brass=.6,wind=.6,solo=.5)
        for k,x in B.items():
            if np.abs(x).max()<1e-4: continue
            if k in HP: x=filt(x,'high',HP[k])
            if k in W: m=x.mean(1,keepdims=True); x=m+(x-m)*W[k]
            if k=='keys': x=comp(shelf(peak(x,320,-2.5,1.),4500,3.5),-20,2.2,.006,.1,2)
            if k in('str','brass','gtr','wind','solo'): x=shelf(x,4800,3)
            if k in('wall','lead'): x=ott(peak(x,280,-2.5,1.2),.35)
            if k=='bass': x=comp(x,-18,3,.005,.09,3)
            a=np.abs(x).max(1)>1e-3; B[k]=(x*10**(P[k]/20)/np.sqrt((x[a]**2).mean())).astype(np.float32)
        def dk(dep):
            g=np.ones(s.N); n=int(rel*SR); c=1-dep*(1-np.arange(n)/n)**1.4
            for i,v in s.KT:
                q=min(n,s.N-i)
                if q>0: g[i:i+q]=np.minimum(g[i:i+q],1-(1-c[:q])*v)
                z=max(0,i-60); g[z:i]=np.minimum(g[z:i],np.linspace(1,1-dep*v,i-z))
            return g[:,None]
        d1=dk(duck); d2=dk(duck*.55); mel=B['lead']+B['keys']+B['gtr']+B['str']+B['brass']+B['wind']+B['chop']+B['solo']; soft=B['wall']+B['pad']+B['arp']
        plate=verb(mel*.55*wet/.3+soft*.25*wet/.3+B['fx']*.3+B['perc']*.35,T,.02,6500,300,7); room=verb(B['snare']*.45+B['perc']*.2+B['hat']*.05,.6,.004,7000,350,5); ec=pingpong(B['lead']+B['chop']+B['arp']*.8+B['wind']*.5,3*s.six)*echo if echo else 0
        dr=B['kick']+B['snare']+B['hat']+B['perc']+room; dr=.8*dr+.28*comp(dr,-24,3,.006,.12,5); x=(B['sub']+B['bass']+soft)*d1+mel*d2+(plate+ec)*d2+dr+B['fx']
        q=np.sqrt(sg.fftconvolve((x**2).mean(1),np.ones(int(.4*SR))/int(.4*SR),'same').clip(0)); rm=np.percentile(q,80) # 鼓與主奏各自先收尖峰，最後的限幅器才不會拖著整首歌一起沉
        mel=limclean(mel*d2,2.3*rm,.004,.12); dr=limclean(dr,2.7*rm,.0015,.05); x=limclean((B['sub']+B['bass']+soft)*d1,2.4*rm,.006,.15)+mel+(plate+ec)*d2+dr+limclean(B['fx'],1.8*rm)
        if tape: # 磁帶：輕微抖動、悶一點、沙沙聲
            t=np.arange(s.N)/SR; p=np.arange(s.N)+22*np.sin(2*np.pi*.55*t)+5*np.sin(2*np.pi*6.1*t); p=np.clip(p,0,s.N-2); i=p.astype(int); f=(p-i)[:,None]; x=x[i]*(1-f)+x[i+1]*f; x=np.tanh(filt(x,'low',9500)*2.2)/2.2; cr=(s.r.random(s.N)<7e-5)*s.r.uniform(.2,1,s.N); x+=(filt(st(cr),'band',(1200,6500))*.05+filt(s.r.standard_normal((s.N,2)),'band',(700,6000))*.0009)
        x=filt(x,'high',28); m=x.mean(1,keepdims=True); sd=shelf(filt(x-m,'high',130),3500,2.)*1.12; x=m+sd; x=shelf(peak(ott(comp(x/np.abs(x).max(),-16,1.7,.03,.12,1),ottd),3200,-1,1.4),9000,1.8+air)
        if au is not None: g=np.ones(s.N); [g.__setitem__(slice(s.at(a),s.at(z)),v) for a,z,v in au]; x=x*sg.fftconvolve(g,np.ones(3000)/3000,'same')[:,None]
        def fin(g): return limclean(x*g,.79)
        g=1.
        for _ in range(5): y=fin(g); g*=10**((lufs-LUFS(y))/20)
        s.out=fin(g); s.over=20*np.log10(np.abs(x).max()*g/.79); return s.out
def limclean(x,ceil=.79,look=.006,rel=.22): # 乾淨限幅：提早 6 毫秒慢慢收、放開要 0.22 秒，增益不跟著低音波形抖
    from scipy.ndimage import maximum_filter1d,minimum_filter1d
    k=int(look*SR); w=np.hanning(2*k+3)[1:-1]; w/=w.sum()
    for _ in range(2):
        p=np.abs(sg.resample_poly(x,4,1,axis=0)).max(1)[:len(x)*4].reshape(-1,4).max(1); g=np.minimum(1,ceil/np.maximum(p,1e-9)); g=minimum_filter1d(g,2*k+1); h=minimum_filter1d(g,int(.03*SR)); g=1-follow(1-h,0.,np.exp(-1/(rel*SR))); g=np.minimum(sg.fftconvolve(np.pad(g,k,'edge'),w,'valid'),1); x=x*g[:,None]
    return np.clip(x,-ceil*1.02,ceil*1.02)
def LUFS(x):
    y=sg.lfilter([1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,.73248077421585],x,axis=0); y=sg.lfilter([1,-2,1],[1,-1.99004745483398,.99007225036621],y,axis=0); h=int(.1*SR); p=(y**2).sum(1); c=np.concatenate([[0],np.cumsum(p)]); b=np.array([(c[i+4*h]-c[i])/(4*h) for i in range(0,len(p)-4*h,h)]); k=b[b>10**(-6.93)]; k=k[k>k.mean()/10]; return -.691+10*np.log10(k.mean())
