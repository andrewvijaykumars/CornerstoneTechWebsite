import http from 'node:http';
import tls from 'node:tls';
const PROXY = { host: 'proxy.cat.com', port: 80 };
const EDGE = 'cornerstonetech-7ag.pages.dev:443';
const HOST = 'cornerstonetech.co.in';
function get(path) {
  return new Promise((resolve) => {
    const req = http.request({ ...PROXY, method: 'CONNECT', path: EDGE, timeout: 20000 });
    req.on('connect', (res, socket) => {
      if (res.statusCode !== 200) return resolve(`proxy ${res.statusCode}`);
      const s = tls.connect({ socket, servername: HOST }, () => {
        s.write(`GET ${path} HTTP/1.1\r\nHost: ${HOST}\r\nUser-Agent: Mozilla/5.0 (Windows NT 10.0) Chrome/131\r\nAccept: text/html,application/json\r\nConnection: close\r\n\r\n`);
      });
      let buf = '';
      s.on('data', (d) => { buf += d.toString('latin1'); if (buf.length > 4000) s.end(); });
      s.on('end', () => {
        const status = buf.split('\r\n')[0];
        const loc = /\r\nlocation: ([^\r]+)/i.exec(buf)?.[1] ?? '';
        resolve(`${status.replace('HTTP/1.1 ', '')}${loc ? '  -> ' + loc.split('?')[0] : ''}`);
      });
      s.on('error', (e) => resolve('tls error ' + e.message));
    });
    req.on('error', (e) => resolve('error ' + e.message));
    req.on('timeout', () => { req.destroy(); resolve('timeout'); });
    req.end();
  });
}
for (const p of ['/', '/insights/', '/admin/', '/cms/', '/admin/manifest.webmanifest', '/api/admin/summary?days=30', '/api/admin/export', '/api/cms/auth']) console.log(p.padEnd(30), await get(p));
