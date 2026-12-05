const fs = require('fs');
const path = require('path');
const root = __dirname;
const assets = JSON.parse(fs.readFileSync(path.join(root,'../assets.json'),'utf8'));
assets.logo='data:image/svg+xml;base64,'+Buffer.from(assets.logo.replace('currentColor','#8D3156')).toString('base64');
const template = fs.readFileSync(path.join(root,'b-template.html'),'utf8');
fs.writeFileSync(path.join(root,'dir-2.html'),template.replace('__ASSETS__',JSON.stringify(assets)));
console.log('Built dir-2.html, '+fs.statSync(path.join(root,'dir-2.html')).size+' bytes');
