import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

// Table for CRC32 calculation
const crcTable: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) {
      c = 0xedb88320 ^ (c >>> 1);
    } else {
      c = c >>> 1;
    }
  }
  crcTable[n] = c;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createPngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);

  const typeBuf = Buffer.from(type, 'ascii');
  const crcBody = Buffer.concat([typeBuf, data]);
  const crcVal = Buffer.alloc(4);
  crcVal.writeUInt32BE(crc32(crcBody), 0);

  return Buffer.concat([len, typeBuf, data, crcVal]);
}

/**
 * Creates a valid RGBA PNG buffer with an emerald/cyan RETRACE badge motif.
 */
function createRetracePng(width: number, height: number): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR: 13 bytes
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // 8 bits per channel
  ihdrData[9] = 6; // RGBA color type
  ihdrData[10] = 0; // deflate
  ihdrData[11] = 0; // filter method 0
  ihdrData[12] = 0; // no interlace

  const ihdrChunk = createPngChunk('IHDR', ihdrData);

  // Scanlines with filter byte 0
  const rowBytes = width * 4;
  const rawScanlines = Buffer.alloc(height * (rowBytes + 1));

  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * 0.46;
  const innerRadius = radius * 0.82;

  let offset = 0;
  for (let y = 0; y < height; y++) {
    rawScanlines[offset++] = 0; // Filter: None

    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      let r = 9;   // #090b10 base dark
      let g = 11;
      let b = 16;
      let a = 255;

      if (dist <= radius) {
        // Outer dark circle with border
        if (dist > radius - 2) {
          // Border: emerald
          r = 16; g = 185; b = 129; a = 255;
        } else if (dist <= innerRadius) {
          // Central reticle / radar styling
          const angle = Math.atan2(dy, dx);
          const isCrosshair =
            Math.abs(dx) < Math.max(1, width * 0.04) ||
            Math.abs(dy) < Math.max(1, height * 0.04);
          
          if (isCrosshair && dist < radius * 0.7) {
            r = 52; g = 211; b = 153; a = 255; // light emerald
          } else if (dist < radius * 0.25) {
            r = 16; g = 185; b = 129; a = 255; // core center
          } else {
            // Gradient fill
            const t = dist / radius;
            r = Math.floor(10 + t * 10);
            g = Math.floor(30 + (1 - t) * 40);
            b = Math.floor(40 + (1 - t) * 30);
            a = 255;
          }
        } else {
          r = 16; g = 185; b = 129; a = 180;
        }
      } else {
        // Outside circle: transparent
        r = 0; g = 0; b = 0; a = 0;
      }

      rawScanlines[offset++] = r;
      rawScanlines[offset++] = g;
      rawScanlines[offset++] = b;
      rawScanlines[offset++] = a;
    }
  }

  const compressedData = zlib.deflateSync(rawScanlines);
  const idatChunk = createPngChunk('IDAT', compressedData);
  const iendChunk = createPngChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

async function main() {
  console.log('Generating RETRACE icons for Extension and PWA...');

  const rootDir = path.resolve(__dirname, '..');
  const extIconsDir = path.join(rootDir, 'extension', 'icons');
  const pwaIconsDir = path.join(rootDir, 'public', 'icons');

  fs.mkdirSync(extIconsDir, { recursive: true });
  fs.mkdirSync(pwaIconsDir, { recursive: true });

  // Extension icons (strictly required by Manifest V3)
  const extSizes = [16, 48, 128];
  for (const s of extSizes) {
    const p = path.join(extIconsDir, `icon-${s}.png`);
    fs.writeFileSync(p, createRetracePng(s, s));
    console.log(`✓ Extension icon: ${p} (${s}x${s}px)`);
  }

  // PWA icons
  const pwaSizes = [192, 512];
  for (const s of pwaSizes) {
    const p = path.join(pwaIconsDir, `icon-${s}.png`);
    fs.writeFileSync(p, createRetracePng(s, s));
    console.log(`✓ PWA icon: ${p} (${s}x${s}px)`);
  }

  // Maskable icon
  const maskablePath = path.join(pwaIconsDir, 'icon-maskable-512.png');
  fs.writeFileSync(maskablePath, createRetracePng(512, 512));
  console.log(`✓ PWA maskable icon: ${maskablePath} (512x512px)`);

  console.log('All icons generated successfully.');
}

main().catch((err) => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
