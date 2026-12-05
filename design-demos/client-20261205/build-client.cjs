// Compose the approved B discovery cards with the unchanged C page renderers.
const fs = require('fs');
const path = require('path');
const root = __dirname;
let template = fs.readFileSync(path.join(root, 'c-template.html'), 'utf8');
const assets = JSON.parse(fs.readFileSync(path.join(root, '../assets.json'), 'utf8'));
assets.logo = 'data:image/svg+xml;base64,' + Buffer.from(assets.logo.replace('currentColor', '#A94718')).toString('base64');
function replaceOnce(from, to) {
  if (template.split(from).length !== 2) throw new Error('Expected one source anchor: ' + from.slice(0, 60));
  template = template.replace(from, to);
}
replaceOnce('<title>老友来 · 看图赴约</title>', '<title>老友来 · 客户端原型</title>');
replaceOnce("const KEY='meetpal-client-20261205-c-v1';", "const KEY='meetpal-client-20261205-selected-v1';");
replaceOnce('</style>', '\n' + fs.readFileSync(path.join(root, 'client-card.css'), 'utf8') + '\n</style>');
replaceOnce('function discover(){', fs.readFileSync(path.join(root, 'client-card.js'), 'utf8') + '\nfunction discover(){');
replaceOnce("list.map(card).join('')", "list.map(indexedCard).join('')");
replaceOnce('<span class="letter">C</span>看图赴约', '老友来客户端');
replaceOnce('<strong>看一眼，认出喜欢的事。</strong><br>象棋、步道、钓鱼，一幅小图带路；<br>几点见、哪里见，放在最清楚的位置。', '<strong>活动用日期索引，见面信息一眼找到。</strong><br>B的列表布局，结合C的整体界面。<br>点开卡片，继续体验加入、报名和发起。');
replaceOnce('三方向初稿 · 人物、地点、距离与活动数据均为虚构演示', '选定组合原型 · 人物、地点、距离与活动数据均为虚构演示');
replaceOnce('__ASSETS__', JSON.stringify(assets));
fs.writeFileSync(path.join(root, 'client.html'), template);
console.log('Built client.html: B date cards + C pages, self-contained.');
