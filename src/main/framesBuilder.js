const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const archiver = require('archiver');
const { PNG } = require('pngjs');

const PALETTE_PATH = path.join(__dirname, 'imageframe', 'mc_palette_1.21.1.json');
const TILE = 128;
const BLOB = TILE * TILE;
const HEADER_SIZE = 64;
const VERSION = 1;
const MAGIC = Buffer.from('IFRB', 'ascii');
const DITHER_NEAREST = 0;
const DITHER_FLOYD = 1;
const LUT_SIZE = 1 << 24;
const LUT_UNKNOWN = 255;

let paletteState = null;
let paletteLut = null;

function loadPalette() {
  if (paletteState) return paletteState;
  const data = JSON.parse(fs.readFileSync(PALETTE_PATH, 'utf8'));
  const opaqueStart = data.opaque_start == null ? 4 : data.opaque_start;
  const colors = data.colors.filter(c => c.index >= opaqueStart);
  paletteState = {
    data,
    pr: Uint16Array.from(colors.map(c => c.rgb[0])),
    pg: Uint16Array.from(colors.map(c => c.rgb[1])),
    pb: Uint16Array.from(colors.map(c => c.rgb[2])),
    pi: Uint8Array.from(colors.map(c => c.index))
  };
  paletteLut = new Uint8Array(LUT_SIZE);
  paletteLut.fill(LUT_UNKNOWN);
  return paletteState;
}

function nearestIndex(r, g, b) {
  const state = loadPalette();
  const key = (r << 16) | (g << 8) | b;
  const cached = paletteLut[key];
  if (cached !== LUT_UNKNOWN) return cached;
  const pr = state.pr;
  const pg = state.pg;
  const pb = state.pb;
  const pi = state.pi;
  let best = -1;
  let bestIndex = 0;
  for (let i = 0; i < pr.length; i++) {
    const rmean = (r + pr[i]) / 2;
    const dr = r - pr[i];
    const dg = g - pg[i];
    const db = b - pb[i];
    const d = (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db;
    if (best < 0 || d < best) {
      best = d;
      bestIndex = pi[i];
    }
  }
  paletteLut[key] = bestIndex;
  return bestIndex;
}

function parseDataJson(dataJson) {
  const data = typeof dataJson === 'string' ? JSON.parse(dataJson) : dataJson;
  const width = Number(data.width);
  const height = Number(data.height);
  const mapdata = data.mapdata;
  if (!Array.isArray(mapdata) || mapdata.length !== width * height) {
    throw new Error(`mapdata tiles ${mapdata ? mapdata.length : 0} != width*height ${width * height}`);
  }
  const frames = mapdata[0].images.length;
  for (let i = 0; i < mapdata.length; i++) {
    if (mapdata[i].images.length !== frames) {
      throw new Error(`tile ${i} has ${mapdata[i].images.length} frames, expected ${frames}`);
    }
  }
  return { data, width, height, mapdata, frames };
}

function convertPngToBytes(filePath) {
  const png = PNG.sync.read(fs.readFileSync(filePath));
  if (png.width !== TILE || png.height !== TILE) {
    throw new Error(`expected ${TILE}x${TILE} PNG, got ${png.width}x${png.height}: ${filePath}`);
  }
  const data = png.data;
  const out = Buffer.alloc(BLOB);
  for (let i = 0, p = 0; i < BLOB; i++, p += 4) {
    if (data[p + 3] < 128) {
      out[i] = 0;
    } else {
      out[i] = nearestIndex(data[p], data[p + 1], data[p + 2]);
    }
  }
  return out;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function collectNames(parsed) {
  const names = [];
  const seen = new Set();
  for (const tile of parsed.mapdata) {
    for (const name of tile.images) {
      if (!seen.has(name)) {
        seen.add(name);
        names.push(name);
      }
    }
  }
  return names;
}

function buildFramesBin({ parsed, framesDir, outPath, reuseExisting }) {
  if (reuseExisting && fs.existsSync(outPath)) {
    const info = readFramesInfo(outPath);
    if (info && info.width === parsed.width && info.height === parsed.height && info.tiles === parsed.mapdata.length && info.frames === parsed.frames && info.dither === DITHER_NEAREST) {
      return { path: outPath, reused: true, ...info };
    }
  }

  const ditherName = String(parsed.data.ditheringType || 'nearest-color').toLowerCase();
  if (ditherName !== 'nearest-color') {
    throw new Error(`unsupported ditheringType: ${ditherName}`);
  }

  const names = collectNames(parsed);
  const pool = [];
  const poolIndex = new Map();
  const nameIndex = new Map();

  for (const name of names) {
    const blob = convertPngToBytes(path.join(framesDir, name));
    const digest = sha256(blob);
    let index = poolIndex.get(digest);
    if (index === undefined) {
      index = pool.length;
      poolIndex.set(digest, index);
      pool.push(blob);
    }
    nameIndex.set(name, index);
  }

  const tiles = parsed.mapdata.length;
  const frames = parsed.frames;
  const indexCount = tiles * frames;
  const header = Buffer.alloc(HEADER_SIZE);
  MAGIC.copy(header, 0);
  header.writeUInt16LE(VERSION, 4);
  header.writeUInt16LE(parsed.width, 6);
  header.writeUInt16LE(parsed.height, 8);
  header.writeUInt16LE(tiles, 10);
  header.writeUInt16LE(frames, 12);
  header.writeUInt8(DITHER_NEAREST, 14);
  header.writeUInt8(0, 15);
  header.writeUInt32LE(pool.length, 16);
  header.writeUInt32LE(BLOB, 20);
  header.writeUInt32LE(indexCount, 24);
  header.writeUInt32LE(HEADER_SIZE, 28);

  const indices = Buffer.alloc(indexCount * 4);
  let offset = 0;
  for (const tile of parsed.mapdata) {
    for (const name of tile.images) {
      indices.writeUInt32LE(nameIndex.get(name), offset);
      offset += 4;
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const fd = fs.openSync(outPath, 'w');
  try {
    fs.writeSync(fd, header);
    for (const blob of pool) fs.writeSync(fd, blob);
    if (offset > 0) fs.writeSync(fd, indices);
  } finally {
    fs.closeSync(fd);
  }

  return {
    path: outPath,
    reused: false,
    width: parsed.width,
    height: parsed.height,
    tiles,
    frames,
    dither: DITHER_NEAREST,
    poolCount: pool.length,
    indexCount,
    size: fs.statSync(outPath).size
  };
}

function readFramesInfo(binPath) {
  if (!fs.existsSync(binPath)) return null;
  const fd = fs.openSync(binPath, 'r');
  try {
    const header = Buffer.alloc(HEADER_SIZE);
    const read = fs.readSync(fd, header, 0, HEADER_SIZE, 0);
    if (read < HEADER_SIZE || !header.subarray(0, 4).equals(MAGIC)) return null;
    const version = header.readUInt16LE(4);
    if (version !== VERSION) return null;
    const width = header.readUInt16LE(6);
    const height = header.readUInt16LE(8);
    const tiles = header.readUInt16LE(10);
    const frames = header.readUInt16LE(12);
    const dither = header.readUInt8(14);
    const poolCount = header.readUInt32LE(16);
    const blobSize = header.readUInt32LE(20);
    const indexCount = header.readUInt32LE(24);
    const headerSize = header.readUInt32LE(28);
    const stat = fs.statSync(binPath);
    if (blobSize !== BLOB || indexCount !== tiles * frames) return null;
    if (headerSize + poolCount * blobSize + indexCount * 4 !== stat.size) return null;
    return { width, height, tiles, frames, dither, poolCount, blobSize, indexCount, headerSize, size: stat.size };
  } finally {
    fs.closeSync(fd);
  }
}

function buildFramesZip({ parsed, framesDir, outPath }) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const output = fs.createWriteStream(outPath);
    const archive = archiver('zip', { store: true });
    output.on('close', () => {
      resolve({ path: outPath, size: archive.pointer() });
    });
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    const names = collectNames(parsed);
    for (const name of names) {
      archive.file(path.join(framesDir, name), { name });
    }
    archive.finalize();
  });
}

async function buildFramesArtifacts({ framesDir, dataJson, outDir }) {
  const parsed = parseDataJson(dataJson);
  const targetDir = outDir || framesDir;
  const binPath = path.join(targetDir, 'frames.bin');
  const zipPath = path.join(targetDir, 'frames.zip');
  const bin = buildFramesBin({ parsed, framesDir, outPath: binPath, reuseExisting: true });
  const zip = await buildFramesZip({ parsed, framesDir, outPath: zipPath });
  return {
    framesDir,
    framesBinPath: binPath,
    framesZipPath: zipPath,
    tiles: parsed.mapdata.length,
    frames: parsed.frames,
    bin,
    zip
  };
}

function countZipPngs(zipPath) {
  if (!fs.existsSync(zipPath)) return 0;
  const AdmZip = require('adm-zip');
  const zip = new AdmZip(zipPath);
  return zip.getEntries().filter(e => !e.isDirectory && /\.png$/i.test(e.entryName)).length;
}

module.exports = {
  buildFramesArtifacts,
  buildFramesBin,
  buildFramesZip,
  readFramesInfo,
  countZipPngs
};
