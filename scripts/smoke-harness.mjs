/**
 * happy-dom harness: boots the built Angular app, waits for the first render and prints the
 * visible text as one JSON line. Driven by `scripts/smoke.mjs`; not meant to be run by hand.
 *
 * Canvas, IndexedDB and media decoding are stubbed here — this proves routing, dependency
 * injection and first paint, not pixel output.
 */
import { Window } from 'happy-dom';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIST = fileURLToPath(new URL('../dist/hd-status-saver/browser', import.meta.url));
const route = process.argv[2] ?? '/';

const window = new Window({ url: `http://localhost${route}` });
// Smoke runs as a returning user: first-launch onboarding is exercised by its own route.
window.localStorage.setItem('hds.onboarding', 'done');

const fakeContext = new Proxy(
  {
    canvas: null,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowBlur: 0,
    shadowColor: '#000',
    filter: 'none',
    globalCompositeOperation: 'source-over',
    measureText: (text) => ({ width: String(text).length * 8 }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
  },
  {
    get(target, key) {
      if (key in target) return target[key];
      return () => undefined;
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  },
);

const globals = [
  'document', 'navigator', 'location', 'history', 'CSS', 'localStorage', 'sessionStorage',
  'HTMLElement', 'HTMLCanvasElement', 'HTMLImageElement', 'HTMLMediaElement', 'HTMLInputElement',
  'Element', 'Node', 'DocumentFragment', 'ShadowRoot', 'SVGElement', 'Text', 'Comment',
  'Event', 'CustomEvent', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'FocusEvent', 'InputEvent',
  'MutationObserver', 'DOMRect', 'DOMParser', 'XMLHttpRequest', 'Blob', 'File', 'FileReader',
  'FormData', 'URL', 'Image', 'Audio', 'Option', 'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'matchMedia', 'devicePixelRatio', 'screen', 'scrollTo', 'structuredClone',
];
for (const key of globals) {
  const value = window[key];
  if (value !== undefined) {
    try {
      Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    } catch {
      /* some Node globals are getter-only; happy-dom's copies are not needed there */
    }
  }
}
Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true });
globalThis.self = window;
globalThis.performance = window.performance ?? performance;
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  dispatchEvent: () => false,
});
class StubObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
globalThis.IntersectionObserver = window.IntersectionObserver ?? StubObserver;
globalThis.ResizeObserver = window.ResizeObserver ?? StubObserver;
if (window.HTMLCanvasElement) {
  window.HTMLCanvasElement.prototype.getContext = function () {
    ignore = this;
    return fakeContext;
  };
  window.HTMLCanvasElement.prototype.toBlob = function (cb) {
    cb(new window.Blob([new Uint8Array([0])], { type: 'image/png' }));
  };
  window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AA==';
}
let ignore = null;

window.document.body.innerHTML = '<app-root></app-root>';

const files = readdirSync(DIST);
const polyfills = files.find((name) => /^polyfills(-.*)?\.js$/.test(name));
const main = files.find((name) => /^main(-.*)?\.js$/.test(name));

process.on('unhandledRejection', (error) => {
  console.error('UNHANDLED', error?.message ?? error);
});

await import(pathToFileURL(join(DIST, polyfills)).href);
await import(pathToFileURL(join(DIST, main)).href);
await new Promise((resolve) => setTimeout(resolve, 400));

const text = (window.document.body?.textContent ?? '').replace(/\s+/g, ' ').trim();
console.log(JSON.stringify({ route, length: text.length, text: text.slice(0, 240) }));
process.exit(0);
