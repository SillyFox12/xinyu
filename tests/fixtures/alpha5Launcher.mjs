// The launcher normally owns port 3177. Give this isolated installation its
// own loopback port, keeping the same browser origin across restarts.
import {Server} from 'node:http';

const listen = Server.prototype.listen;
Server.prototype.listen = function (_port, host, ...args) {
  return listen.call(this, Number(process.argv[2]), host, ...args);
};
globalThis.fetch = async () => {throw Error('Unexpected network request from launcher test');};
const {server, origin} = await import('../../local/server.mjs');
Server.prototype.listen = listen;

const port = server.address().port;
const host = '127.0.0.1:' + port;
server.prependListener('request', request => {
  if (request.headers.host === host) request.headers.host = new URL(origin).host;
  if (request.headers.origin === 'http://' + host) request.headers.origin = origin;
});
process.on('disconnect', () => server.close());
process.send(port);
