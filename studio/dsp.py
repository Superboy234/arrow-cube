import numpy as np, numba as nb, scipy.signal as sg, soundfile as sf, glob, os, re
SR=44100; rng=np.random.default_rng(190)
hz=lambda m:440*2**((m-69)/12)
# 素材由 get_samples.py 下載到 samples/；放在別處就用環境變數 SAMPLES 指定
DL=os.path.join(os.environ.get('SAMPLES') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'samples'),'')
def sos(kind,f,order=2,q=None):
    return sg.butter(order,np.array(f)/(SR/2),kind,output='sos')
def filt(x,kind,f,order=2): return sg.sosfilt(sos(kind,f,order),x,axis=0)
def peak(x,f,db,q=1.0):
    A=10**(db/40);w=2*np.pi*f/SR;a=np.sin(w)/(2*q);b=np.array([1+a*A,-2*np.cos(w),1-a*A]);d=np.array([1+a/A,-2*np.cos(w),1-a/A]); return sg.lfilter(b/d[0],d/d[0],x,axis=0)
def shelf(x,f,db,hi=True):
    A=10**(db/40);w=2*np.pi*f/SR;c=np.cos(w);s=np.sin(w)/2*np.sqrt(2);k=2*np.sqrt(A)*s; g=1 if hi else -1
    b=np.array([A*((A+1)+g*(A-1)*c+k),-2*g*A*((A-1)+g*(A+1)*c),A*((A+1)+g*(A-1)*c-k)]);d=np.array([(A+1)-g*(A-1)*c+k,2*g*((A-1)-g*(A+1)*c),(A+1)-g*(A-1)*c-k]); return sg.lfilter(b/d[0],d/d[0],x,axis=0)
# 帶限鋸齒波表：每個八度一張
TN=2048
TAB=np.zeros((11,TN+1),np.float32)
for o in range(11):
    H=max(1,int(20000/(20*2**(o+1)))); ph=np.arange(TN)/TN; s=np.zeros(TN)
    for h in range(1,min(H,TN//2)+1): s+=np.sin(2*np.pi*h*ph)/h*(1 if h<H*.8 else .5)
    TAB[o,:TN]=s*2/np.pi; TAB[o,TN]=TAB[o,0]
@nb.njit(fastmath=True,cache=True)
def osc_bank(freqs,gl,gr,ph,n,TAB,glide,gt):
    L=np.zeros(n,np.float32);R=np.zeros(n,np.float32);TN=TAB.shape[1]-1
    for i in range(len(freqs)):
        f=freqs[i]; o=int(max(0,min(10,np.floor(np.log2(max(f,20.)/20.))))); p=ph[i]*TN; T=TAB[o]
        for k in range(n):
            g=1.+(glide-1.)*np.exp(-k/gt) if glide!=1. else 1.
            j=int(p); a=T[j]+(T[j+1]-T[j])*(p-j); L[k]+=a*gl[i]; R[k]+=a*gr[i]
            p+=f*g*TN/44100.
            while p>=TN: p-=TN
    return L,R
@nb.njit(fastmath=True,cache=True)
def svf(x,cut,res,mode):
    y=np.empty_like(x);a=0.;b=0.
    for i in range(len(x)):
        g=np.tan(np.pi*min(cut[i],20000.)/44100.);k=1./res;d=1./(1.+g*(g+k));v3=x[i]-b;v1=d*(a+g*v3);v2=b+g*v1;a=2*v1-a;b=2*v2-b
        y[i]=v2 if mode==0 else (v1 if mode==1 else x[i]-k*v1-v2)
    return y
# Szabo〈How to Emulate the Super Saw〉實測係數
DET=np.array([-.11002313,-.06288439,-.01952356,0,.01991221,.06216538,.10745242]); 
def saw7(m,d,v=1.,amt=.14,mix=.75,width=1.,cut=(9000,3500,.25),res=.8,a=.004,r=.06,glide=1.,sub=0.):
    n=int((d+r)*SR); f=hz(m); c=-.55366*mix+.99785; s=-.73764*mix**2+1.2841*mix+.044372
    g=np.array([s,s,s,c,s,s,s]); pan=np.array([-1,.7,-.35,0,.35,-.7,1])*width
    fr=f*(1+DET*amt); L,R=osc_bank(fr,(g*np.sqrt((1-pan)/2)).astype(np.float32),(g*np.sqrt((1+pan)/2)).astype(np.float32),rng.random(7),n,TAB,glide,.02*SR)
    t=np.arange(n)/SR; cu=cut[1]+(cut[0]-cut[1])*np.exp(-t/cut[2]); x=np.stack([svf(L,cu,res,0),svf(R,cu,res,0)],1)
    x=filt(x,'high',max(60,f*.8)); e=np.minimum(1,t/a)*np.clip((d+r-t)/r,0,1); return x*e[:,None]*v*.5
@nb.njit(fastmath=True,cache=True)
def follow(x,at,rl):
    y=np.empty_like(x);e=0.
    for i in range(len(x)):
        v=x[i]; e=(at if v>e else rl)*(e-v)+v; y[i]=e
    return y
def env(x,at,rl): return follow(np.abs(x).max(1).astype(np.float64),np.exp(-1/(at*SR)),np.exp(-1/(rl*SR)))
def comp(x,th,ratio,at,rl,mk=0,key=None):
    e=20*np.log10(env(x if key is None else key,at,rl)+1e-9); g=np.minimum(0,(th-e)*(1-1/ratio))+mk; return x*(10**(g/20))[:,None]
def ott(x,depth,lo=110,hi=2600,T=(-20,-22,-26),up=.45,down=.65):
    a=filt(x,'low',lo,4);c=filt(x,'high',hi,4);b=x-a-c; out=0
    for z,t in zip((a,b,c),T):
        e=20*np.log10(env(z,.004,.11)+1e-7); g=np.where(e>t,(t-e)*down,np.minimum(12,(t-e)*up)*np.clip((e+62)/20,0,1)); out=out+z*(10**(g*depth/20))[:,None]
    return out
def limit(x,ceil=.89,look=.0015,rl=.045):
    k=int(look*SR); p=np.abs(sg.resample_poly(x,4,1,axis=0)).max(1)[:len(x)*4].reshape(-1,4).max(1); from scipy.ndimage import maximum_filter1d
    pk=maximum_filter1d(p,2*k+1); g=np.minimum(1,ceil/np.maximum(pk,1e-9)); inv=follow(1-g,0.,np.exp(-1/(rl*SR))); g=1-inv; w=np.hanning(2*k+1);w/=w.sum(); g=np.minimum(g,1); g=sg.fftconvolve(g,w,'same'); return np.clip(x*g[:,None],-ceil,ceil)
def verb(x,T=1.8,pre=.018,damp=5500,hp=250,seed=3):
    r=np.random.default_rng(seed); n=int(T*1.4*SR); t=np.arange(n)/SR; ir=r.standard_normal((n,2))
    lo=filt(ir,'low',damp,1)*np.exp(-6.9*t/T)[:,None]; hi=(ir-filt(ir,'low',damp,1))*np.exp(-6.9*t/(T*.35))[:,None]; ir=filt(lo+.8*hi,'high',hp); ir[:int(.004*SR)]*=.3
    ir=np.vstack([np.zeros((int(pre*SR),2)),ir]); ir/=np.sqrt((ir**2).sum(0)); m=x; return np.stack([sg.fftconvolve(m[:,c],ir[:,c])[:len(x)] for c in(0,1)],1)
def pingpong(x,d,fb=.42,n=6,hp=400,lp=5000):
    y=np.zeros_like(x); m=filt(filt(x,'high',hp),'low',lp); k=int(d*SR); 
    for i in range(1,n+1):
        if i*k>=len(x): break
        s=m[:-i*k]*fb**(i-1); y[i*k:]+= s[:,::-1]*np.array([1,.35]) if i%2 else s*np.array([.35,1])
    return y
# ── 取樣 ──
def load(f,mono=False):
    x,s=sf.read(f,always_2d=True); x=x if x.shape[1]==2 else np.repeat(x,2,1); assert s==SR,(f,s)
    p=np.abs(x).max(); i=np.argmax(np.abs(x).max(1)>p*.02); return (x[max(0,i-40):]/p).astype(np.float32)
NM={'C':0,'C#':1,'D':2,'D#':3,'E':4,'F':5,'F#':6,'G':7,'G#':8,'A':9,'A#':10,'B':11}
def bank(pat,rx):
    o={}
    for f in glob.glob(DL+'m*/package/VSCO-2-CE/'+pat):
        m=re.search(rx,os.path.basename(f))
        if m: o[NM[m[1]]+12*(int(m[2])+2)]=load(f)
    return o
PIANO={21+2*int(re.search(r'rr1_(\d+)',f)[1]):load(f) for f in glob.glob(DL+'m*/package/VSCO-2-CE/Keys/Upright Piano/*.wav')}
VLN=bank('Strings/Violin Section/susVib/*_v2.wav',r'_([A-G]#?)(\d)_v2'); CEL=bank('Strings/Cello Section/susvib/*_v3_1.wav',r'_([A-G]#?)(\d)_v3'); SPIC=bank('Strings/Cello Section/spic/*_v2_RR1.wav',r'_([A-G]#?)(\d)_v2'); SPIC2=bank('Strings/Cello Section/spic/*_v2_RR2.wav',r'_([A-G]#?)(\d)_v2')
HORN=bank('Brass/F Horn/sus/*_v3_1.wav',r'_([A-G]#?)(\d)_v3'); TBN=bank('Brass/Tenor Trombone/sus/*_v3_1.wav',r'_([A-G]#?)(\d)_v3')
TIMP=[load(f) for f in sorted(glob.glob(DL+'m*/package/VSCO-2-CE/Percussion/Timpani/*rr1*.wav'))]; BD=load(glob.glob(DL+'m*/package/VSCO-2-CE/VSCO 1 Percussion/drums/**/bdrum_fff_1.wav',recursive=True)[0])
def samp(bk,m,d,v=1,a=.002,r=.12,skip=0.):
    k=min(bk,key=lambda z:abs(z-m)); x=bk[k]; rt=2**((m-k)/12); n=int(min((len(x)/SR-skip)/rt-.01,d+r)*SR); p=skip*SR+np.arange(n)*rt; i=p.astype(int); fr=(p-i)[:,None]; y=x[i]*(1-fr)+x[np.minimum(i+1,len(x)-1)]*fr
    t=np.arange(n)/SR; e=np.minimum(1,t/a); q=t>d; e[q]*=np.clip(1-(t[q]-d)/r,0,1)**1.5; return y*e[:,None]*v
def pitch_of(x):
    y=x[int(.3*SR):int(.3*SR)+16384].mean(1); y=y-y.mean(); c=np.fft.irfft(np.abs(np.fft.rfft(y,65536))**2); lo=int(SR/1200); k=lo+np.argmax(c[lo:int(SR/50)]); return 69+12*np.log2(SR/k/440)
if __name__=='__main__':
    for n,b in dict(PIANO=PIANO,VLN=VLN,CEL=CEL,SPIC=SPIC,HORN=HORN,TBN=TBN).items(): print(n,len(b),{k:round(pitch_of(b[k])-k,1) for k in sorted(b)[::3]})
    print([round(pitch_of(t),1) for t in TIMP],len(BD)/SR)
    import time; t=time.time(); saw7(79,.3); print(time.time()-t); t=time.time(); saw7(79,.3); print(time.time()-t)
