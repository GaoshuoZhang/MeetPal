from pathlib import Path
import json, base64

root = Path(__file__).resolve().parent
assets = json.loads((root.parent / 'assets.json').read_text(encoding='utf-8-sig'))
assets['logo'] = 'data:image/svg+xml;base64,' + base64.b64encode(assets['logo'].replace('#8c352b', '#1558A6').replace('#8C352B', '#1558A6').replace('currentColor', '#1558A6').encode()).decode()
template = (root / 'a-template.html').read_text(encoding='utf-8')
replacements = {
    '#1E3029': '#172B45', '#FBFCF9': '#F5F8FC', '#205C47': '#1558A6',
    '#52635A': '#536479', '#CCD8CF': '#CFD9E6', '#E8F0E9': '#EAF2FC',
    '#8C352B': '#1558A6', '#7A9383': '#8297B1', '#94612D': '#A15600',
    '#dce9df': '#DDEBFC', '#afc0b3': '#A9BCD2', '#1e30290a': '#172b450a',
    '#b7c7bb': '#B5C5D8', '#f0f5ef': '#EBF3FD', '#b8cbbb': '#BBCDE3',
    '-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif': '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC",sans-serif',
    'font-size:18px;--green': 'font-size:18px;--green',
    '像读一张<br>邻里的<br>见面通知': '几点见，<br>在哪碰头，<br>一眼看清。',
    '先看几点、在哪见。<br>同一顺序，一眼找齐。<br>让每次相聚简单一点。': '把附近的相聚排成清单。<br>时间、地点总在同一处，<br>从容找到想去的那一场。',
    '时间和地点，<br>始终在熟悉的位置。': '先读安排，<br>再决定出门。',
    '绿色只强调参加与查看': '海盐蓝标出可操作的入口',
    '附近的活动': '附近有什么好去处',
    '海棠邻里中心附近 · 由近到远': '海棠邻里中心附近 · 离您近的在前',
    '公开小队 · 长期见面计划': '小队计划 · 邻居都能看',
    '下次见面': '下一次碰头',
    '这是一群怎样的伙伴': '在这里一起做什么',
    '共同维护这份计划': '安排有变化，大家商量',
    '接下来几次见面': '接下来的日子',
    '加入小队，保存计划': '加入这个小队',
    '下次见面，从这里找回来。': '找回约好的日子和伙伴。',
    '约邻居一起做点什么': '您想怎么约大家？',
    '先选一种见面方式。': '常常见面，或只约这一次。',
    '建一个小队': '约好以后常见面',
    '发起一次活动': '就约这一次',
    '把常相聚的日子约下来': '以后见面的日子，一起约好',
    '把这一次见面说清楚': '让邻居知道去哪儿找您',
    '公开计划可以直接看。加入、报名和发布前，请先使用演示身份。': '这里的计划谁都能看。要参加或发起时，先选一个演示身份。',
    '先说说想做什么': '想约大家做什么？',
    '谁来接应': '到了找谁',
    '报名参加': '我要报名',
    '定位暂不可用 · 海口市邀约': '没定位到您 · 先看看海口市',
}
for before, after in replacements.items():
    template = template.replace(before, after)
template = template.replace('</style>', '''
/* A: refined type scale and the scan-friendly appointment strip. */
.page-head h1{font-size:1.45rem;line-height:1.42}.invite h2{font-size:1.28rem;font-weight:650}.brand{font-size:1.39rem}.date strong{font-size:1.44rem}.date span{font-weight:500}.schedule .place{font-size:1.06rem}.schedule{padding-top:11px;padding-bottom:11px}.invite-bottom{padding-top:9px;padding-bottom:10px}.mine-panel .screen{height:910px}.team-group .invite-top{padding-top:11px;padding-bottom:9px}.team-group .thumb{height:50px;width:50px}.team-group .invite-bottom{padding-top:8px;padding-bottom:8px}.team-group .invite-bottom br{display:none}.team-group .invite-bottom span:first-child{font-size:.889rem}.team-group .invite-bottom span:first-child{max-width:65%}.proposal{padding-top:12px}.proposal .votes{margin-top:10px}.activity-brief{margin-top:0}.activity-brief div{padding:8px 0}.activity-brief dt{margin-bottom:2px}.main-action{margin-top:16px}.main-action+.section{margin-top:25px}
</style>''')
(root / 'dir-1.html').write_text(template.replace('__ASSETS__', json.dumps(assets, ensure_ascii=False)), encoding='utf-8')
print('Built dir-1.html')
