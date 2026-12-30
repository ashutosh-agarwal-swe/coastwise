// A tiny static server for local play and testing: npm run serve, then open http://localhost:8080
// (Opening index.html straight from disk also works; a server matches how a website serves the game.)
// It serves the game and the pages beside it, and nothing else in the folder, and listens on this machine only.
// HOST=0.0.0.0 npm run serve opens it to the local network (a phone on the same Wi-Fi, say); PORT changes the port.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { root, pages, manifest } from './site.mjs';

const port = +process.env.PORT || 8080,
  host = process.env.HOST || '127.0.0.1';
const PUBLIC = new Map([
  ['/', 'index.html'],
  ...['index.html', 'sim.js', 'render.js', 'ui.js'].map(f => ['/' + f, f]),
  ...['icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].map(f => ['/' + f, 'site/' + f]),
  ...readdirSync(path.join(root, 'docs', 'images')).map(f => ['/images/' + f, 'docs/images/' + f]),
]);
// made afresh each time, so an edit to a document shows on reload
const made = name => (name === '/manifest.webmanifest' ? manifest() : pages()[name.slice(1)]);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};

export function handler(req, res) {
  // every step of reading the request is inside the handler, so a malformed address is a 400, never a crash
  let file, name;
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }
    name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    file = PUBLIC.get(name);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  const send = (status, body, type) =>
    res
      .writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
      .end(req.method === 'HEAD' ? undefined : body);
  if (file)
    return void readFile(path.join(root, file)).then(
      body => send(200, body, types[path.extname(file)] || 'application/octet-stream'),
      () => send(404, 'Not found', 'text/plain'),
    );
  try {
    const page = made(name);
    if (page) send(200, page, types[path.extname(name)]);
    else send(404, pages()['404.html'], types['.html']);
  } catch (e) {
    send(500, 'This page could not be made: ' + e.message, 'text/plain; charset=utf-8');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer(handler).listen(port, host, () =>
    console.log(
      `Serving the game on http://${host === '0.0.0.0' ? 'localhost' : host}:${port}${host === '0.0.0.0' ? " (and on this machine's network address)" : ''}`,
    ),
  );
}
