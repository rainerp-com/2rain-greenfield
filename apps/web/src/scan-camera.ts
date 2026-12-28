import { createHash } from 'node:crypto';

import { FONT_STYLESHEET_HREF } from './surface-assets.js';

/**
 * SCAN-1: the reader of a phone's camera, in a small window of its own that a
 * page opens. It is the only answer of this server whose browser may use the
 * camera, and it may do nothing else: no connection, no form, no picture leaves
 * it (`connect-src 'none'`), and its one script is pinned by its hash. What it
 * hands on is the code it read, to the page it was opened from, in this browser
 * alone; that page then does what it does for any scan (`scan-client.ts`).
 *
 * The codes are read by the browser itself. One that cannot, as on an iPhone,
 * is told so: no reader of ours and no package is shipped for it.
 */
export const CAMERA_PATH = '/scan-camera';
const CAMERA_SCRIPT = String.raw`(() => {
  const said = document.querySelector('[data-camera-said]');
  const video = document.querySelector('video');
  const several = document.querySelector('[name="several"]');
  const missed = document.querySelector('[data-camera-missed]');
  const say = (words) => { said.textContent = words; };
  const lost = new Set();
  const tell = () => { missed.textContent = lost.size ? 'Not taken, scan again: ' + [...lost].join(', ') : ''; };
  const channel = /^#[0-9a-f-]{36}$/.test(location.hash) ? new BroadcastChannel('northstar-scan-' + location.hash.slice(1)) : null;
  let stream = null;
  let over = false;
  // A code is read only when a page said that it took it. Between two pages of
  // the tab there may be none for a moment: the next one gets what is open.
  const WAIT = 10_000;
  const open = new Map();
  let page = null;
  let count = 0;
  const send = (n) => { if (page) channel.postMessage({ to: page, n, code: open.get(n).code, until: open.get(n).until }); };
  const hand = (code) => new Promise((done) => {
    count += 1;
    const n = count;
    const answered = (taken) => { if (open.delete(n)) done(taken); };
    open.set(n, { code, until: Date.now() + WAIT, answered });
    setTimeout(() => answered(false), WAIT);
    send(n);
  });
  if (channel) {
    channel.onmessage = ({ data }) => {
      if (typeof data?.here === 'string') {
        page = data.here;
        for (const n of open.keys()) send(n);
      } else open.get(data?.answer)?.answered(data.taken === true);
    };
    channel.postMessage({ opened: true });
  }
  const end = () => {
    if (over) return;
    over = true;
    if (channel) channel.postMessage({ over: true });
    if (stream) for (const track of stream.getTracks()) track.stop();
    stream = null;
    if (channel) channel.close();
  };
  document.querySelector('[data-camera-close]').addEventListener('click', () => { end(); window.close(); say('You can close this page.'); });
  window.addEventListener('pagehide', end);
  if (!channel) return say('Open this from a page of the application, with “Scan with the camera”.');
  if (!('BarcodeDetector' in window)) return say('This browser cannot read codes with the camera. On an iPhone none can yet. Use a handheld scanner, or type the code.');
  if (!navigator.mediaDevices) return say('This browser gives no camera to this page.');
  // A code is counted once until it has left the picture for this long.
  const GONE = 1200;
  const seen = new Map();
  const start = async () => {
    const known = await BarcodeDetector.getSupportedFormats();
    if (!known.length) return say('This phone cannot read codes with the camera. Use a handheld scanner, or type the code.');
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
    if (over) return end();
    video.srcObject = stream;
    await video.play();
    say('Hold a code before the camera.');
    const detector = new BarcodeDetector({ formats: known });
    while (!over) {
      const found = video.readyState >= 2 ? await detector.detect(video).catch(() => []) : [];
      const now = performance.now();
      for (const { rawValue } of found) {
        const code = String(rawValue || '').trim();
        if (!code || over) continue;
        const last = seen.get(code);
        seen.set(code, now);
        if (last !== undefined && now - last < GONE) continue;
        say('Handing on ' + code + '…');
        const taken = hand(code).then((yes) => {
          say(yes ? 'Read: ' + code : 'No page took ' + code + '.');
          if (yes) lost.delete(code);
          else lost.add(code);
          tell();
          return yes;
        });
        if (!several.checked && (await taken)) { end(); window.close(); say('Read: ' + code + '. You can close this page.'); return; }
      }
      await new Promise((next) => setTimeout(next, 120));
    }
  };
  start().catch((error) => say(error && error.name === 'NotAllowedError' ? 'The camera was not allowed for this page. Allow it in the browser, then open it again.' : 'The camera could not be opened. Is another application using it?'));
})();`;
const CAMERA_HASH = `sha256-${createHash('sha256').update(CAMERA_SCRIPT).digest('base64')}`;

/** What only this answer says; every other page says `camera=()`. */
export const CAMERA_HEADERS = Object.freeze({
  'content-security-policy': `default-src 'none'; script-src '${CAMERA_HASH}'; style-src 'self'; font-src 'self'; connect-src 'none'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
  'referrer-policy': 'no-referrer',
});
export const NO_CAMERA = 'camera=()';

export const cameraPage = (stylesheetHref: string): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Scan with the camera</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${stylesheetHref}"></head><body class="scan-camera"><p role="status" data-camera-said>Starting the camera…</p><p role="alert" data-camera-missed></p><video playsinline muted></video><label><input type="checkbox" name="several"> Several, one after the other</label><p>The picture stays on this phone. Only the code goes on, to the page you came from.</p><button type="button" class="secondary-action" data-camera-close>Close</button><script>${CAMERA_SCRIPT}</script></body></html>`;
