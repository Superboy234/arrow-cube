"""把粉圓體（Huninn, OFL）子集化成介面實際用到的字。改了文案後重跑：python3 tools/font.py
分三份依序下載：boot 是標題與標語，直接寫進 HTML；home 是首頁其他的字，跟程式一起下載；rest 是剩下的，首頁出來後才下載。
建置時會檢查有沒有漏字（vite.config.ts 的 fontCheck）。"""
import glob, os, re, tempfile
from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
root = os.path.join(os.path.dirname(__file__), '..'); src = root + '/src'
# 首頁看得到的文案；漏列的字只會讓 rest 提早下載，不會缺字
HOME = 'level play resume daily free freeD levels streak done flat pic cube fold rush rushD rush0 look round candy paper neon metal glass medals career m0 mlock mpair mturn mvolley mreverse mboss'.split()
bare = lambda s: re.sub(r'(?<![:\w"\'`])//[^\n]*', '', re.sub(r'/\*[\s\S]*?\*/', '', s))  # 註解裡的字不會顯示
code = {f: bare(open(f, encoding='utf8').read()) for f in sorted(glob.glob(src + '/**/*.ts', recursive=True))}
def say(k):
    m = re.search(rf"(?<!\w){k}: \['((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'\]", code[src + '/i18n.ts']); assert m, f'i18n.ts 沒有 {k}'
    return m[1] + m[2]
chars = lambda s: {ord(c) for c in s if c.isprintable()}
boot = chars('箭頭方塊' + say('tagline')); home = (set(range(32, 127)) | chars('★' + ''.join(map(say, HOME)))) - boot
want = set(range(32, 127)) | chars(''.join(code.values())); rest = want - boot - home

parts, seen, tmp = [], set(), tempfile.mkdtemp()
def cut(font, have, out, flavor=None):
    o = subset.Options(); o.layout_features = []; o.hinting = False; o.notdef_outline = True
    s = subset.Subsetter(o); s.populate(unicodes=have); s.subset(font); font.flavor = flavor; font.save(out); return out
for f in sorted(glob.glob(root + '/node_modules/@fontsource/huninn/files/*.woff2')):
    font = TTFont(f); have = (set(font.getBestCmap()) & want) - seen
    if have: seen |= have; parts.append(cut(font, have, f'{tmp}/{len(parts)}.ttf'))
Merger().merge(parts).save(f'{tmp}/all.ttf')

def ranges(u):
    out = []
    for c in sorted(u):
        if out and out[-1][1] == c - 1: out[-1][1] = c
        else: out.append([c, c])
    return ','.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in out)
css = f"/* 由 tools/font.py 產生，不要手改。收錄：{''.join(map(chr, sorted(c for c in want if c > 126)))} */\n"
for name, u in [('rest', rest), ('home', home), ('boot', boot)]:  # 後寫的優先，所以 rest 不必列範圍
    p = cut(TTFont(f'{tmp}/all.ttf'), u & seen, f'{src}/huninn-{name}.woff2', 'woff2')
    css += f'@font-face {{ font-family: "Huninn"; src: url("./huninn-{name}.woff2{"?inline" if name == "boot" else ""}") format("woff2"); font-display: swap;' + ('' if name == 'rest' else f' unicode-range: {ranges(u)};') + ' }\n'
    print(name, len(u & seen), 'glyphs', os.path.getsize(p), 'bytes')
open(src + '/font.css', 'w', encoding='utf8').write(css)
print('missing:', ''.join(chr(c) for c in sorted(want - seen)))
