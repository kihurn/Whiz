import { moduleOrder, changeModule, packSubject } from './module-actions.js';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { realpathSync, mkdirSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { mergeImport, problem } from './packs.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const randomKey = () => randomBytes(32).toString('base64url');
const mime = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.txt':'text/plain'};
const files = new Set(['index.html','base.css','home.js','profiles.js','module-actions.js','learner.js','learner.css','engine.js','admin.js','admin.css','pack.schema.json','example.json','generation-prompt.txt']);

export function createWhiz({directory=join(root,'.data')}={}) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  const db = new DatabaseSync(join(directory,'whiz.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS packs(id TEXT PRIMARY KEY,title TEXT NOT NULL,draft TEXT NOT NULL,revision INTEGER NOT NULL,published TEXT,token TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS module_order(subject TEXT PRIMARY KEY, position INTEGER NOT NULL);`);
  const row = id => db.prepare('SELECT * FROM packs WHERE id=?').get(id);
  for (const name of ['wakefulness-sleep','cs-fundamentals']) {
    const seed = JSON.parse(readFileSync(join(root,'seed',name+'.json')));
    if (row(seed.id)) continue;
    mergeImport(null,seed);
    const json=JSON.stringify(seed);
    db.prepare('INSERT OR IGNORE INTO packs VALUES(?,?,?,1,?,?)').run(seed.id,seed.title,json,json,randomKey());
  }
  const meta = r => ({id:r.id,title:r.title,revision:r.revision,published:!!r.published,token:r.token});
  async function body(req) {
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) throw problem(415,'Send application/json.');
    const chunks=[]; let size=0;
    for await (const c of req) {
      size+=c.length;
      if(size>5*1024*1024) throw problem(413,'The import exceeds 5 MB.');
      chunks.push(c);
    }
    try {const result=JSON.parse(Buffer.concat(chunks)); if (!result || Array.isArray(result) || typeof result!=='object') throw Error(); return result;}
    catch {throw problem(400,'Expected a JSON object.');}
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const send=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
    try {
      const host=req.headers.host||'';
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) throw problem(403,'Use the local Whiz address.');
      const path=new URL(req.url,'http://'+host).pathname;
      const post=req.method==='POST';
      if (!post && req.method!=='GET') throw problem(405,'Method unavailable.');
      if (post && req.headers.origin && req.headers.origin!=='http://'+host) throw problem(403,'Cross-origin write refused.');
      if(path==='/api/catalog' && !post) {
        const packs = [];
        for (const r of db.prepare('SELECT published,token,revision FROM packs WHERE token IS NOT NULL').all()) {
          const p = JSON.parse(r.published);
          const subject = packSubject(p);
          packs.push({id:p.id,title:p.title,token:r.token,subject,revision:r.revision,cardIds:p.flashcards.map(card=>card.id),
            questions:p.questions.length,flashcards:p.flashcards.length,topics:p.topics.map(t=>t.title)});
        }
        return send({packs,order:moduleOrder(db,[...new Set(packs.map(p=>p.subject))])});
      }
      const shared=path.match(/^\/api\/p\/([\w-]+)$/);
      if (shared && !post) {
        const r=db.prepare('SELECT published FROM packs WHERE token=?').get(shared[1]);
        if (!r?.published) throw problem(404,'This share link is unavailable.');
        return send(JSON.parse(r.published));
      }
      if (path==='/api/admin'||path.startsWith('/api/admin/')) {
        if(path==='/api/admin/module' && post) return send(changeModule(db,await body(req)));
        if(path==='/api/admin'&&!post) return send({packs:db.prepare('SELECT id,title,revision,published IS NOT NULL AS published,token FROM packs ORDER BY title').all().map(meta)});
        if(post && ['/api/admin/preview','/api/admin/apply'].includes(path)) {
          const input=await body(req);
          const current=typeof input.pack?.id==='string'?row(input.pack.id):null;
          if ((current?.revision??0)!==input.revision) throw problem(409,'The draft changed. Reload and preview your changes again.');
          const result=mergeImport(current&&JSON.parse(current.draft),input.pack,input.deletions);
          if(path.endsWith('/preview')) return send(result);
          const p=result.pack;
          if(current) {
            const changed=db.prepare('UPDATE packs SET title=?,draft=?,revision=revision+1 WHERE id=? AND revision=?').run(p.title,JSON.stringify(p),p.id,input.revision);
            if(!changed.changes) throw problem(409,'Reload this draft.');
          } else db.prepare('INSERT INTO packs(id,title,draft,revision) VALUES(?,?,?,1)').run(p.id,p.title,JSON.stringify(p));
          return send({ok:true});
        }
        const match=path.match(/^\/api\/admin\/([\w-]+)(?:\/(publish|revoke))?$/);
        if(match){
          const input=post?await body(req):null;
          const r=row(match[1]);
          if(!r) throw problem(404,'Pack not found.');
          if(!post&&!match[2]) return send({...meta(r),pack:JSON.parse(r.draft)});
          if(post&&match[2]){
            if(input.revision!==r.revision) throw problem(409,'Reload this pack before changing sharing.');
            const token=match[2]==='publish'?(r.token||randomKey()):null;
            db.prepare('UPDATE packs SET published=?,token=?,revision=revision+1 WHERE id=?').run(token?r.draft:null,token,r.id);
            return send({ok:true,token});
          }
        }
      }
      if(post || path.startsWith('/api/')) throw problem(404,'Route not found.');
      if (path === '/admin' || path === '/admin/') {
        res.writeHead(302,{Location:'/#editing'});return res.end();
      }
      const page=/^\/(?:preview\/[\w-]+|p\/[\w-]+)?$/.test(path);
      const file=page?'index.html':path.slice(1);
      if(!files.has(file)) throw problem(404,'Page not found.');
      const bytes=readFileSync(join(root,'public',file));
      res.writeHead(200,{'Content-Type':mime[extname(file)]+'; charset=utf-8'});res.end(bytes);
    } catch(e) {
      if(!e.status) console.error(e);
      send({error:e.status?e.message:'Whiz could not complete this request.',errors:e.errors||[]},e.status||500);
    }
  });
  server.on('close',()=>db.close());
  return server;
}
if(process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  const port=Number(process.env.PORT||4173);
  createWhiz().listen(port,'127.0.0.1',()=>console.log('Whiz is running at http://127.0.0.1:'+port));
}
