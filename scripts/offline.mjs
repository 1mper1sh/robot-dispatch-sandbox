import { mkdir, readFile, writeFile } from 'node:fs/promises';

const web = new URL('../web/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
const read = (file) => readFile(new URL(file, web), 'utf8');

// Keep ES module scopes intact, including the generated MoonBit runtime.
const imports = {};
for (const file of ['engine.js', 'map.mjs', 'duel.mjs', 'scenes.mjs', 'live.mjs']) {
  const data = Buffer.from(await read(file)).toString('base64');
  imports[`./${file}`] = `data:text/javascript;base64,${data}`;
}
const css = await read('style.css');
const app = await read('app.mjs');
const html = (await read('index.html'))
  .replace('<link rel="stylesheet" href="style.css" />', () => `<style>${css}</style>`)
  .replace('<script type="module" src="app.mjs"></script>', () =>
    `<script type="importmap">${JSON.stringify({ imports })}</script>
    <script type="module">${app}</script>`,
  );
if (!html.includes('<style>') || !html.includes('<script type="importmap">')) {
  throw new Error('Missing offline entry point in web/index.html');
}
await mkdir(dist, { recursive: true });
await writeFile(new URL('robot-dispatch.html', dist), html);
console.log('Built dist/robot-dispatch.html');
