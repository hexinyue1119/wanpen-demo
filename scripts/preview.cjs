const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const types = {'.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.png':'image/png', '.jpg':'image/jpeg'};
http.createServer((req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep) || pathname.includes('/.git')) {res.writeHead(403);res.end();return;}
    const data = fs.readFileSync(file);
    res.writeHead(200, {'Content-Type':(types[path.extname(file)] || 'application/octet-stream')+'; charset=utf-8','Cache-Control':'no-store'});
    res.end(data);
  } catch {res.writeHead(404);res.end();}
}).listen(4320, '127.0.0.1', () => console.log('Preview: http://127.0.0.1:4320/'));
