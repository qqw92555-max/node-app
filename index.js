'use strict';
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = parseInt(process.env.PORT || '8080', 10);

// UUID: from env, else local .uuid file (never commit / publish it), else generate+store
function loadUuid() {
  if (process.env.UUID) return process.env.UUID.trim();
  const f = path.join(__dirname, '.uuid');
  try {
    const v = fs.readFileSync(f, 'utf8').trim();
    if (v) return v;
  } catch (_) {}
  const v = require('crypto').randomUUID();
  try { fs.writeFileSync(f, v + '\n', { mode: 0o600 }); } catch (_) {}
  return v;
}
const UUID = loadUuid();
const uuidBytes = Buffer.from(UUID.replace(/-/g, ''), 'hex');

// Subscription node hosts from env (placeholders until deployed)
const NODES = [
  { host: process.env.NODE_US_HOST || 'us-placeholder.up.railway.app', name: process.env.NODE_US_NAME || '美国加利福尼亚' },
  { host: process.env.NODE_SG_HOST || 'sg-placeholder.up.railway.app', name: process.env.NODE_SG_NAME || '新加坡' },
];

function subscription() {
  const lines = NODES.map(n =>
    `vless://${UUID}@${n.host}:443?encryption=none&security=tls&type=ws&host=${n.host}&path=%2Fws#${encodeURIComponent(n.name)}`
  );
  return Buffer.from(lines.join('\n'), 'utf8').toString('base64');
}

const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
  } else if (url === '/sub') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(subscription());
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = (req.url || '').split('?')[0];
  if (url !== '/ws') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});

// VLESS over WebSocket: parse header, open TCP to target, relay both ways
wss.on('connection', ws => {
  let tcp = null;
  let headerDone = false;
  let pending = Buffer.alloc(0);

  const cleanup = () => {
    try { if (tcp) tcp.destroy(); } catch (_) {}
    try { ws.close(); } catch (_) {}
  };

  ws.on('message', data => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (headerDone) {
      if (tcp && !tcp.destroyed) tcp.write(buf);
      return;
    }
    pending = Buffer.concat([pending, buf]);
    // Minimum header: version(1)+uuid(16)+addonLen(1)+cmd(1)+port(2)+addrType(1)
    if (pending.length < 22) return;
    try {
      let off = 0;
      const version = pending[off++];
      const id = pending.subarray(off, off + 16); off += 16;
      if (!id.equals(uuidBytes)) { cleanup(); return; }
      const addonLen = pending[off++];
      off += addonLen;
      if (pending.length < off + 4) return; // wait for more
      const cmd = pending[off++]; // 1=TCP, 2=UDP (UDP unsupported)
      const port = pending.readUInt16BE(off); off += 2;
      const addrType = pending[off++];
      let host;
      if (addrType === 1) { // IPv4
        if (pending.length < off + 4) return;
        host = [...pending.subarray(off, off + 4)].join('.'); off += 4;
      } else if (addrType === 2) { // domain
        const len = pending[off++];
        if (pending.length < off + len) return;
        host = pending.subarray(off, off + len).toString('utf8'); off += len;
      } else if (addrType === 3) { // IPv6
        if (pending.length < off + 16) return;
        const parts = [];
        for (let i = 0; i < 16; i += 2) parts.push(pending.readUInt16BE(off + i).toString(16));
        host = parts.join(':'); off += 16;
      } else { cleanup(); return; }

      if (cmd !== 1) { cleanup(); return; }
      headerDone = true;
      const rest = pending.subarray(off);
      pending = Buffer.alloc(0);

      tcp = net.connect(port, host, () => {
        // VLESS response header: version + addonLen(0)
        if (ws.readyState === ws.OPEN) ws.send(Buffer.from([version, 0]));
        if (rest.length) tcp.write(rest);
      });
      tcp.on('data', chunk => { if (ws.readyState === ws.OPEN) ws.send(chunk); });
      tcp.on('error', cleanup);
      tcp.on('close', () => { try { ws.close(); } catch (_) {} });
    } catch (_) { cleanup(); }
  });

  ws.on('close', () => { try { if (tcp) tcp.destroy(); } catch (_) {} });
  ws.on('error', cleanup);
});

server.listen(PORT, () => {
  console.log(`listening on ${PORT}`);
});
