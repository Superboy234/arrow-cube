"""重編包的樂譜：音檔是 studio/ 離線做好的，遊戲還要知道每小節的和弦、旋律與鼓點，音效才會和諧、譜面才會踩拍。
用假的樂器把 studio/rearrange.py 跑一遍，記下每一下打在哪一格，不必安裝它的套件，也不必從音檔猜。
重編或加歌之後重跑：python3 tools/rearrange.py；輸出 src/tracks/rearrange/<代號>.json"""
import json, os, re, sys, types, collections
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); src = root + '/studio/deliver/rearrange'; out = root + '/src/tracks/rearrange'
class Any:
    """什麼都答應的替身：算術、索引、呼叫都回自己"""
    def __call__(s, *a, **k): return s
    def __getattr__(s, k): return s
    def __getitem__(s, k): return s
    def __iter__(s): return iter(()) # 少了這行，拿它當清單走訪會永遠走不完
    __add__ = __radd__ = __mul__ = __rmul__ = __sub__ = __rsub__ = __truediv__ = __rtruediv__ = __lt__ = __gt__ = __neg__ = __pow__ = __call__
# 大鼓、小鼓這類聽得出一下一下的，跟只算墊底的；踩鈸太密，不算
DRUM = dict(k=(1, .5), sn=(1, .5), cl=(1, .4), taiko=(1, .5), tom=(1, .4)); SOFT = {'rim', 'gh', 'pno', 'eg', 'ep', 'wall', 'brs', 'fmb', 'cb', 'eb', 'smp', 'strum', 'ny', 'ag', 'spc', 'reese'}
class Fake:
    def __init__(s, id, bpm, steps, swing, bars, *_): s.id, s.bpm, s.st, s.sw, s.bars, s.kit, s.r, s.N, s.B = id, bpm, steps, swing, bars, {}, Any(), Any(), collections.defaultdict(Any); s.six = 15 / bpm; s.hit = collections.defaultdict(float)
    def mark(s, b, k, v):
        i = round(b * s.st + k)
        if abs(b * s.st + k - i) < .05 and 0 <= i < s.bars * s.st: s.hit[i] = max(s.hit[i], v)
    def at(s, b, k=0.): return round((b * s.st + k) * s.six * 44100)
    def cr(s, b, v=.5, i=0): s.mark(b, 0, 1.)
    def roll(s, b, a, z, v0, v1, dv=1.):
        k = a
        while k < z: s.mark(b, k, .7); k += dv
    def fill(s, b, kind=0, v=.8): [s.mark(b, s.st - (8 if kind == 2 else 4) + i, .7) for i in range(0, 8 if kind == 2 else 4, 2 if kind == 2 else 1)]
    def __getattr__(s, n):
        def f(*q, **kw):
            b, k, *a = [*q[{'strum': 1, 'smp': 2}.get(n, 0):], 0, 0][:max(2, len(q))] # 刷和弦與取樣前面多帶樂器名
            if n in DRUM: v = a[1] if n == 'tom' and len(a) > 1 else kw.get('v', a[0] if a and n != 'tom' else .8); s.mark(b, k, min(.9, .6 + .3 * float(v)) if float(v) >= DRUM[n][1] else .4)
            elif n in SOFT and isinstance(k, (int, float)): s.mark(b, k, .3)
        s.__dict__[n] = f; return f
kit = types.ModuleType('kit'); kit.__dict__.update(np=Any(), sg=Any(), sf=Any(), SR=44100, kick=Any(), KITS=collections.defaultdict(Any), Song=Fake); sys.modules['kit'] = kit
sys.path.insert(0, root + '/studio'); sys.dont_write_bytecode = True; import rearrange as R
for n in re.findall(r'^(?:def |class )?(\w+)', ''.join(open(f'{root}/studio/{f}.py', encoding='utf8').read() for f in ('kit', 'dsp')), re.M): R.__dict__.setdefault(n, Any()) # 工具檔有的名字都給替身
os.makedirs(out, exist_ok=True)
for f in sorted(os.listdir(src)):
    if not f.endswith('.json'): continue
    d = json.load(open(f'{src}/{f}')); id = d['id']; S, _ = R.FN[id](); n = d['steps']; assert (S.bars, S.st, S.bpm) == (d['bars'], n, d['bpm']), id; assert [[x.lab, x.b] for x in S.xs if x.first] == [[s['name'], s['bar']] for s in d['sections']], id
    m = [[] for _ in range(d['bars'])]; [m[s // n].append([s % n, p]) for _, s, p, _ in d['lead']]; ch = lambda v: 'A' if v >= 1 else str(int(v * 10 + .01))
    bars = [[x.c, x.r, m[x.b], ''.join(ch(S.hit.get(x.b * n + k, 0)) for k in range(n)), *([[x.h[0], x.h[1]]] if x.h else [])] for x in S.xs]
    json.dump(dict(bpm=d['bpm'], steps=n, swing=d['swing'], end=d['end'], sections=[[s['name'], s['bar']] for s in d['sections']], bars=bars), open(f'{out}/{f}', 'w'), separators=(',', ':')); print(id, len(bars), os.path.getsize(f'{out}/{f}'), bars[len(bars) // 3][2][:3], bars[len(bars) // 3][3])
