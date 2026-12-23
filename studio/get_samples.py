# 下載取樣素材（約 330 MB）：python get_samples.py。用 npm 登記的雜湊驗證內容
import base64, hashlib, io, os, tarfile, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
PACKS = {'m1': ('https://registry.npmjs.org/@minicut/music-samples-1/-/music-samples-1-1.0.0.tgz', 'sha512-DIUjmXIgTzib3fxJ4sHPWRfDsabTB/ye+DY3o0rb/wABJPyKmoWFsY6pDMICWDwNq3bVhJx/UpuJ9BViWxrZcg=='),
         'm2': ('https://registry.npmjs.org/@minicut/music-samples-2/-/music-samples-2-1.0.0.tgz', 'sha512-TETf6WB3y8GYYPDMOE9NWZjXsg4coqSOfr/5USmDjRxztzfD6Kf5obuZlKy5IKbKrjhLwyaWUKr6p9wy3tIeIQ==')}
# 重編包用的樂器（tonejs-instruments）。授權見 HANDOFF.md
PACKS['tj/guitar-nylon'] = ('https://registry.npmjs.org/tonejs-instrument-guitar-nylon-mp3/-/tonejs-instrument-guitar-nylon-mp3-1.1.1.tgz', 'sha512-HXSTXWo+vXY9J20xoq4Z9gYpy6loZT0uj/WRzkMU5UP7WKjZC5pz0nQtDm2ySrtC9LpiGneSrX550a1FziUScw==')
PACKS['tj/guitar-acoustic'] = ('https://registry.npmjs.org/tonejs-instrument-guitar-acoustic-mp3/-/tonejs-instrument-guitar-acoustic-mp3-1.1.2.tgz', 'sha512-+24Jd7q2IVeR+y0yxB9oaujXFv/1gpfzbbLn3FZBQ6Fw0AWDO1CI8qM0l4YCN/4w60/cZMIT5laQ3PYB/ZN6jQ==')
PACKS['tj/guitar-electric'] = ('https://registry.npmjs.org/tonejs-instrument-guitar-electric-mp3/-/tonejs-instrument-guitar-electric-mp3-1.1.1.tgz', 'sha512-DMA0dq6KI5lMA3Eo32kbKfMKgtDwWCNzXnlzhh+p5KTsY+84ySCsSbpeVU66wqcdXEOp+7zPvRzb0GorMDvP5A==')
PACKS['tj/bass-electric'] = ('https://registry.npmjs.org/tonejs-instrument-bass-electric-mp3/-/tonejs-instrument-bass-electric-mp3-1.1.2.tgz', 'sha512-S/dDtLMnyfS4+izpBAZBwHHKwJ2j6lOy+h6iFxQlQETUeHomtvTuQxs/UR8VYpQ7FEAeYgFVdjE1LPpeI3wL/w==')
PACKS['tj/contrabass'] = ('https://registry.npmjs.org/tonejs-instrument-contrabass-mp3/-/tonejs-instrument-contrabass-mp3-1.1.2.tgz', 'sha512-05kjiRsBEnSHLgadYTpES5gyBtJ1Sue0QWLjmqs3+lmonzSHLxIOGlDHyY6a8k6VPMDEHnSAtYYpvYq6cmrlXw==')
PACKS['tj/flute'] = ('https://registry.npmjs.org/tonejs-instrument-flute-mp3/-/tonejs-instrument-flute-mp3-1.1.2.tgz', 'sha512-Uao4DCUYMjAiQHVDryjDT/hIn/zkVGNETwlyrojTGGVZhKBVv/2TzRFq8m/5H8Qj7OLUuBXTPYW1pQFfOj67Jg==')
PACKS['tj/saxophone'] = ('https://registry.npmjs.org/tonejs-instrument-saxophone-mp3/-/tonejs-instrument-saxophone-mp3-1.1.2.tgz', 'sha512-PR/BjxQN0FX4uuucSO4jdMLP3C3OCbiCTitHX2z4XzKbpl6b8God+B6nDxz9fKUKAMflUMOVwSHj2yAEwIr+dA==')
PACKS['tj/harp'] = ('https://registry.npmjs.org/tonejs-instrument-harp-mp3/-/tonejs-instrument-harp-mp3-1.1.1.tgz', 'sha512-6WGOpdjYu8ak1Pu3FXNtpEFGHMXSBEyjIwRKpjrjzo7CAJqyVQzUC1eSH1MXMPujpCwl5iUyKmft6p2DEc40tg==')
PACKS['tj/trumpet'] = ('https://registry.npmjs.org/tonejs-instrument-trumpet-mp3/-/tonejs-instrument-trumpet-mp3-1.1.2.tgz', 'sha512-PkaR9InScwjl/56nXI6UINxcSIGU26w2yV6Z24vP6P4yJ6gxiOluRBLhzzQYrheh6KMbG9q+bLJ1wJ/yWfbvxw==')
for name, (url, integrity) in PACKS.items():
    out = os.path.join(HERE, 'samples', name)
    if os.path.isdir(out): print(name, '已經有了，跳過'); continue
    print('下載', url); data = urllib.request.urlopen(url).read(); algo, want = integrity.split('-', 1)
    assert base64.b64encode(hashlib.new(algo, data).digest()).decode() == want, name + ' 雜湊不符，請重新下載'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data)) as t: t.extractall(out + '.tmp', filter='data')
    os.rename(out + '.tmp', out); print(name, '完成')
