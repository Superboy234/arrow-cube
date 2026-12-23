# 正拍站不站得住：python check_beat.py 音檔.wav [BPM]。每一段的正拍都要比反拍響，尤其是開頭
import soundfile as sf,numpy as np,scipy.signal as sg,sys
x,SR=sf.read(sys.argv[1]); m=x.mean(1); six=60/float(sys.argv[2] if len(sys.argv)>2 else 190)/4; f,t,Z=sg.stft(m,SR,nperseg=1024,noverlap=896); M=np.log1p(200*np.abs(Z)); fl=np.maximum(0,np.diff(M,axis=1)).sum(0); tt=t[1:]
g=lambda b,s:fl[(tt>(b*16+s)*six-.02)&(tt<(b*16+s)*six+.02)].max()
for a,z in((0,2),(2,4),(4,6),(6,8),(8,12)): print(f"小節{a}-{z}: 正拍 {np.mean([g(b,s) for b in range(a,z) for s in(0,4,8,12)]):.0f} 反拍 {np.mean([g(b,s) for b in range(a,z) for s in(2,6,10,14)]):.0f} 其他 {np.mean([g(b,s) for b in range(a,z) for s in range(1,16,2)]):.0f}")
