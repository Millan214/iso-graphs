// Comprobación en un navegador real (Chrome, Chromium o Edge sin interfaz): estado del visor y captura PNG.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const CANDIDATES = {
  win32: [
    process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Google/Chrome/Application/chrome.exe'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
    process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Microsoft/Edge/Application/msedge.exe')
  ],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge']
};

export function findBrowser() {
  if (process.env.ISOFLOW_CHROME && existsSync(process.env.ISOFLOW_CHROME)) return process.env.ISOFLOW_CHROME;
  return (CANDIDATES[process.platform] || CANDIDATES.linux).filter(Boolean).find(p => existsSync(p)) || null;
}

function run(browser, args, timeout = 60000) {
  const profile = mkdtempSync(join(tmpdir(), 'isoflow-chrome-'));
  try {
    return spawnSync(browser, [
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--force-prefers-reduced-motion', `--user-data-dir=${profile}`, ...args
    ], { encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  } finally { try { rmSync(profile, { recursive: true, force: true }); } catch (e) {} }
}

// abre el HTML, deja correr el visor y lee el estado que publica en <body data-*>; con png también guarda una captura
export function browserCheck(html, { png = null, width = 1400, height = 900 } = {}) {
  const browser = findBrowser();
  if (!browser) return { ok: null, skipped: 'no se encontró Chrome, Chromium ni Edge (define ISOFLOW_CHROME con su ruta)' };
  const url = pathToFileURL(resolve(html)).href, size = `--window-size=${width},${height}`;
  const dom = run(browser, [size, '--virtual-time-budget=3000', '--dump-dom', url]);
  if (dom.error) return { ok: false, browser, error: dom.error.message };
  const m = /<body([^>]*)>/.exec(dom.stdout || '');
  const attr = k => { const r = new RegExp(`data-${k}="([^"]*)"`).exec(m ? m[1] : ''); return r ? r[1] : null; };
  const state = attr('isoflow');
  const res = {
    browser, state,
    routes: Number(attr('routes')), bridges: Number(attr('bridges')), shared: Number(attr('relaxed')), unrouted: Number(attr('unrouted'))
  };
  res.ok = state === 'ready' && res.unrouted === 0;
  if (state !== 'ready') res.error = state === 'error' ? 'el visor no pudo iniciar WebGL o Three.js' : 'el visor no llegó a dibujarse (¿error de JavaScript o sin red para Three.js?)';
  if (png) {
    rmSync(resolve(png), { force: true });
    const shot = run(browser, [size, '--virtual-time-budget=3000', `--screenshot=${resolve(png)}`, url]);
    res.png = existsSync(resolve(png)) ? resolve(png) : null;
    if (!res.png) res.pngError = (shot.stderr || '').split('\n').slice(-3).join(' ').trim() || 'sin captura';
  }
  return res;
}
