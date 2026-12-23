"""把離線製作的曲子（studio/deliver/<代號>/score.json）轉成遊戲吃的 src/tracks/<代號>.ts。
用法：python3 tools/score.py score.json src/tracks/critical.ts"""
import json, sys
d = json.load(open(sys.argv[1], encoding='utf8')); S, n = d['steps'], len(d['bars'])
def hit(v):  # 0 沒聲音、6～9 鼓點（力道）、A 銅鈸
    return 'A' if v.get('crash', 0) >= 0.6 else str(6 + round(3 * min(1, max(v.get('kick', 0), v.get('snare', 0), v.get('punch', 0))))) if v else '0'
rows = []
for b in range(n):
    m = [[s - b * S, p] for s, p, _ in d['lead'] if b * S <= s < (b + 1) * S]
    h = ''.join(hit(d['hits'].get(str(b * S + k), {})) for k in range(S)).rstrip('0')
    rows.append('  ' + json.dumps([d['bars'][b]['c'], d['bars'][b]['b'], m, h], separators=(',', ':')).replace('"', "'") + ',')
open(sys.argv[2], 'w', encoding='utf8').write(f"""// 由 tools/score.py 產生，不要手改。每小節：和弦、低音、主奏 [第幾格, 音高]、鼓點（一格一字，0 沒有、6～9 力道、A 銅鈸）。
export const SCORE: [number[], number, [number, number][], string][] = [
""" + '\n'.join(rows) + '\n];\n')
print(n, '小節')
