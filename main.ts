// NEON VELOCITY — the program that hands the game in.
// Copies this repository's game/ and screenshots/ into the output directory
// (MAKEFUN_OUTPUT_DIR, or /output in the grader) and writes
// /output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Node standard library only; run it twice and the bytes must match.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// The caps the competition's scorer applies: at most 4 screenshots, each at
// most 256 KiB, plus the game-tree limits buildDossier enforces itself.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  // buildDossier returns canonical JSON as bytes; validate them as JSON
  // (decoded, never re-encoded) and write the exact bytes it produced.
  const dossierBytes = buildDossier(outDir, caps);
  const dossierText = new TextDecoder().decode(dossierBytes);
  JSON.parse(dossierText);
  writeFileSync(join(outDir, 'dossier.json'), dossierBytes);
  console.log(`dossier written: ${join(outDir, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  for (const line of findProblems(outDir)) console.error(`  ${line}`);
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}

// Every problem buildDossier could be refusing on, checked independently so
// a local run names all of them at once instead of one at a time.
function findProblems(dir: string): string[] {
  const problems: string[] = [];
  const fmt = (n: number) => n.toLocaleString('en-US');

  const gameDir = join(dir, 'game');
  let gameFiles = 0;
  let gameBytes = 0;
  const walk = (d: string) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      problems.push(`dossier: ${d} cannot be read`);
      return;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) {
        gameFiles++;
        gameBytes += lstatSync(p).size;
        if (Buffer.byteLength(p) > GAME_PATH_MAX_BYTES) {
          problems.push(`dossier cap: ${p} is a path over ${fmt(GAME_PATH_MAX_BYTES)} bytes`);
        }
      } else {
        problems.push(`dossier: ${p} is a link or special file (game/ holds plain files only)`);
      }
    }
  };
  if (!existsSync(gameDir)) problems.push('dossier: game/ is missing');
  else {
    walk(gameDir);
    if (gameFiles > caps.game_max_files) problems.push(`dossier cap: game/ has ${fmt(gameFiles)} files (max ${fmt(caps.game_max_files)})`);
    if (gameBytes > caps.game_max_bytes) problems.push(`dossier cap: game/ is ${fmt(gameBytes)} bytes (max ${fmt(caps.game_max_bytes)})`);
    const index = join(gameDir, 'index.html');
    if (!existsSync(index)) problems.push('dossier: game/index.html is missing');
    else if (lstatSync(index).size > INDEX_HTML_MAX_BYTES) problems.push(`dossier cap: game/index.html is over ${fmt(INDEX_HTML_MAX_BYTES)} bytes`);
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShot = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotsDir)) {
    problems.push('dossier: screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
    if (shots.length === 0) problems.push('dossier: screenshots/ holds no image');
    if (shots.length > maxShots) problems.push(`dossier cap: screenshots/ has ${shots.length} files (max ${maxShots})`);
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const p = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push(`dossier: screenshots/${name}: bad name`);
      if (lstatSync(p).size > maxShot) problems.push(`dossier cap: screenshots/${name} is over ${fmt(maxShot)} bytes`);
      const head = readFileSync(p).subarray(0, 8);
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  return problems;
}
