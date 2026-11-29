/* Local development bridge. Production runs the exact built Worker fetch handler. */
import http from 'node:http';
import { stat, readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
const workerFile = fileURLToPath(new URL('../dist/server/index.js', import.meta.url));
const flag = name => {const i=process.argv.indexOf(name); return i>=0?process.argv[i+1]:undefined;};
const port = Number(flag('--port')||process.env.PORT||4173);
const host = flag('--host')||process.env.HOST||'0.0.0.0';
let currentStamp='', currentWorker;
const server=http.createServer(async(incoming,outgoing)=>{
  try {
    if(incoming.url==='/__qa/mobile'){
      outgoing.writeHead(200,{'content-type':'text/html;charset=utf-8'});
      outgoing.end('<!doctype html><html><head><meta charset="utf-8"><title>390px viewport verification</title><style>body{margin:0;background:#e7e7e9;font:14px system-ui;padding:20px}p{margin:0 0 12px}iframe{width:390px;height:844px;border:1px solid #bbb;background:white}</style></head><body><p>QA：同一成品页面，390 × 844 CSS px 内嵌视窗</p><iframe title="390px 移动视窗" src="/"></iframe></body></html>');
      return;
    }
    if(incoming.url?.startsWith('/__qa/subpath/prompt-atlas/')){
      outgoing.writeHead(200,{'content-type':'text/html;charset=utf-8'});
      outgoing.end(await readFile(new URL('../dist-static/index.html',import.meta.url)));
      return;
    }
    const stamp=String((await stat(workerFile)).mtimeMs);
    if(stamp!==currentStamp){currentWorker=(await import(pathToFileURL(workerFile).href+'?build='+stamp)).default;currentStamp=stamp;}
    const init={method:incoming.method,headers:incoming.headers};
    if(!['GET','HEAD'].includes(incoming.method)){init.body=incoming;init.duplex='half';}
    const response=await currentWorker.fetch(new Request('http://'+incoming.headers.host+incoming.url,init),{},{});
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch(error) {
    console.error('Preview failed:',error.message);
    outgoing.writeHead(500,{'content-type':'text/plain;charset=utf-8'});
    outgoing.end('Preview unavailable. Run npm run build and retry.');
  }
});
server.listen(port,host,()=>console.log(`Prompt Atlas preview listening on ${host}:${port}`));
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
