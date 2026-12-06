// Downloads the static TTF fonts embedded in generated PDFs/DOCX into public/fonts.
// Arimo is metric-compatible with Arial (the reference quotation); Noto Sans Bengali covers ৳ and Bangla names.
// Google Fonts serves full static TTFs when the request has no browser user agent.
import { mkdir, writeFile } from "node:fs/promises";

const families = [
  { css: "Arimo:ital,wght@0,400;0,700;1,400;1,700", name: "Arimo" },
  { css: "Noto+Sans+Bengali:wght@400;700", name: "NotoSansBengali" },
];
await mkdir("public/fonts", { recursive: true });
for (const f of families) {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${f.css}`)).text();
  const faces = [...css.matchAll(/font-style:\s*(\w+);\s*font-weight:\s*(\d+);[\s\S]*?src:\s*url\(([^)]+)\)/g)];
  if (!faces.length) throw new Error(`No faces for ${f.name}:\n${css.slice(0, 300)}`);
  for (const [, style, weight, url] of faces) {
    const file = `public/fonts/${f.name}-${weight}${style === "italic" ? "i" : ""}.ttf`;
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
    await writeFile(file, buf);
    console.log(file, buf.length);
  }
}
