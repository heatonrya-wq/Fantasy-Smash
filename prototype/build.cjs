const fs=require('node:fs')
const read=f=>fs.readFileSync(__dirname+'/'+f,'utf8')
const data=JSON.parse(read('data.json'))
const files={STYLE:read('arcade.css'),SEASON:read('season.js'),GUIDE:read('guide.js'),APP:read('app.js'),DATA:JSON.stringify(data).replaceAll('<','\\u003c')}
fs.writeFileSync(__dirname+'/index.html',read('shell.html').replace(/\/\*(STYLE|SEASON|GUIDE|APP|DATA)\*\//g,(_,k)=>files[k]))
