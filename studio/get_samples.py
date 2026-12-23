# 下載取樣素材（約 300 MB，CC0）：python get_samples.py。用 npm 登記的雜湊驗證內容
import base64, hashlib, io, os, tarfile, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
PACKS = {'m1': ('https://registry.npmjs.org/@minicut/music-samples-1/-/music-samples-1-1.0.0.tgz', 'sha512-DIUjmXIgTzib3fxJ4sHPWRfDsabTB/ye+DY3o0rb/wABJPyKmoWFsY6pDMICWDwNq3bVhJx/UpuJ9BViWxrZcg=='),
         'm2': ('https://registry.npmjs.org/@minicut/music-samples-2/-/music-samples-2-1.0.0.tgz', 'sha512-TETf6WB3y8GYYPDMOE9NWZjXsg4coqSOfr/5USmDjRxztzfD6Kf5obuZlKy5IKbKrjhLwyaWUKr6p9wy3tIeIQ==')}
for name, (url, integrity) in PACKS.items():
    out = os.path.join(HERE, 'samples', name)
    if os.path.isdir(out): print(name, '已經有了，跳過'); continue
    print('下載', url); data = urllib.request.urlopen(url).read(); algo, want = integrity.split('-', 1)
    assert base64.b64encode(hashlib.new(algo, data).digest()).decode() == want, name + ' 雜湊不符，請重新下載'
    with tarfile.open(fileobj=io.BytesIO(data)) as t: t.extractall(out + '.tmp', filter='data')
    os.rename(out + '.tmp', out); print(name, '完成')
