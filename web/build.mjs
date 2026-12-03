import {readFileSync, readdirSync, mkdirSync, writeFileSync} from 'node:fs';
import {catalog, groupInfo} from './public/catalog.js';

const types = {html:'text/html; charset=utf-8', css:'text/css; charset=utf-8', js:'text/javascript; charset=utf-8', svg:'image/svg+xml', jpg:'image/jpeg', png:'image/png', webp:'image/webp', webmanifest:'application/manifest+json'};
const assets = {};
for (const entry of readdirSync('public', {recursive: true, withFileTypes: true})) {
  if (!entry.isFile()) continue;
  const dir = entry.parentPath.replaceAll('\\', '/');
  const file = dir + '/' + entry.name;
  const type = types[file.split('.').pop()];
  if (!type) throw new Error('Unknown asset type: ' + file);
  assets[file.slice('public'.length)] = [type, readFileSync(file).toString('base64')];
}
const src = readFileSync('push.mjs','utf8').replace(/^export (?=(?:async )?function)/gm,'') + '\n' + readFileSync('worker.mjs', 'utf8');
const menuData = JSON.stringify({groups:groupInfo,stock:catalog.map(({id,name})=>({id,name}))});
mkdirSync('dist/server', {recursive: true});
writeFileSync('dist/server/index.js', src + '\nconst files = ' + JSON.stringify(assets) +
  ";\nconst assets = Object.fromEntries(Object.entries(files).map(([url, [type, data]]) => [url, [type, Uint8Array.from(atob(data), c => c.charCodeAt(0))]]));\nexport default createWorker(assets, " +
  menuData + ");\n");
