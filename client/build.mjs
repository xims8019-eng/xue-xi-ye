// 和 AI 订阅比价站 client/build.mjs 一样的思路：把 client/src 的静态文件
// 拷到 client/dist（vercel.json 的 outputDirectory），再把
// data/learning.json 一起拷过去，供前端直接读。
//
// app.js / styles.css 按内容哈希改名（app.<hash>.js），index.html 里同步
// 改引用，避免浏览器或 CDN 缓存住旧版。
import { cp, mkdir, rm, readFile, writeFile, rename } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "client", "dist");

const hashOf = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 8);

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, "data"), { recursive: true });
await cp(path.join(root, "client", "src"), out, { recursive: true });
await cp(path.join(root, "data", "learning.json"), path.join(out, "data", "learning.json"));
await cp(path.join(root, "data", "vocab.json"), path.join(out, "data", "vocab.json"));

const appHash = hashOf(await readFile(path.join(out, "app.js")));
const cssHash = hashOf(await readFile(path.join(out, "styles.css")));
await rename(path.join(out, "app.js"), path.join(out, `app.${appHash}.js`));
await rename(path.join(out, "styles.css"), path.join(out, `styles.${cssHash}.css`));
const html = await readFile(path.join(out, "index.html"), "utf8");
await writeFile(
  path.join(out, "index.html"),
  html.replace("./app.js", `./app.${appHash}.js`).replace("./styles.css", `./styles.${cssHash}.css`),
);
console.log(`built ${out} (app.${appHash}.js, styles.${cssHash}.css)`);
