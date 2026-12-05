from pathlib import Path
import json, base64
root = Path(__file__).parent
assets = json.loads((root.parent / 'assets.json').read_text(encoding='utf-8'))
assets['logo'] = 'data:image/svg+xml;base64,' + base64.b64encode(assets['logo'].replace('currentColor', '#A94718').encode()).decode()
template = (root / 'c-template.html').read_text(encoding='utf-8')
(root / 'dir-3.html').write_text(template.replace('__ASSETS__', json.dumps(assets, ensure_ascii=False)), encoding='utf-8')
print('Built dir-3.html; assets embedded, no runtime dependencies.')
