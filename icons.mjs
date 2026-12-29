// Compile the SVG into opaque home screen icons. The OS applies its own mask.
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
const source = await readFile("public/icon.svg", "utf8");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  for (const [file, size] of [
    ["apple-touch-icon", 180],
    ["icon-192", 192],
    ["icon-512", 512],
    ["icon-maskable", 512],
  ]) {
    const svg = await page.evaluate(
      ({ source, size, maskable }) => {
        const doc = new DOMParser().parseFromString(source, "image/svg+xml");
        doc.querySelector("rect").removeAttribute("rx");
        if (maskable)
          doc
            .querySelector("g")
            .setAttribute("transform", "translate(6.4 6.4) scale(.8)");
        doc.documentElement.setAttribute("width", size);
        doc.documentElement.setAttribute("height", size);
        return new XMLSerializer().serializeToString(doc);
      },
      { source, size, maskable: file === "icon-maskable" },
    );
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>body{margin:0}svg{display:block}</style>${svg}`,
    );
    await writeFile(`public/${file}.png`, await page.screenshot());
  }
} finally {
  await browser.close();
}
