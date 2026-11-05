// ============================================================
// clip.js — обработка видеоклипов (ffmpeg) и кэширование
// ============================================================
// Обработка клипа:
//   1. ffmpeg: кадры 2.5 или 5 fps, 256x256 (contain+pad), режем на 4 тайла 128x128;
//   2. извлекаем mp3 (если в видео есть звук);
//   3. перемежёвываем 4 набора тайлов в одну плоскую папку frames/:
//      кадр i -> 0000+i*4 (верх-лево), +1 (верх-право), +2 (низ-лево), +3 (низ-право);
//   4. framesBuilder.js собирает frames.zip (PNG) и frames.bin (палитровые байты).
// Также: вычисление отпечатка источника (mtime+размер), zip-кэш (frames.zip +
// frames.bin + mp3), запись файла.

const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const archiver = require('archiver');
const { buildFramesArtifacts, readFramesInfo, countZipPngs } = require('./framesBuilder');

const ffmpegPath = require('ffmpeg-static');

// ===================== ВЫПОЛНЕНИЕ FFMPEG =====================

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, args, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`ffmpeg: ${(stderr || '').trim() || error.message}`));
      } else {
        resolve();
      }
    });
  });
}

// ===================== ОБРАБОТКА КЛИПА =====================

async function handleClipProcess(event, inputPath, requestedFps) {
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Файл не найден: ${inputPath}`);
  }

  const fps = Number(requestedFps) === 5 ? 5 : 2.5;

  // Рабочая временная папка для этого клипа
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-work-'));
  const tl = path.join(workDir, 'tl');
  const tr = path.join(workDir, 'tr');
  const bl = path.join(workDir, 'bl');
  const br = path.join(workDir, 'br');
  const framesDir = path.join(workDir, 'frames');
  const mp3Path = path.join(workDir, 'audio.mp3');
  [tl, tr, bl, br, framesDir].forEach(d => fs.mkdirSync(d, { recursive: true }));

  // Общий фильтр: 256x256 с полями + выбранный fps
  const base = `scale=256:256:force_original_aspect_ratio=decrease,pad=256:256:(ow-iw)/2:(oh-ih)/2,fps=${fps}`;

  // 1. Кадры -> 4 набора тайлов (один проход декодирования)
  const args = [
    '-y', '-loglevel', 'warning',
    '-i', inputPath,
    '-filter_complex',
    `[0:v]${base},split=4[a][b][c][d];` +
    `[a]crop=128:128:0:0[tl];` +
    `[b]crop=128:128:128:0[tr];` +
    `[c]crop=128:128:0:128[bl];` +
    `[d]crop=128:128:128:128[br]`,
    '-map', '[tl]', path.join(tl, '%04d.png'),
    '-map', '[tr]', path.join(tr, '%04d.png'),
    '-map', '[bl]', path.join(bl, '%04d.png'),
    '-map', '[br]', path.join(br, '%04d.png')
  ];
  await runFfmpeg(args);

  const frameFiles = fs.readdirSync(tl).filter(f => f.endsWith('.png')).sort();
  const framesCount = frameFiles.length;
  if (framesCount === 0) {
    throw new Error('ffmpeg не создал ни одного кадра');
  }

  // 2. mp3 (если в видео есть звук — команда может упасть, игнорируем)
  let hasAudio = false;
  try {
    await runFfmpeg(['-y', '-loglevel', 'warning', '-i', inputPath, '-vn', '-c:a', 'libmp3lame', '-q:a', '4', mp3Path]);
    hasAudio = fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 0;
    if (!hasAudio) fs.rmSync(mp3Path, { force: true });
  } catch (e) {
    console.log('ℹ️ mp3 не извлечён (нет звука?):', e.message);
  }

  // 3. Перемежёванный merge: кадр i -> 4*i, 4*i+1, 4*i+2, 4*i+3
  const pad4 = (n) => String(n).padStart(4, '0') + '.png';
  for (let i = 0; i < framesCount; i++) {
    const f = frameFiles[i];
    fs.copyFileSync(path.join(tl, f), path.join(framesDir, pad4(i * 4)));
    fs.copyFileSync(path.join(tr, f), path.join(framesDir, pad4(i * 4 + 1)));
    fs.copyFileSync(path.join(bl, f), path.join(framesDir, pad4(i * 4 + 2)));
    fs.copyFileSync(path.join(br, f), path.join(framesDir, pad4(i * 4 + 3)));
  }

  // Чистим промежуточные папки
  [tl, tr, bl, br].forEach(d => fs.rmSync(d, { recursive: true, force: true }));

  const tilesCount = framesCount * 4;
  console.log(`🎬 Клип обработан: ${framesCount} кадров -> ${tilesCount} тайлов, ${fps} fps, mp3=${hasAudio}`);

  return {
    workDir,
    framesDir,
    mp3Path,
    tilesCount,
    framesCount,
    hasAudio,
    fps
  };
}

// ===================== ДЛИТЕЛЬНОСТЬ ВИДЕО =====================
// Запускаем ffmpeg только с -i (без выхода): в stderr он выводит
// "Duration: HH:MM:SS.ss". Возвращает длительность в секундах.
function handleClipDuration(event, inputPath) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, ['-i', inputPath], { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      // ffmpeg без выходного файла завершится ошибкой, но метаданные уже выведены
      const text = `${stderr || ''}\n${stdout || ''}`;
      const match = text.match(/Duration:\s*(\d+):(\d+):(\d+\.?\d*)/);
      if (!match) {
        reject(new Error('Не удалось определить длительность видео'));
        return;
      }
      const seconds = parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 + parseFloat(match[3]);
      resolve({ seconds });
    });
  });
}

// ===================== ОТПЕЧАТОК ИСТОЧНИКА (кэш) =====================

function handleClipFingerprint(event, filePath) {
  const st = fs.statSync(filePath);
  return { size: st.size, mtimeMs: Math.round(st.mtimeMs) };
}

// ===================== ПРОВЕРКА КЭША =====================

function handleClipCacheExists(event, cachePath) {
  return fs.existsSync(cachePath);
}

// ===================== ZIP-КЭШ =====================

function handleClipZip(event, { files, zipPath }) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(zipPath), { recursive: true });

    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => {
      console.log(`💾 Кэш создан: ${zipPath} (${archive.pointer()} байт)`);
      resolve({ success: true });
    });
    output.on('error', reject);
    archive.on('error', reject);

    archive.pipe(output);
    for (const file of files || []) {
      if (file && fs.existsSync(file)) {
        archive.file(file, { name: path.basename(file) });
      }
    }
    archive.finalize();
  });
}

// ===================== СБОРКА frames.zip + frames.bin =====================

async function handleClipBuildFrames(event, { framesDir, dataJson, outDir }) {
  const result = await buildFramesArtifacts({ framesDir, dataJson, outDir });
  console.log(`🧩 frames.bin: ${result.framesBinPath} (${result.bin.size} байт), frames.zip: ${result.framesZipPath} (${result.zip.size} байт)`);
  return result;
}

// ===================== ОЧИСТКА РАБОЧЕЙ ПАПКИ =====================

function handleClipCleanup(event, workDir) {
  if (workDir && fs.existsSync(workDir)) {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
  return { success: true };
}

// ===================== ЗАПИСЬ ФАЙЛА (data.json) =====================

function handleClipWriteFile(event, filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return { success: true };
}

// ===================== РАСПАКОВКА КЭША =====================
// Распаковывает zip-кэш во временную папку (для повторной отправки
// без повторной обработки ffmpeg). Возвращает путь к папке.
function handleClipUnzip(event, zipPath) {
  const AdmZip = require('adm-zip');
  if (!fs.existsSync(zipPath)) {
    throw new Error(`Кэш не найден: ${zipPath}`);
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-unzip-'));
  const zip = new AdmZip(zipPath);
  zip.extractAllTo(workDir, true);
  const framesZipPath = path.join(workDir, 'frames.zip');
  const framesBinPath = path.join(workDir, 'frames.bin');
  const framesInfo = readFramesInfo(framesBinPath);
  const tilesCount = countZipPngs(framesZipPath);
  console.log(`📦 Кэш распакован: ${workDir}`);
  return { workDir, framesZipPath, framesBinPath, framesInfo, tilesCount };
}

// ===================== РЕГИСТРАЦИЯ =====================

function registerClipHandlers() {
  ipcMain.handle('clip-process', handleClipProcess);
  ipcMain.handle('clip-duration', handleClipDuration);
  ipcMain.handle('clip-fingerprint', handleClipFingerprint);
  ipcMain.handle('clip-cache-exists', handleClipCacheExists);
  ipcMain.handle('clip-zip', handleClipZip);
  ipcMain.handle('clip-unzip', handleClipUnzip);
  ipcMain.handle('clip-build-frames', handleClipBuildFrames);
  ipcMain.handle('clip-cleanup', handleClipCleanup);
  ipcMain.handle('clip-write-file', handleClipWriteFile);
}

module.exports = { registerClipHandlers };
