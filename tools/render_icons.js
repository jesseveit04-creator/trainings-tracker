// Rendert public/icon.svg zu icon-192.png, icon-512.png und apple-touch-icon.png (180).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const pub = path.join(__dirname, "..", "public");
(async () => {
  const svg = fs.readFileSync(path.join(pub, "icon.svg"), "utf8");
  const b = await chromium.launch();
  for (const [name, px] of [["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180]]) {
    const p = await b.newPage({ viewport: { width: px, height: px } });
    await p.setContent(`<html><body style="margin:0">${svg.replace('width="512" height="512"', `width="${px}" height="${px}"`)}</body></html>`);
    await p.screenshot({ path: path.join(pub, name), omitBackground: false });
    await p.close();
  }
  await b.close();
  console.log("PNGs geschrieben");
})();
