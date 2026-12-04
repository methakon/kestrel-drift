// Renders the four planned shots of Kestrel Drift with headless Chromium over the DevTools
// protocol: serves game/ on a local port, opens each scene's query, waits for the staging
// promise, and writes a PNG at 1280x720. No dependency beyond Node 22's own http module and
// the Chromium binary; the same browser the bounty's screenshots are meant to come from.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve, normalize, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SHOT_PLAN } from '../game/src/shots.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(join(here, '..', 'game'));
const outDir = resolve(join(here, '..', 'screenshots'));
const PORT = 8731;
const CHROME = process.env.CHROME_BIN || '/usr/bin/chromium-browser';
const WIDTH = 1280;
const HEIGHT = 720;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

function serve() {
  return new Promise((done) => {
    const server = createServer(async (request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === '/') pathname = '/index.html';
      const file = resolve(join(root, normalize(pathname)));
      if (!file.startsWith(root + sep)) {
        response.writeHead(403).end('forbidden');
        return;
      }
      try {
        const body = await readFile(file);
        response.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream' });
        response.end(body);
      } catch {
        response.writeHead(404).end('not found');
      }
    });
    server.listen(PORT, '127.0.0.1', () => done(server));
  });
}

/** A minimal DevTools-protocol client over the browser's WebSocket, on Node's own `net`. */
async function connectCDP(wsUrl) {
  const { createHash, randomBytes } = await import('node:crypto');
  const { connect } = await import('node:net');
  const url = new URL(wsUrl);
  const key = randomBytes(16).toString('base64');
  const socket = connect({ host: url.hostname, port: Number(url.port) });
  await new Promise((ok, fail) => {
    socket.once('connect', ok);
    socket.once('error', fail);
  });
  socket.write(
    `GET ${url.pathname}${url.search} HTTP/1.1\r\nHost: ${url.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
  );
  let handshake = Buffer.alloc(0);
  await new Promise((ok) => {
    const onData = (chunk) => {
      handshake = Buffer.concat([handshake, chunk]);
      const end = handshake.indexOf('\r\n\r\n');
      if (end === -1) return;
      socket.off('data', onData);
      if (!handshake.toString('latin1', 0, end).includes('101')) throw new Error(`websocket refused: ${handshake.toString('latin1', 0, 200)}`);
      ok();
    };
    socket.on('data', onData);
  });
  void createHash;

  let buffer = Buffer.alloc(0);
  const pending = new Map();
  let nextId = 1;

  function send(method, params = {}, sessionId) {
    const id = nextId++;
    const payload = JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params });
    const body = Buffer.from(payload, 'utf8');
    const mask = randomBytes(4);
    let header;
    if (body.length < 126) {
      header = Buffer.from([0x81, 0x80 | body.length]);
    } else if (body.length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(body.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(body.length), 2);
    }
    const masked = Buffer.alloc(body.length);
    for (let i = 0; i < body.length; i += 1) masked[i] = body[i] ^ mask[i % 4];
    socket.write(Buffer.concat([header, mask, masked]));
    return new Promise((ok, fail) => pending.set(id, { ok, fail }));
  }

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 2) return;
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      let length = buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        length = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }
      if (buffer.length < offset + length) return;
      const payload = buffer.subarray(offset, offset + length);
      buffer = buffer.subarray(offset + length);
      if (opcode === 0x8) return;
      if (opcode === 0x9) continue;
      if (!fin) continue;
      let message;
      try {
        message = JSON.parse(payload.toString('utf8'));
      } catch {
        continue;
      }
      if (message.id && pending.has(message.id)) {
        const { ok, fail } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) fail(new Error(`${message.error.message} (${message.error.code})`));
        else ok(message.result);
      }
    }
  });

  return { send, close: () => socket.end() };
}

async function main() {
  const server = await serve();
  const userDir = join(here, '..', '.chrome-profile');
  await mkdir(outDir, { recursive: true });
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=9333',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${WIDTH},${HEIGHT}`,
      `--user-data-dir=${userDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let chromeLog = '';
  chrome.stderr.on('data', (chunk) => {
    chromeLog += chunk.toString();
  });

  // Wait for the DevTools endpoint to answer.
  let version = null;
  for (let i = 0; i < 120; i += 1) {
    await new Promise((ok) => setTimeout(ok, 250));
    try {
      const res = await fetch('http://127.0.0.1:9333/json/version');
      version = await res.json();
      break;
    } catch {
      /* keep waiting */
    }
  }
  if (!version) {
    chrome.kill('SIGKILL');
    server.close();
    throw new Error(`chromium never opened its devtools port:\n${chromeLog.slice(-2000)}`);
  }

  const browser = await connectCDP(version.webSocketDebuggerUrl);
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => browser.send(method, params, sessionId);

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
  });

  for (const shot of SHOT_PLAN) {
    const target = `http://127.0.0.1:${PORT}/index.html${shot.query}`;
    await cdp('Page.navigate', { url: target });
    // Wait for the page's own staging promise, then for one more paint.
    let ready = false;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const { result } = await cdp('Runtime.evaluate', {
        expression: 'window.__kestrelReady ? window.__kestrelReady.then(v => JSON.stringify(v)) : null',
        awaitPromise: true,
        returnByValue: true,
      });
      if (result?.value) {
        ready = true;
        break;
      }
      await new Promise((ok) => setTimeout(ok, 150));
    }
    if (!ready) throw new Error(`scene ${shot.name} never became ready`);
    await new Promise((ok) => setTimeout(ok, 450));
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(join(outDir, shot.name), Buffer.from(data, 'base64'));
    const bytes = (await readFile(join(outDir, shot.name))).length;
    console.log(`wrote screenshots/${shot.name} (${bytes} bytes) ${shot.query}`);
    void existsSync;
  }

  browser.close();
  chrome.kill('SIGKILL');
  server.close();
}

main().catch((err) => {
  console.error('render failed:', err.message);
  process.exit(1);
});
