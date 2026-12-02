// Renders docs/images/hero.png (transparent) and docs/images/how-it-works.png from the demo screenshots
// made by scripts/hero_shots.mjs. Plain CSS/SVG drawing plus devices.css (MIT) for the Apple device frames.
// Run from web/:  SHOTS=/tmp/shots DEVICES_CSS=/path/to/devices.min.css node ../scripts/make_readme_art.mjs ../docs/images
// Then PNG8-quantise with ImageMagick (see docs/images/CREDITS.md) to keep each file under ~400 KB.
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const require = createRequire(`${process.cwd()}/package.json`);
const { chromium } = require("@playwright/test");

const shots = path.resolve(process.env.SHOTS ?? "/tmp/shots");
const out = path.resolve(process.argv[2] ?? "../docs/images");
const devicesCss = fs.readFileSync(process.env.DEVICES_CSS ?? "/tmp/devcss/package/dist/devices.min.css", "utf8");
const img = (n) => `file://${shots}/${n}.png`;

const base = `
${devicesCss}
*{box-sizing:border-box}
html,body{margin:0;background:transparent;font-family:"Liberation Sans","Helvetica Neue",Arial,sans-serif}
.device-iphone-14-pro .device-sensors::before{display:none}
.device-iphone-14-pro .device-sensors::after{width:124px;height:36px;margin-left:-62px;top:30px;border-radius:18px}
.device-iphone-14-pro .device-screen{position:relative;overflow:hidden;background:#000}
.device-iphone-14-pro .device-screen img{width:100%;height:100%;display:block}
.sb{position:absolute;left:0;right:0;top:0;height:59px;background:linear-gradient(rgba(0,0,0,.45),transparent);color:#fff;font:600 17px/1 "Liberation Sans",Arial,sans-serif;pointer-events:none}
.sb .t{position:absolute;left:46px;top:20px}
.sb .r{position:absolute;right:34px;top:20px;display:flex;gap:6px;align-items:center}
.sb.dark{color:#000}
.hb{position:absolute;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:#fff;opacity:.9}
`;
const statusBar = (cls = "") => `<div class="sb ${cls}"><span class="t">9:41</span><span class="r">
<svg width="19" height="12" viewBox="0 0 19 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
<svg width="17" height="13" viewBox="0 0 17 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1.5 4.5a10 10 0 0 1 14 0"/><path d="M4 7.5a6.500 6.500 0 0 1 9 0"/><circle cx="8.500" cy="10.800" r="1" fill="currentColor"/></svg>
<svg width="28" height="13" viewBox="0 0 28 13" fill="none"><rect x=".5" y=".5" width="24" height="12" rx="3.500" stroke="currentColor" opacity=".45"/><rect x="2" y="2" width="21" height="9" rx="2" fill="currentColor"/><path d="M26 4.500v4c.8-.3 1.400-1.100 1.400-2s-.6-1.700-1.400-2Z" fill="currentColor" opacity=".5"/></svg></span></div>`;
const phone = (shot, extra = "") => `<div class="device device-iphone-14-pro ${extra}"><div class="device-frame"><div class="device-screen"><img src="${img(shot)}">${statusBar()}<div class="hb"></div></div></div>
<div class="device-stripe"></div><div class="device-header"></div><div class="device-sensors"></div><div class="device-btns"></div><div class="device-power"></div></div>`;

const apple = `<svg width="17" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 12.300c0-2.300 1.900-3.400 2-3.500-1.100-1.600-2.800-1.800-3.400-1.800-1.400-.1-2.800.9-3.500.9-.7 0-1.900-.8-3.100-.8-1.600 0-3 .9-3.800 2.300-1.600 2.800-.4 7 1.200 9.300.8 1.100 1.700 2.400 2.900 2.300 1.200 0 1.600-.7 3-.7s1.800.7 3 .7 2-1.100 2.800-2.200c.9-1.300 1.200-2.500 1.300-2.600-.1 0-2.400-.9-2.400-3.600ZM13.200 5.500c.6-.8 1.100-1.900.9-3-.9 0-2.100.6-2.700 1.400-.6.700-1.100 1.800-1 2.900 1.100.1 2.200-.5 2.800-1.300Z"/></svg>`;
const sbIcons = `<svg width="30" height="15" viewBox="0 0 28 13" fill="none"><rect x=".5" y=".5" width="24" height="12" rx="3.500" stroke="currentColor" opacity=".6"/><rect x="2" y="2" width="17" height="9" rx="2" fill="currentColor"/><path d="M26 4.500v4c.8-.3 1.400-1.100 1.400-2s-.6-1.700-1.400-2Z" fill="currentColor" opacity=".6"/></svg>
<svg width="20" height="15" viewBox="0 0 17 13" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"><path d="M1.500 4.500a10 10 0 0 1 14 0"/><path d="M4 7.500a6.500 6.500 0 0 1 9 0"/><circle cx="8.500" cy="10.800" r="1" fill="currentColor"/></svg>
<svg width="18" height="16" viewBox="0 0 18 16" fill="none" stroke="currentColor" stroke-width="1.500"><circle cx="5" cy="4.500" r="2.500"/><path d="M9.500 4.500H17"/><circle cx="13" cy="11.500" r="2.500"/><path d="M1 11.500h7.500"/></svg>
<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"><circle cx="6.500" cy="6.500" r="5"/><path d="m10.500 10.500 4 4"/></svg>`;
// A 14" MacBook desktop (1512x941 pt) scaled into the devices.css screen. The notch is part of the menu bar:
// menus on its left, status items on its right, app window below it, nothing of the app under the notch.
const macScreen = `<div class="mdk"><div class="mwall"></div>
<div class="mbar"><span class="ml">${apple}<b>Fotky</b><span>File</span><span>Edit</span><span>View</span><span>Window</span><span>Help</span></span><span class="notch"></span><span class="mr">${sbIcons}<span>Tue 2 Dec&nbsp;&nbsp;9:41</span></span></div>
<div class="mwin"><div class="mtb"><i class="r"></i><i class="y"></i><i class="g"></i><span>Fotky</span></div><img src="${img("screen-mac")}"></div>
<div class="mdock">${dock0()}</div></div>`;
function dock0() {
  return ["#ff6b5a", "#4da3ff", "#6fd36f", "#ffc531", "#b86bf2", "#35c9d6", "#f7f7f7", "#ff8fb1", "#7a8aa5"]
    .map((c) => `<i style="background:linear-gradient(${c},${c}cc)"></i>`).join("");
}

const heroHtml = `<style>${base}
body{width:1300px;height:735px;position:relative;overflow:hidden}
.mac{position:absolute;left:0;top:12px;zoom:1.55;filter:drop-shadow(0 10px 18px rgba(0,0,0,.28))}
.mac .device-header{display:none}
.mac .device-screen{position:relative;overflow:hidden;background:#000}
.mdk{position:absolute;left:0;top:0;width:1512px;height:941px;transform:scale(.3942);transform-origin:0 0;font:15px/1 "Liberation Sans",Arial,sans-serif;color:#fff}
.mwall{position:absolute;inset:0;background:radial-gradient(ellipse at 12% 100%,#f6c07a 0,transparent 45%),radial-gradient(ellipse at 92% 8%,#8fd3ff 0,transparent 50%),radial-gradient(ellipse at 60% 70%,#4fa68f 0,transparent 50%),linear-gradient(135deg,#1b4f86,#3a7fb0 45%,#7bb7a0 80%,#d8d79a)}
.mbar{position:absolute;left:0;right:0;top:0;height:34px;background:rgba(18,26,40,.55);display:flex;align-items:center;justify-content:space-between;padding:0 22px;z-index:3}
.mbar .ml,.mbar .mr{display:flex;align-items:center;gap:22px;font-size:15px;font-weight:500;white-space:nowrap}
.mbar .ml b{font-weight:700}
.mbar .mr{gap:18px}
.notch{position:absolute;left:50%;top:0;width:200px;height:34px;margin-left:-100px;background:#000;border-radius:0 0 12px 12px}
.mwin{position:absolute;left:70px;top:54px;width:1372px;height:826px;border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.25),0 30px 70px rgba(0,0,0,.5);z-index:2}
.mwin img{display:block;width:1372px;height:784px;margin-top:42px}
.mtb{position:absolute;left:0;right:0;top:0;height:42px;background:linear-gradient(#f1f1f4,#e4e4e9);border-bottom:1px solid #cfcfd6;color:#3c3c43;font-size:15px;font-weight:700;text-align:center;line-height:42px}
.mtb i{position:absolute;top:14px;width:14px;height:14px;border-radius:50%}
.mtb .r{left:18px;background:#ff5f57}.mtb .y{left:42px;background:#febc2e}.mtb .g{left:66px;background:#28c840}
.mdock{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;gap:10px;padding:7px 12px;border-radius:20px;background:rgba(255,255,255,.35);border:1px solid rgba(255,255,255,.45);z-index:1}
.mdock i{display:block;width:38px;height:38px;border-radius:9px}
.ph{position:absolute;right:0;bottom:6px;zoom:.72;filter:drop-shadow(-6px 10px 16px rgba(0,0,0,.35))}
</style>
<div class="mac"><div class="device device-macbook-pro"><div class="device-frame"><div class="device-screen">${macScreen}</div></div><div class="device-stripe"></div><div class="device-header"></div><div class="device-sensors"></div><div class="device-btns"></div><div class="device-power"></div></div></div>
<div class="ph">${phone("screen-iphone")}</div>`;

// ---- how-it-works diagram -------------------------------------------------
const petals = ["#f6d34a", "#f39a3a", "#ee5a4c", "#c561c9", "#6a6ee6", "#3fa1ee", "#4dc66f", "#b7d84a"]
  .map((c, i) => `<ellipse cx="50" cy="29" rx="12" ry="22" fill="${c}" opacity=".82" transform="rotate(${i * 45} 50 50)" style="mix-blend-mode:multiply"/>`)
  .join("");
const libIcon = (name) => `<div class="lib"><svg viewBox="0 0 100 100" width="56" height="56"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e6e8ee"/></linearGradient></defs><rect x="3" y="3" width="94" height="94" rx="22" fill="url(#lg)" stroke="#c9ccd6"/>${petals}</svg><span>${name.replace(".", ".<wbr>")}</span></div>`;
const whale = `<svg viewBox="0 0 80 52" width="92" height="60"><g fill="#2496ed" stroke="#fff" stroke-width="1.500">${[0, 1, 2].map((i) => `<rect x="${18 + i * 11}" y="22" width="9.500" height="8"/>`).join("")}${[0, 1].map((i) => `<rect x="${23.500 + i * 11}" y="13" width="9.500" height="8"/>`).join("")}<rect x="29" y="4.500" width="9.500" height="8"/></g>
<path d="M2 32h55c2-4 5-6 10-5.500-.5 2-1.500 3.500-3 4.500 5-.5 9-1 12-4-.500 3-2 5.500-4.500 7.500-3 11-17 14-32 14C16 48.500 5 43 2 32Z" fill="#2496ed"/><circle cx="17" cy="38" r="1.800" fill="#fff"/></svg>`;
const dock = ["#ff6b5a", "#4da3ff", "#6fd36f", "#ffc531", "#b86bf2", "#35c9d6", "#f7f7f7", "#ff8fb1", "#7a8aa5"]
  .map((c) => `<i style="background:linear-gradient(${c},${c}cc)"></i>`).join("");

const macDesktop = `<div class="mdesk">
<div class="menu"><b>Finder</b><span>File</span><span>Edit</span><span>View</span><span>Go</span><span>Window</span><span>Help</span><em>Tue 9:41</em></div>
<div class="win finder"><div class="tb"><i class="r"></i><i class="y"></i><i class="g"></i><span>Pictures</span></div>
<div class="body"><div class="side"><small>Favorites</small><p>AirDrop</p><p>Documents</p><p class="sel">Pictures</p><p>Downloads</p></div>
<div class="grid">${libIcon("Family.photoslibrary")}${libIcon("Photos Library.photoslibrary")}${libIcon("Archive.photoslibrary")}</div></div></div>
<div class="win docker"><div class="tb"><i class="r"></i><i class="y"></i><i class="g"></i><span>Docker</span></div>
<div class="dbody">${whale}<p><u></u>Running</p></div></div>
<div class="dock">${dock}</div></div>`;

const winDesktop = `<div class="wdesk"><div class="bro"><div class="tabs"><span class="tab"><i></i>Fotky<b>×</b></span><em>+</em></div>
<div class="bar"><span>←</span><span>→</span><span>⟳</span><div class="url">🔒 fotky.home:8000</div></div>
<div class="page"><img src="${img("screen-mac")}"></div></div>
<div class="task"><span class="start"><i></i><i></i><i></i><i></i></span><span class="srch"></span><u style="background:#2f6fd6"></u><u style="background:#f2b01e"></u><u style="background:#34a853"></u><u style="background:#e8574d"></u></div></div>`;

const diagramHtml = `<style>${base}
body{width:1600px;position:relative}
.panel{width:1600px;background:#f0f3fa;border-radius:36px;padding:60px 60px 64px;color:#0d1424;position:relative}
.two{display:grid;grid-template-columns:660px 1fr;column-gap:64px;align-items:center}
.two .l{display:flex;justify-content:center}
.two .t{text-align:left}
h2{margin:0 0 14px;font-size:58px;font-weight:800;letter-spacing:.3px;line-height:1.1}
p.s{margin:0;font-size:40px;font-weight:700;line-height:1.3;color:#2a3550}
.imac{zoom:1.03;margin:0;width:640px;height:540px;filter:drop-shadow(0 8px 14px rgba(20,30,60,.25))}
.imac .device-screen{overflow:hidden;position:relative;padding:0}
.mdesk{position:absolute;inset:0;background:radial-gradient(circle at 20% 85%,#ff9f7a 0,transparent 45%),radial-gradient(circle at 85% 20%,#7ec0ff 0,transparent 50%),linear-gradient(135deg,#4a6fd8,#8a5bd0 60%,#d97ab0);font:11px/1.2 "Liberation Sans",Arial,sans-serif;text-align:left}
.menu{height:15px;background:rgba(20,20,35,.45);color:#fff;display:flex;gap:10px;padding:2px 9px;font-size:9px}
.menu em{margin-left:auto;font-style:normal}
.win{position:absolute;background:#fff;border-radius:7px;box-shadow:0 8px 24px rgba(0,0,0,.4);overflow:hidden}
.tb{height:19px;background:linear-gradient(#ececf0,#dcdce2);display:flex;align-items:center;gap:5px;padding:0 7px;position:relative;font-size:9px;color:#444}
.tb i{width:8px;height:8px;border-radius:50%;display:block}.tb .r{background:#ff5f57}.tb .y{background:#febc2e}.tb .g{background:#28c840}
.tb span{position:absolute;left:0;right:0;text-align:center;font-weight:700}
.finder{left:18px;top:30px;width:420px;height:200px}
.finder .body{display:flex;height:181px}
.side{width:84px;background:#eef0f5;padding:8px;font-size:9px;color:#333}.side small{color:#8a8fa0;font-weight:700}.side p{margin:5px 0;padding:2px 4px;border-radius:4px}.side .sel{background:#d3d8e6}
.grid{flex:1;display:flex;gap:6px;padding:18px 6px;justify-content:center;align-items:flex-start}
.lib{width:96px;text-align:center;font-size:9px;line-height:1.15;color:#222}.lib svg{display:block;margin:0 auto 6px;width:62px;height:62px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.3))}
.lib span{display:inline-block;word-break:break-word}
.docker{left:372px;top:152px;width:210px;height:128px}
.docker .tb{background:linear-gradient(#2a3a52,#1f2c40);color:#fff}
.dbody{background:#0e1a2b;height:109px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:#cfe3f7}
.dbody p{margin:0;font-size:10px;display:flex;align-items:center;gap:5px}.dbody u{width:7px;height:7px;border-radius:50%;background:#3ddc84;display:block}
.dock{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);display:flex;gap:5px;padding:4px 7px;border-radius:12px;background:rgba(255,255,255,.35);border:1px solid rgba(255,255,255,.4)}
.dock i{display:block;width:24px;height:24px;border-radius:6px}
.glob{margin:6px auto 0}
.arrow{position:absolute;left:0;top:0;pointer-events:none}
.row{display:flex;align-items:flex-end;justify-content:space-between;margin:150px 24px 0 24px}
.pc{width:612px;filter:drop-shadow(0 8px 12px rgba(20,30,60,.3))}
.pc .scr{width:612px;height:352px;background:#0b0b0d;border-radius:8px 8px 3px 3px;padding:6px;position:relative}
.pc .neck{width:70px;height:46px;margin:0 auto;background:linear-gradient(90deg,#8d909a,#d3d5db,#8d909a)}
.pc .foot{width:210px;height:9px;margin:0 auto;border-radius:5px 5px 2px 2px;background:linear-gradient(#c8cad1,#8d909a)}
.wdesk{position:absolute;inset:6px;overflow:hidden;border-radius:3px;background:radial-gradient(ellipse at 30% 60%,#6fb4ff 0,transparent 45%),radial-gradient(ellipse at 70% 40%,#2c4fd0 0,transparent 55%),linear-gradient(160deg,#cfe3ff,#3d6fe0 70%,#1b2f8f)}
.bro{position:absolute;left:34px;right:34px;top:14px;bottom:42px;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 6px 20px rgba(0,0,0,.4)}
.tabs{height:22px;background:#dfe5f1;display:flex;align-items:flex-end;padding:0 8px;gap:6px;font-size:10px;color:#222}
.tab{background:#fff;border-radius:6px 6px 0 0;padding:4px 10px;display:flex;gap:6px;align-items:center;height:18px}.tab i{width:8px;height:8px;border-radius:2px;background:#2a62d6;display:block}.tab b{font-weight:400;color:#777}.tabs em{font-style:normal;color:#555;padding-bottom:3px}
.bar{height:22px;background:#fff;display:flex;align-items:center;gap:8px;padding:0 8px;font-size:11px;color:#666;border-bottom:1px solid #e1e4ec}
.url{flex:1;background:#eef1f7;border-radius:9px;padding:2px 10px;font-size:10px;color:#333}
.page{position:absolute;top:44px;left:0;right:0;bottom:0;overflow:hidden}.page img{width:100%;display:block}
.task{position:absolute;left:0;right:0;bottom:0;height:26px;background:rgba(235,240,250,.85);display:flex;justify-content:center;align-items:center;gap:9px}
.task u{width:15px;height:15px;border-radius:4px;display:block}
.start{display:grid;grid-template-columns:7px 7px;gap:1.5px}.start i{display:block;width:7px;height:7px;background:#1f6fe0}
.srch{width:80px;height:14px;border-radius:8px;background:#fff;opacity:.8;display:block}
.tablet{zoom:.40;filter:drop-shadow(0 8px 18px rgba(20,30,60,.35))}
.tablet .device-screen{overflow:hidden}.tablet .device-screen img{width:100%;height:100%;display:block;object-fit:cover}
.phones{display:flex;gap:16px;align-items:flex-end}
.phones .p{zoom:.29;filter:drop-shadow(0 6px 14px rgba(20,30,60,.35))}
</style>
<div class="panel" id="panel">
<div class="two"><div class="l"><div class="imac" id="cmp"><div class="device device-imac"><div class="device-frame"><div class="device-screen">${macDesktop}</div></div><div class="device-stripe"></div><div class="device-header"></div><div class="device-sensors"></div><div class="device-btns"></div><div class="device-power"></div></div></div></div>
<div class="t"><h2>Your computer</h2><p class="s">Hosts the app and your regular photo libraries using Docker. It doesn't have to be a Mac.</p></div></div>
<div class="two" style="margin-top:130px"><div class="l"><svg class="glob" width="104" height="104" viewBox="0 0 76 76" fill="none" stroke="#1f55c9" stroke-width="5" style="margin:0"><circle cx="38" cy="38" r="34"/><ellipse cx="38" cy="38" rx="15" ry="34"/><path d="M4 38h68M9 22h58M9 54h58"/></svg></div>
<div class="t"><h2>Your own network</h2><p class="s">A local-only home network for the family at home, or a connection like Tailscale to reach it from anywhere.</p></div></div>
<div class="row" id="row">
<div class="pc" id="d1"><div class="scr">${winDesktop}</div><div class="neck"></div><div class="foot"></div></div>
<div id="d2"><div class="tablet"><div class="device device-ipad-pro"><div class="device-frame"><div class="device-screen"><img src="${img("screen-ipad")}"></div></div><div class="device-stripe"></div><div class="device-header"></div><div class="device-sensors"></div><div class="device-btns"></div><div class="device-power"></div></div></div></div>
<div class="phones" id="d3"><div class="p">${phone("screen-iphone")}</div><div class="p">${phone("screen-iphone-dark")}</div></div>
</div>
<div style="margin-top:70px;text-align:center"><h2>Your devices</h2><p class="s">Browse your photos in a web browser or as a PWA.</p></div>
<svg class="arrow" id="svg"></svg>
</div>
<script>
const P=document.getElementById("panel").getBoundingClientRect();
const rel=(el)=>{const r=el.getBoundingClientRect();return {x:r.left-P.left+r.width/2,top:r.top-P.top,bottom:r.bottom-P.top}};
const svg=document.getElementById("svg");svg.setAttribute("width",P.width);svg.setAttribute("height",P.height);
const col="#33415f";let s="";
const line=(x1,y1,x2,y2)=>s+='<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'" stroke="'+col+'" stroke-width="6" stroke-linecap="round" fill="none"/>';
const head=(x,y)=>s+='<path d="M'+(x-17)+' '+(y-24)+'L'+x+' '+y+'L'+(x+17)+' '+(y-24)+'" stroke="'+col+'" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
const c=rel(document.getElementById("cmp")),g=rel(document.querySelector(".glob"));
const d=[rel(document.getElementById("d1")),rel(document.getElementById("d2")),rel(document.getElementById("d3"))];
const sx=g.x;
line(sx,c.bottom+28,sx,g.top-28);head(sx,g.top-22);
const dt=d[0].top,my=dt-70;
line(sx,g.bottom+28,sx,my);line(Math.min(sx,d[0].x),my,d[2].x,my);
d.forEach(o=>{line(o.x,my,o.x,o.top-34);head(o.x,o.top-28)});
svg.innerHTML=s;
</script>`;

const browser = await chromium.launch();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "art-"));
for (const [name, html, w, h] of [["hero", heroHtml, 1300, 735], ["how-it-works", diagramHtml, 1600, 1700]]) {
  const f = path.join(tmp, `${name}.html`);
  fs.writeFileSync(f, html);
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`file://${f}`);
  await page.waitForLoadState("load");
  await page.waitForTimeout(500);
  const el = name === "hero" ? page.locator("body") : page.locator("#panel");
  await el.screenshot({ path: `${out}/${name}.raw.png`, omitBackground: true });
  await page.close();
}
await browser.close();
fs.rmSync(tmp, { recursive: true });
