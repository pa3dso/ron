'use strict';

// Genereert simpele PNG-iconen zodat de app zonder externe assets werkt.
// Draai: node scripts/gen-icons.js

const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

function png(width, height, rgba) {
  // rgba: Buffer of length width*height*4
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0, 0);
    return Buffer.concat([len, td, crc]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makeIcon(size, [r, g, b], { bars = true } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const pad = Math.round(size * 0.12);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let a = 0;
      let cr = r, cg = g, cb = b;
      const inBox = x >= pad && x < size - pad && y >= pad && y < size - pad;
      if (inBox) {
        a = 255;
        if (bars) {
          // drie horizontale "tickerregels"
          const rel = (y - pad) / (size - 2 * pad);
          const band = Math.floor(rel * 3);
          if ((band === 0 || band === 2) && ((x + y) % 2 === 0)) { cr = 255; cg = 255; cb = 255; }
        }
      }
      buf[i] = cr;
      buf[i + 1] = cg;
      buf[i + 2] = cb;
      buf[i + 3] = a;
    }
  }
  return png(size, size, buf);
}

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, 'tray-on.png'), makeIcon(16, [59, 130, 246]));
fs.writeFileSync(path.join(outDir, 'tray-off.png'), makeIcon(16, [110, 118, 130]));
fs.writeFileSync(path.join(outDir, 'icon.png'), makeIcon(512, [59, 130, 246]));

console.log('iconen geschreven naar', outDir);
