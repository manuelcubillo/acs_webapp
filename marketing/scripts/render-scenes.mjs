/**
 * Renders the 3D scenes of the second proposal into src/proposal2/images.
 *
 *   1. pnpm dev
 *   2. node scripts/render-scenes.mjs            (every scene)
 *      node scripts/render-scenes.mjs pase nfc   (only these)
 *
 * It needs Playwright, which is not a dependency of the site because nobody
 * else uses it: `npx playwright install chromium` and `NODE_PATH=$(npm root -g)`.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// `require` honours NODE_PATH, which `import` does not.
const { chromium } = createRequire(import.meta.url)("playwright");

const STUDIO = "http://localhost:3100/estudio-3d?escena=";
const OUTPUT = path.join(import.meta.dirname, "..", "src", "proposal2", "images");
const ALL = [
  "portada", "presencia", "pase", "pases", "codigo-barras", "qr", "nfc", "correcto",
  "piscina", "garaje", "pista", "porteria", "salvavidas", "candado", "flamenco",
];

/**
 * Runs in the page. Returns the picture as a data URL, cut to what is painted
 * so the layout works with the size of the figure. The cover stays whole: it
 * has to match the live scene that replaces it.
 */
function readCanvas(isTrimmed) {
  const source = document.querySelector("canvas");
  const { width, height } = source;
  const copy = document.createElement("canvas");
  copy.width = width;
  copy.height = height;
  const context = copy.getContext("2d");
  context.drawImage(source, 0, 0);
  if (!isTrimmed) return copy.toDataURL("image/webp", 0.9);

  const { data } = context.getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  const cut = document.createElement("canvas");
  cut.width = right - left;
  cut.height = bottom - top;
  cut.getContext("2d").drawImage(copy, -left, -top);
  return cut.toDataURL("image/webp", 0.9);
}

async function renderScene(browser, name) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 820 }, deviceScaleFactor: 2 });
  page.on("pageerror", (error) => console.error(`${name}: ${error.message}`));
  await page.goto(STUDIO + name);
  await page.waitForFunction(() => window.studioReady, null, { timeout: 30_000 });
  const data = await page.evaluate(readCanvas, name !== "portada");
  const file = path.join(OUTPUT, `${name}.webp`);
  fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
  console.log(`${name}.webp ${Math.round(fs.statSync(file).size / 1024)} KB`);
  await page.close();
}

(async () => {
  const names = process.argv.length > 2 ? process.argv.slice(2) : ALL;
  const browser = await chromium.launch();
  try {
    // Three at a time: each one keeps a processor busy.
    const queue = [...names];
    const worker = async () => {
      for (let name = queue.shift(); name; name = queue.shift()) await renderScene(browser, name);
    };
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    await browser.close();
  }
})();
