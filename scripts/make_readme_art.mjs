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

const heroHtml = `<style>${base}
body{width:1300px;height:735px;position:relative;overflow:hidden}
.mac{position:absolute;left:0;top:12px;zoom:1.55;filter:drop-shadow(0 10px 18px rgba(0,0,0,.28))}
.ph{position:absolute;right:0;bottom:6px;zoom:.72;filter:drop-shadow(-6px 10px 16px rgba(0,0,0,.35))}
</style>
<div class="mac"><div class="device device-macbook-pro"><div class="device-frame"><img class="device-screen" src="${img("screen-mac")}"></div><div class="device-stripe"></div><div class="device-header"></div><div class="device-sensors"></div><div class="device-btns"></div><div class="device-power"></div></div></div>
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
body{width:1300px;position:relative}
.panel{width:1300px;background:#f0f3fa;border-radius:30px;padding:36px 0 44px;color:#1b2233;text-align:center;position:relative}
h2{margin:0;font-size:38px;letter-spacing:.5px}
p.s{margin:8px auto 0;font-size:24px;line-height:1.35;color:#46526b;max-width:900px}
.imac{zoom:1.12;margin:0 auto;width:640px;height:540px;filter:drop-shadow(0 8px 14px rgba(20,30,60,.25))}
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
.row{display:flex;justify-content:center;align-items:flex-end;gap:44px;margin-top:20px}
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
.phones{display:flex;gap:10px;align-items:flex-end}
.phones .p{zoom:.29;filter:drop-shadow(0 6px 14px rgba(20,30,60,.35))}
</style>
<div class="panel" id="panel">
<div class="imac"><div class="device device-imac"><div class="device-frame"><div class="device-screen">${macDesktop}</div></div><div class="device-stripe"></div><div class="device-header"></div><div class="device-sensors"></div><div class="device-btns"></div><div class="device-power"></div></div></div>
<h2 style="margin-top:6px">Your computer</h2>
<p class="s">Hosts the app and your regular photo libraries using Docker.<br>It doesn't have to be a Mac.</p>
<div id="a1" style="height:84px"></div>
<svg class="glob" width="76" height="76" viewBox="0 0 76 76" fill="none" stroke="#2a62d6" stroke-width="5"><circle cx="38" cy="38" r="34"/><ellipse cx="38" cy="38" rx="15" ry="34"/><path d="M4 38h68M9 22h58M9 54h58"/></svg>
<h2 style="margin-top:6px">Your own network</h2>
<p class="s">A local-only home network for the family at home, or a connection<br>like Tailscale to reach it from anywhere.</p>
<div id="a2" style="height:110px"></div>
<div class="row" id="row">
<div class="pc" id="d1"><div class="scr">${winDesktop}</div><div class="neck"></div><div class="foot"></div></div>
<div id="d2"><div class="tablet"><div class="device device-ipad-pro"><div class="device-frame"><div class="device-screen"><img src="${img("screen-ipad")}"></div></div><div class="device-stripe"></div><div class="device-header"></div><div class="device-sensors"></div><div class="device-btns"></div><div class="device-power"></div></div></div></div>
<div class="phones" id="d3"><div class="p">${phone("screen-iphone")}</div><div class="p">${phone("screen-iphone-dark")}</div></div>
</div>
<h2 style="margin-top:34px">Your devices</h2>
<p class="s">Browse your photos in a web browser or as a PWA.</p>
<svg class="arrow" id="svg"></svg>
</div>
<script>
const P=document.getElementById("panel").getBoundingClientRect();
const rel=(el)=>{const r=el.getBoundingClientRect();return {x:r.left-P.left+r.width/2,top:r.top-P.top,bottom:r.bottom-P.top}};
const svg=document.getElementById("svg");svg.setAttribute("width",P.width);svg.setAttribute("height",P.height);
const col="#5b6b8c";let s="";
const line=(x1,y1,x2,y2)=>s+='<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'" stroke="'+col+'" stroke-width="3" fill="none"/>';
const head=(x,y)=>s+='<path d="M'+(x-9)+' '+(y-14)+'L'+x+' '+y+'L'+(x+9)+' '+(y-14)+'Z" fill="'+col+'"/>';
const a1=rel(document.getElementById("a1")),g=rel(document.querySelector(".glob"));
line(a1.x,a1.top+8,a1.x,g.top-12);head(a1.x,g.top-2);
const a2=rel(document.getElementById("a2")),d=[rel(document.getElementById("d1")),rel(document.getElementById("d2")),rel(document.getElementById("d3"))];
const my=a2.top+34,ty=d[0].top-14;
line(a2.x,a2.top+2,a2.x,my);line(d[0].x,my,d[2].x,my);
d.forEach(o=>{const y=o.top-12;line(o.x,my,o.x,y-10);head(o.x,y+2)});
svg.innerHTML=s;
</script>`;

const browser = await chromium.launch();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "art-"));
for (const [name, html, w, h] of [["hero", heroHtml, 1300, 735], ["how-it-works", diagramHtml, 1300, 1300]]) {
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
