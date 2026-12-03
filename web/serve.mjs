import {createServer} from 'node:http';
import {mkdirSync, readFileSync, readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from './dist/server/index.js';

const port = Number(process.env.PORT || 4173);
const host = process.env.TABLE_HOST || '127.0.0.1';
mkdirSync('.table-data', {recursive:true});
const database = new DatabaseSync('.table-data/table.sqlite');
const migrations = readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort();
let applied = database.prepare('PRAGMA user_version').get().user_version;
if (applied===0 && database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'entries'").get()) {
  applied = 1;
}
for (const [index,name] of migrations.entries()) {
  if (index<applied) continue;
  database.exec('BEGIN;\n'+readFileSync('drizzle/'+name,'utf8')+'\nPRAGMA user_version = '+(index+1)+';\nCOMMIT;');
}
const DB = {
  prepare(sql) {
    const statement = database.prepare(sql);
    const wrap = args => ({
      all: () => ({results: statement.all(...args)}),
      first: () => statement.get(...args),
      run: () => ({meta: statement.run(...args)})
    });
    return {...wrap([]), bind: (...args) => wrap(args)};
  }
};
createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = new Request('http://' + req.headers.host + req.url, {
      method: req.method,
      headers: req.headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined
    });
    const response = await worker.fetch(request, {DB, LOCAL_PREVIEW: true});
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500).end('服务器暂时无法响应');
  }
}).listen(port, host, () => console.log('果果的小餐桌  http://' + host + ':' + port));
