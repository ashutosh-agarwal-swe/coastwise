// Serves a built site the way GitHub Pages does, for the tests: below /coastwise/, compressed, with the 404 page.
// The address is 127.0.0.2 where the machine allows it, which the game takes for a published site (no test handle).
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { root } from '../../scripts/site.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
};
// hold(name): true drops the connection for that file, as a bad network does
export async function serveSite({ dir = path.join(root, 'dist', 'site'), local = false } = {}) {
  if (!existsSync(path.join(dir, 'index.html'))) throw new Error('No build to serve: run npm run package first');
  const state = { dir, drop: () => false, log: [] };
  const server = createServer((req, res) => {
    const name =
      decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/coastwise\//, '') || 'index.html';
    state.log.push(name);
    if (state.drop(name)) return void req.socket.destroy();
    let file = path.join(state.dir, name),
      status = 200;
    if (!file.startsWith(state.dir) || !existsSync(file) || !statSync(file).isFile()) {
      file = path.join(state.dir, '404.html');
      status = 404;
    }
    const type = types[path.extname(file)] || 'application/octet-stream',
      body = readFileSync(file),
      zip = /text|json|xml|svg/.test(type);
    res
      .writeHead(status, {
        'content-type': type,
        'cache-control': 'max-age=600',
        ...(zip ? { 'content-encoding': 'gzip' } : {}),
      })
      .end(zip ? gzipSync(body) : body);
  });
  const listen = host =>
    new Promise((ok, no) => {
      server.once('error', no);
      server.listen(0, host, ok);
    });
  let host = local ? '127.0.0.1' : '127.0.0.2';
  await listen(host).catch(() => listen((host = '127.0.0.1'))); // macOS has only 127.0.0.1
  return Object.assign(state, {
    home: `http://${host}:${server.address().port}/coastwise/`,
    close: () => server.close(),
  });
}
