"""把粉圓體（Huninn, OFL）子集化成介面實際用到的字。改了文案後重跑：python3 tools/font.py"""
import glob, os, re, tempfile
from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
root = os.path.join(os.path.dirname(__file__), '..')
text = ''.join(open(f, encoding='utf8').read() for f in [*glob.glob(root + '/src/*.ts'), root + '/index.html'])
want = {ord(c) for c in text if ord(c) > 32} | set(range(33, 127))
parts, seen = [], set()
tmp = tempfile.mkdtemp()
for f in sorted(glob.glob(root + '/node_modules/@fontsource/huninn/files/*.woff2')):
    font = TTFont(f); have = (set(font.getBestCmap()) & want) - seen
    if not have: continue
    seen |= have
    o = subset.Options(); o.layout_features = []; o.hinting = False; o.notdef_outline = True
    s = subset.Subsetter(o); s.populate(unicodes=have); s.subset(font); font.flavor = None
    p = f'{tmp}/{len(parts)}.ttf'; font.save(p); parts.append(p)
m = Merger().merge(parts); m.flavor = 'woff2'; m.save(root + '/src/huninn.woff2')
print(len(seen), 'glyphs', os.path.getsize(root + '/src/huninn.woff2'), 'bytes; missing:', ''.join(chr(c) for c in want - seen))
