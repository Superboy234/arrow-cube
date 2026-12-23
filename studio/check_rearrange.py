# 每段：旋律突出度(dB，旋律頻帶對其他)、旋律音高是否為最強音的比例、單聲道損失
import sys,json,numpy as np,soundfile as sf,os
from concurrent.futures import ThreadPoolExecutor as E
def one(id):
    J=json.load(open(f'out/rearrange/{id}.json')); y,sr=sf.read(f'out/rearrange/{id}.wav',dtype='float32'); m=y.mean(1); ml=10*np.log10((m**2).mean()/((y**2).mean())); R={}
    N=16384; w=np.hanning(4096); f=np.fft.rfftfreq(N,1/sr); hi=(f>250)&(f<6000)
    for t,st,p,d in J['lead']:
        i=int(t*sr)+1200; q=m[i:i+4096]
        if len(q)<4096: continue
        F=np.abs(np.fft.rfft(q*w,N))**2; f0=440*2**((p-69)/12); k=np.zeros(len(f),bool)
        for h in(1,2,3,4): k|=abs(f-f0*h)<f0*h*.018+5
        k|=abs(f-f0/2)<f0*.01+5
        a=F[k&hi].sum();b=F[~k&hi].sum(); s=[x['name'] for x in J['sections'] if x['time']<=t+.05][-1]; R.setdefault(s,[]).append(10*np.log10(a/b))
    return f"{id:11s} mono {ml:4.1f} | "+' '.join(f"{s}:{np.median(v):.0f}" for s,v in R.items())
ids=[i for i in (sys.argv[1:] or 'noon soda prism edge pixel plane skyline drive rain shore bazaar wheat orbit boss whitenight overload lantern abyss masquerade stampede circuit comet'.split()) if os.path.exists(f'out/rearrange/{i}.json')]
with E(3) as e: [print(r) for r in e.map(one,ids)]
