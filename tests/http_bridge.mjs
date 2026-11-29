/* Local verification bridge only; deployed Workers use their native fetch API. */
import http from 'node:http';
import {pathToFileURL} from 'node:url';
const file = process.argv[2];
if (!file) throw new Error('Pass the built Worker module path.');
const worker = (await import(pathToFileURL(file).href)).default;
const server = http.createServer(async (incoming, outgoing) => {
  try {
    const init = {method: incoming.method, headers: incoming.headers};
    if (!['GET', 'HEAD'].includes(incoming.method)) { init.body = incoming; init.duplex = 'half'; }
    const request = new Request('http://' + incoming.headers.host + incoming.url, init);
    const response = await worker.fetch(request, {}, {});
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500, {'content-type': 'text/plain'});
    outgoing.end('Local bridge failure');
  }
});
server.listen(0, '127.0.0.1', () => process.stdout.write(JSON.stringify({port: server.address().port}) + '\n'));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
