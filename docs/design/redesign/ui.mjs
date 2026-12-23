import {chromium} from '/opt/node-tools/node_modules/playwright/index.mjs'
import fs from 'fs'
const D='/tmp/claude-0/s/375813672503/scratchpad/design'
const ic=(n,s=32,st='')=>`<img class=px src="art/${n}${s}.png" width=${s} height=${s} style="${st}">`
const css=`
@font-face{font-family:Px;src:url(fonts/Jersey10-Regular.ttf)}
@font-face{font-family:Ro;font-weight:400;src:url(fonts/roboto-latin-400-normal.woff2)}
@font-face{font-family:Ro;font-weight:500;src:url(fonts/roboto-latin-500-normal.woff2)}
@font-face{font-family:Ro;font-weight:700;src:url(fonts/roboto-latin-700-normal.woff2)}
*{box-sizing:border-box;margin:0}body{width:412px;height:892px;background:#0f0d1f;color:#f4f1ff;font:400 15px/20px Ro;overflow:hidden;position:relative}
.px{image-rendering:pixelated;display:block}
.f{border:12px solid;border-image-slice:6 fill;border-image-repeat:stretch;image-rendering:pixelated}
${['panel','panel2','btn','press','inset','focus','hot','amber','rose','violet','card','cardon'].map(x=>`.f-${x}{border-image-source:url(art/frame-${x}.png)}`).join('')}
.t{font:24px/24px Px;letter-spacing:.3px}.h{font:20px/20px Px;letter-spacing:.3px;color:#aaa5d8}
.row{display:flex;align-items:center}.c{display:flex;align-items:center;justify-content:center}
.status{position:absolute;top:0;left:0;right:0;height:32px;padding:0 18px;display:flex;justify-content:space-between;align-items:center;font:500 13px Ro;z-index:9}
.bat{width:22px;height:11px;border:2px solid #f4f1ff;padding:1px}.bat i{display:block;height:100%;width:80%;background:#f4f1ff}
.bottom{position:absolute;left:0;right:0;bottom:0;height:88px;background:#1a1733;box-shadow:0 -2px #3b366e,0 -4px #07060f;display:flex;justify-content:space-around;padding:4px 6px 0;z-index:5}
.bb{width:72px;height:60px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font:500 12px/14px Ro;color:#aaa5d8}
.pill{position:absolute;bottom:7px;left:146px;width:120px;height:4px;background:#7f79bd}
.addr{height:60px;padding:0 6px;display:flex;align-items:center}
.tile{width:84px;display:flex;flex-direction:column;align-items:center;gap:6px;font:500 13px/16px Ro}
.tile .f{width:64px;height:64px}.tile .f img{margin:-12px}
.badge{font:20px/16px Px;color:#07060f}
`
const status=`<div class=status><span>9:41</span><div class=row style="gap:6px"><svg width=16 height=12><path d="M0 12h3V8H0zM5 12h3V5H5zM10 12h3V1h-3z" fill="#f4f1ff"/></svg><div class=bat><i></i></div></div></div>`
const bottom=(o={})=>`<div class=bottom>
<div class=bb>${ic('back',24)}Back</div><div class=bb style="opacity:.38">${ic('forward',24)}Forward</div>
<div class=bb style="position:relative"><div class="f f-${o.ai?'cardon':'btn'} c" style="position:absolute;top:-20px;width:64px;height:60px"><img class=px src="art/bitter32-${o.b||'idle'}.png" width=32 height=32 style="margin:-6px"></div><span style="margin-top:39px;color:#96f5e1">Bitter</span></div>
<div class=bb><div class="c badge" style="width:24px;height:24px;box-shadow:inset 0 0 0 2px #d6d2f2,0 0 0 1px #07060f;color:#f4f1ff;padding-top:6px;font-size:18px">5</div>Tabs</div><div class=bb style="${o.menu?'color:#f4f1ff':''}">${ic('menu',24)}Menu</div>
<div class=pill></div></div>`
const addr=(host,o={})=>`<div class="f f-${o.focus?'focus':'inset'} addr" style="${o.style||''}">
<div class=c style="width:40px;height:44px;margin:0 2px 0 -8px">${ic(o.left||'shield',24)}</div><div style="flex:1;min-width:0;white-space:nowrap;overflow:hidden">${host}</div><div class=c style="width:44px;height:44px;margin-right:-8px">${ic(o.right||'mic',24)}</div></div>`
const home=()=>`${status}<img class=px src="art/scene-dusk.png" width=416 height=372 style="position:absolute;left:-2px;top:0">
<div style="position:absolute;left:14px;right:14px;top:326px">
${addr('<span style="color:#aaa5d8;font-size:17px;line-height:24px">Search or type a web address</span>',{left:'search',style:'height:64px'})}
<div style="display:flex;flex-wrap:wrap;justify-content:space-between;row-gap:12px;margin-top:16px">
${[['mail','Mail'],['video','Video'],['news','News'],['map','Maps'],['shop','Shop'],['code','Code'],['music','Music'],['plus','Add']].map(([i,l])=>`<div class=tile><div class="f f-${i=='plus'?'inset':'card'} c">${i=='plus'?ic('plus',24):ic(i,32)}</div>${l}</div>`).join('')}</div>
<div class="f f-panel2 row" style="height:76px;margin-top:14px;padding:0 4px"><div class=row style="flex:1;gap:10px">${ic('shield',32)}<div><div class=t style="line-height:20px;font-size:26px;color:#96f5e1">1,284</div><div style="font-size:13px;line-height:16px;color:#aaa5d8">ads and trackers blocked</div></div></div>
<div style="width:2px;height:44px;background:#3b366e;margin-right:12px"></div><div style="width:112px"><div class=row style="justify-content:space-between"><span class=t style="font-size:26px;line-height:20px;color:#ffc65a">Level 7</span></div><div style="display:flex;gap:2px;margin-top:7px;height:12px;background:#07060f;padding:2px">${Array.from({length:10},(_,i)=>`<i style="flex:1;background:${i<6?'#ff9f1c':'#28244d'};box-shadow:${i<6?'inset 0 2px #ffe6a8':'none'}"></i>`).join('')}</div></div></div>
<div class=row style="height:52px;margin-top:10px;gap:12px;padding:0 6px">${ic('sync',32)}<div style="flex:1"><div style="font-weight:500">Continue reading: Field notes</div><div style="font-size:13px;line-height:16px;color:#aaa5d8">Open on your laptop</div></div>${ic('forward',24)}</div>
</div>${bottom()}`
const site=`<div style="position:absolute;top:108px;bottom:88px;left:0;right:0;background:#fbfaf6;color:#23222b;overflow:hidden"><div style="padding:18px 20px"><div style="font:700 13px Ro;color:#8a5a2b;letter-spacing:.3px">Field notes</div><div style="font:700 28px/33px Georgia,'Liberation Serif',serif;margin:8px 0 10px">How a cold lake keeps its own weather</div><div style="color:#6d6a78;font-size:14px">6 minute read</div></div>
<div style="height:206px;background:linear-gradient(#9cc4d8,#d9e6e2 45%,#5f8f8c 46%,#2f5d66)"></div><div style="padding:18px 20px;font:400 17px/27px Georgia,'Liberation Serif',serif">Stand on the shore before sunrise and you can feel it: a thin, still layer of air that belongs to the water and not to the valley around it.<br><br>By mid-morning the slopes warm first. Air climbs, the lake lets go of its mist, and the first real wind of the day arrives from the wrong direction.<br><br>Fishers here have a word for that moment.</div></div>`
const top=(h,o)=>`<div style="position:absolute;top:0;left:0;right:0;height:108px;background:#1a1733;box-shadow:0 2px #07060f;padding:36px 8px 0;z-index:4">${addr(h,o)}</div>`
const hostT='<span style="font-weight:500;font-size:17px;line-height:24px">fieldnotes.example</span>'
const loadbar=(p)=>`<div style="position:absolute;top:100px;left:0;right:0;height:8px;background:#07060f;z-index:6;padding:2px 0;display:flex;gap:2px">${Array.from({length:34},(_,i)=>`<i style="flex:1;background:${i<p-3?'#2dd4bf':i<p?'#96f5e1':'#28244d'}"></i>`).join('')}</div>`
const browse=()=>status+top(hostT,{right:'reload'})+site+bottom()
const loading=()=>status+top(hostT,{right:'close'})+loadbar(19)+`<div class=c style="position:absolute;top:108px;bottom:88px;left:0;right:0;background:#0f0d1f;flex-direction:column;gap:14px"><img class=px src="art/bitter-thinking.png" width=128 height=128><div class=t style="font-size:26px">Opening fieldnotes.example</div><div style="color:#aaa5d8">Shields up. 3 trackers stopped so far.</div></div>`+bottom()
const G=(items)=>`<div style="display:grid;grid-template-columns:repeat(4,1fr);row-gap:4px">${items.map(([i,l,on])=>`<div style="height:78px;display:flex;flex-direction:column;align-items:center;padding-top:8px;gap:6px;font:500 13px/15px Ro;text-align:center;${on?'background:#28244d;box-shadow:inset 0 0 0 2px #2dd4bf':''}">${ic(i,32)}<span>${l}</span></div>`).join('')}</div>`
const menu=()=>browse()+`<div style="position:absolute;inset:0;background:rgba(7,6,15,.66);z-index:7"></div>
<div style="position:absolute;left:0;right:0;bottom:0;z-index:8;background:#1a1733;box-shadow:0 -2px #565096,0 -4px #07060f;padding:10px 12px 26px">
<div style="width:48px;height:4px;background:#565096;margin:0 auto 12px"></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
<div class="f f-hot c" style="height:56px;gap:8px;color:#07060f"><span class=t>New tab</span></div><div class="f f-violet c" style="height:56px;gap:8px;"><span class=t>Private tab</span></div></div>
<div class=h style="margin:16px 4px 4px">This page</div>
${G([['star','Bookmark'],['share','Share'],['find','Find'],['reader','Reader'],['translate','Translate'],['later','Read later'],['desktop','Desktop'],['hide','Hide part'],['pdf','Save PDF'],['print','Print'],['site','Site rules'],['qr','More']])}
<div style="height:2px;background:#3b366e;margin:10px 0 0"></div>
<div class=h style="margin:12px 4px 4px">Your things</div>
${G([['bookmarks','Bookmarks'],['history','History'],['downloads','Downloads'],['notes','Notes'],['packages','Packages'],['key','Passwords'],['settings','Settings'],['panic','Panic wipe']])}
</div>${''}<div class=pill style="z-index:9"></div>`
const thumb=(k)=>[`<div style="background:#fbfaf6;height:100%;padding:10px;color:#23222b"><b style="font:700 15px/17px 'Liberation Serif'">How a cold lake keeps its own weather</b><div style="height:62px;margin-top:8px;background:linear-gradient(#9cc4d8,#d9e6e2 45%,#5f8f8c 46%,#2f5d66)"></div></div>`,
`<img class=px src="art/scene-night.png" style="width:208px;height:186px;margin-left:-16px">`,
`<div style="background:#101418;height:100%;padding:12px;font:11px/17px monospace;color:#7df0b0">const tiles = 412 / 2<br><span style="color:#8fb4ff">draw</span>(sky, tiles)<br><span style="color:#8fb4ff">draw</span>(hills, tiles)<br>return frame</div>`,
`<div style="background:#fff;height:100%;padding:10px"><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">${['#e4b089','#8fb7a8','#c9a0c4','#9ab4d8'].map(c=>`<div style="height:62px;background:${c}"></div>`).join('')}</div></div>`][k]
const tabs=()=>status+`<div style="position:absolute;top:36px;left:12px;right:12px"><div class="f f-inset row" style="height:60px;padding:0"><div class="f f-cardon c" style="flex:1;height:48px;margin:-6px 0 -6px -6px"><span class=t style="color:#07060f">Tabs 5</span></div><div class=c style="flex:1;gap:8px"><span class=t style="color:#c084fc">Private</span></div></div>
<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;margin-top:14px">${[['news','Field notes',1],['home','New tab'],['code','Canvas demo'],['shop','Corner shop']].map(([i,l,on],k)=>`<div class="f f-${on?'cardon':'card'}" style="height:214px;position:relative"><div style="margin:-8px -8px 0;height:44px;display:flex;align-items:center;gap:8px;padding-left:4px;color:${on?'#07060f':'#f4f1ff'}"><img class=px src="art/${i}32.png" width=32 height=32 style="flex:none"><span style="flex:1;font:500 14px/18px Ro;white-space:nowrap;overflow:hidden">${l}</span><div class=c style="width:40px;height:44px;flex:none"><img class=px src="art/close24.png" width=24></div></div><div style="margin:0 -8px;height:158px;overflow:hidden;box-shadow:0 0 0 2px #07060f">${thumb(k)}</div></div>`).join('')}</div>
<div class=row style="margin-top:20px;gap:16px;padding:0 8px"><img class=px src="art/bitter-sleep.png" width=64><div style="flex:1"><div class=t>2 tabs are asleep</div><div style="color:#aaa5d8;font-size:14px">They wake up when you open them.</div></div></div></div>
<div class=bottom style="align-items:flex-start;padding:12px 16px 0;justify-content:space-between"><div class="f f-btn c" style="width:112px;height:52px"><span class=t>Groups</span></div><div class="f f-hot c" style="width:112px;height:52px"><img class=px src="art/plus24.png" width=24 style="filter:brightness(0);margin:-4px"></div><div class="f f-btn c" style="width:112px;height:52px"><span class=t>Done</span></div><div class=pill></div></div>`
const err=()=>status+top(hostT,{right:'reload'})+`<div style="position:absolute;top:108px;bottom:88px;left:0;right:0;overflow:hidden"><img class=px src="art/scene-night-noglobe.png" width=416 height=372 style="margin:-60px 0 0 -2px"><img class=px src="art/bitter-error.png" width=128 height=128 style="position:absolute;left:142px;top:118px"><div style="padding:6px 28px;text-align:center"><div style="font:32px/32px Px">You're offline</div><div style="font-size:16px;line-height:24px;color:#d6d2f2;margin:8px 0 20px">Bit Browser can't reach the internet. Check Wi-Fi or mobile data. The page will reload on its own.</div><div class="f f-hot c" style="height:56px;color:#07060f"><span class=t>Try again</span></div><div class="f f-btn c" style="height:56px;margin-top:10px"><span class=t>Open reading list</span></div></div></div>`+bottom({b:'error'})
const sw=(on)=>`<div class="f f-${on?'hot':'inset'}" style="width:64px;height:36px;border-width:8px;position:relative"><div class="f f-btn" style="position:absolute;border-width:8px;width:30px;height:32px;top:-6px;${on?'right':'left'}:-6px"></div></div>`
const settings=()=>status+`<div style="position:absolute;top:36px;left:12px;right:12px"><div class=row style="height:52px;gap:8px"><div class=c style="width:48px;height:48px">${ic('back',24)}</div><div style="font:32px/32px Px;flex:1">Settings</div></div>
${addr('<span style="color:#aaa5d8;font-size:16px">Search settings</span>',{left:'search'})}
<div class="f f-panel2 row" style="margin-top:12px;height:104px;gap:12px"><img class=px src="art/bitter-happy.png" width=64><div style="flex:1"><div class=t>Bitter is on</div><div style="color:#aaa5d8;font-size:14px;line-height:19px">Reads a page only when you ask</div></div>${sw(1)}</div>
${[['Protection',[['shield','Shields','1,284 blocked',1],['lock','Private browsing','Fingerprint lock on'],['key','Passwords','42 saved']]],['Look and feel',[['palette','Themes and scenes','Dusk lake'],['home','Homepage','Shortcuts and stats']]],['Your devices',[['sync','Sync','Encrypted, 2 devices'],['downloads','Backup','Last saved Sunday']]]].map(([h,r])=>`<div class=h style="margin:14px 4px 6px">${h}</div><div class="f f-panel2" style="padding:0">${r.map(([i,t,s,on],k)=>`<div class=row style="height:58px;gap:12px;margin:0 -4px;${k?'border-top:2px solid #28244d':'margin-top:-6px'};${k==r.length-1?'margin-bottom:-6px':''}">${ic(i,32)}<div style="flex:1"><div style="font-weight:500;font-size:16px">${t}</div><div style="color:#aaa5d8;font-size:13px;line-height:17px">${s}</div></div>${on?sw(1):''}</div>`).join('')}</div>`).join('')}</div>`
const pages={home,browsing:browse,menu,tabs,loading,error:err,settings}
const b=await chromium.launch({executablePath:process.env.CH||undefined}); 
const p=await b.newPage({viewport:{width:412,height:892},deviceScaleFactor:3})
for(const [n,f] of Object.entries(pages)){fs.writeFileSync(`${D}/${n}.html`,`<!doctype html><meta charset=utf8><style>${css}</style><body>${f()}`);await p.goto(`file://${D}/${n}.html`);await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:`${D}/mock-${n}.png`})}
await b.close()
