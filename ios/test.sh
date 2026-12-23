#!/bin/bash
# 在模擬器開兩次 App：第一次玩一局並截圖，第二次確認進度還在。
set -euo pipefail
ID=io.github.superboy234.arrowcube APP=ios/build/sim/Payload/ArrowCube.app
DEV=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print([x['udid'] for k in sorted(d) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')][-1])")
xcrun simctl boot "$DEV" || true; xcrun simctl bootstatus "$DEV" -b >/dev/null; xcrun simctl install "$DEV" "$APP"
RES=$(xcrun simctl get_app_container "$DEV" $ID data)/Documents/test.json
run() {
  touch ios/build/mark
  SIMCTL_CHILD_ARROW_TEST=1 xcrun simctl launch --terminate-running-process "$DEV" $ID
  for _ in $(seq 60); do [ "$RES" -nt ios/build/mark ] && break; sleep 2; done
  xcrun simctl io "$DEV" screenshot "ios/build/shot$1.png"; cat "$RES"; echo; cp "$RES" "ios/build/run$1.json"
}
run 1; sleep 3; run 2
python3 - <<'P'
import json
a, b = (json.load(open(f'ios/build/run{i}.json')) for i in (1, 2))
for r in (a, b): assert r['home'] and r['gl'] and r['native'] and r['saved'] and r['sent'] >= 5, r
assert b['before'] and b['total'] > a['total'], '重開後進度不見了'
print('iOS 模擬器測試通過')
P
