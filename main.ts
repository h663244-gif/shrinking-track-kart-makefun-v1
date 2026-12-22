// Every Lap You Finish SHRINKS the Whole Track — entry program (Node 22,
// standard library only). The game itself is the static site under game/
// (index.html plus ES modules, no network requests); this program hands it
// in by copying game/ and screenshots/ beside the output directory and
// writing dossier.json with the vendored make.fun library, under the
// scorer's caps.
//
// Before copying, the entry is validated locally in deterministic (sorted)
// order — required files present, screenshot count, byte sizes and pixel
// dimensions inside the caps (parsed from the JPEG/PNG headers directly),
// shots.json agreeing with the files on disk, the three README badges
// present, and no network references in game sources — so a broken entry
// fails here with a readable list instead of failing in the grader.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it:    node serve.ts   then open the printed local address.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: text_max_bytes shapes the dossier text; the rest refuse
// an entry the scorer would refuse (over 4 screenshots or one over 256 KiB,
// over 993 entries in game/, over 48 MiB of game files, a game path over
// 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
const SCREENSHOT_LONG_SIDE_MAX = 1280;
const SCREENSHOT_SHORT_SIDE_MIN = 480;

// Walk a directory in sorted order so validation output is byte-identical
// on every machine and every run.
function walkSorted(root: string): string[] {
  const found: string[] = [];
  const visit = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) found.push(relative(root, path));
    }
  };
  visit(root);
  return found.sort();
}

// Pixel dimensions from the file header alone: PNG IHDR, or the first JPEG
// start-of-frame segment. Returns null when neither parses, which the
// caller reports as a broken screenshot.
function imageDimensions(bytes: Buffer): { width: number; height: number } | null {
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length > 24 && pngSignature.every((value, index) => bytes[index] === value)) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      const marker = bytes[offset + 1];
      const segmentLength = bytes.readUInt16BE(offset + 2);
      const isStartOfFrame = marker >= 0xc0 && marker <= 0xcf
        && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isStartOfFrame) {
        return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
      }
      offset += 2 + segmentLength;
    }
  }
  return null;
}

function validateEntry(): string[] {
  const problems: string[] = [];
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');
  if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
  if (!existsSync(join(here, 'vendor', 'makefun-game.ts'))) problems.push('vendor/makefun-game.ts is missing');
  if (!existsSync(join(here, 'LICENSE'))) problems.push('LICENSE is missing');
  if (!existsSync(join(here, 'README.md'))) {
    problems.push('README.md is missing');
  } else {
    const readme = readFileSync(join(here, 'README.md'), 'utf8');
    const badgeCount = (readme.match(/make\.fun\/badge\//g) ?? []).length;
    if (badgeCount !== 3) problems.push(`README.md holds ${badgeCount} make.fun badges (want 3)`);
  }

  const gameFiles = existsSync(gameDir) ? walkSorted(gameDir) : [];
  let gameBytes = 0;
  for (const rel of gameFiles) {
    const path = join(gameDir, rel);
    gameBytes += statSync(path).size;
    if (Buffer.byteLength(rel) > (caps.game_path_max_bytes ?? 1000)) {
      problems.push(`game/${rel} path is over ${caps.game_path_max_bytes} bytes`);
    }
    if (/\.(?:html|js|mjs|css)$/.test(rel)) {
      const text = readFileSync(path, 'utf8');
      if (/https?:\/\//.test(text)) problems.push(`game/${rel} references the network`);
    }
  }
  if (gameFiles.length > (caps.game_max_files ?? 993)) problems.push(`game/ holds ${gameFiles.length} files`);
  if (gameBytes > (caps.game_max_bytes ?? 50331648)) problems.push(`game/ holds ${gameBytes} bytes`);

  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort()
    : [];
  if (shots.length < 3 || shots.length > (caps.screenshots?.max ?? 4)) {
    problems.push(`screenshots/ holds ${shots.length} images (want 3 or 4)`);
  }
  for (const name of shots) {
    const path = join(shotsDir, name);
    const bytes = statSync(path).size;
    if (bytes > (caps.screenshots?.max_bytes ?? 262144)) {
      problems.push(`screenshots/${name} is ${bytes} bytes (over the cap)`);
    }
    if (!/\.(?:jpg|jpeg|png)$/i.test(name)) {
      problems.push(`screenshots/${name} is not a JPEG or PNG`);
      continue;
    }
    const dimensions = imageDimensions(readFileSync(path));
    if (!dimensions) {
      problems.push(`screenshots/${name} header does not parse as an image`);
    } else {
      const longSide = Math.max(dimensions.width, dimensions.height);
      const shortSide = Math.min(dimensions.width, dimensions.height);
      if (longSide > SCREENSHOT_LONG_SIDE_MAX) {
        problems.push(`screenshots/${name} long side is ${longSide}px (over ${SCREENSHOT_LONG_SIDE_MAX})`);
      }
      if (shortSide < SCREENSHOT_SHORT_SIDE_MIN) {
        problems.push(`screenshots/${name} short side is ${shortSide}px (under ${SCREENSHOT_SHORT_SIDE_MIN})`);
      }
    }
  }
  // shots.json, when present, must name exactly the screenshots on disk so
  // the cover order the maker intended is the order the judge sees.
  const shotsJsonPath = join(here, 'shots.json');
  if (existsSync(shotsJsonPath)) {
    try {
      const declared = JSON.parse(readFileSync(shotsJsonPath, 'utf8')) as Array<{ name: string }>;
      const declaredNames = declared.map((entry) => entry.name).sort();
      if (JSON.stringify(declaredNames) !== JSON.stringify(shots)) {
        problems.push(`shots.json names ${declaredNames.join(', ')} but screenshots/ holds ${shots.join(', ')}`);
      }
    } catch {
      problems.push('shots.json does not parse as JSON');
    }
  }
  return problems;
}

const problems = validateEntry();
if (problems.length > 0) {
  console.error('main.ts: entry validation failed:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exitCode = 1;
} else {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    console.log(`dossier.json written to ${out}`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  }
}
