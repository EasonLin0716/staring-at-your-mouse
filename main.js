import { pick } from './match.js';

const STOP_DELAY = 350; // how long the mouse must rest to count as stopped (ms)
const JITTER = 4; // movements smaller than this are ignored (px)
const HISTORY_KEY = 'seen-photos'; // photos already shown, kept across reloads

const stage = document.querySelector('#stage');
const status = document.querySelector('#status');
const credit = document.querySelector('#credit');
const marker = document.querySelector('#tap-cursor');
const debug = new URLSearchParams(location.search).has('debug');

let photos = [];
let history = loadHistory(); // file names, newest first
let shownAt = null; // cursor position the current photo is aimed at
let cursor = null;
let touching = false;
let timer = 0;
let request = 0; // bumped on every move so late-loading photos are discarded

function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return []; // storage blocked or corrupted
  }
}

function remember(file) {
  history = [file, ...history.filter((f) => f !== file)].slice(0, photos.length);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // storage blocked: history just lasts until reload
  }
}

const say = (text) => {
  status.textContent = text;
  status.hidden = !text;
};

function promptForInput() {
  say(matchMedia('(pointer: coarse)').matches ? 'Tap anywhere.' : 'Move your mouse anywhere, then stop.');
}

function schedule() {
  clearTimeout(timer);
  request++;
  document.body.classList.add('moving');
  say('');
  if (!touching) timer = setTimeout(show, cursor.touch ? 0 : STOP_DELAY);
}

async function show(attempt = 0) {
  if (!cursor || !photos.length) return;
  const id = ++request;
  const target = { ...cursor };
  const view = { w: innerWidth, h: innerHeight };
  const found = pick(photos, target, view, history);
  if (!found) return say('Nobody wants to look here. Try another spot.');

  const { photo, x, y, scale, flip } = found;
  const img = new Image();
  img.alt = 'Someone staring at your cursor';
  img.draggable = false;
  img.src = `photos/${photo.file}`;
  remember(photo.file);
  const slow = setTimeout(() => id === request && say('Finding someone…'), 400);
  try {
    await img.decode();
  } catch {
    if (id !== request) return;
    if (attempt < 3) return show(attempt + 1);
    const retry = target.touch ? 'Tap' : 'Move your mouse';
    return say(`The photo failed to load. ${retry} to try again.`);
  } finally {
    clearTimeout(slow);
  }
  if (id !== request) return; // the mouse moved again while the photo was loading

  const w = photo.w * scale;
  img.style.width = `${w}px`;
  img.style.height = `${photo.h * scale}px`;
  img.style.transform = flip ? `translate(${x + w}px, ${y}px) scaleX(-1)` : `translate(${x}px, ${y}px)`;
  stage.replaceChildren(img);
  credit.textContent = `${photo.artist} · ${photo.license}`;
  credit.title = 'Photo source (cropped, may be mirrored)';
  credit.href = photo.source;
  credit.hidden = false;
  shownAt = target;
  say('');
  document.body.classList.remove('moving');
  if (debug) drawDebug(found, target);
}

function drawDebug(found, target) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;inset:0;width:100%;height:100%">
    <line x1="${found.eyeX}" y1="${found.eyeY}" x2="${target.x}" y2="${target.y}" stroke="red" stroke-width="3"/>
    <circle cx="${target.x}" cy="${target.y}" r="8" fill="lime"/>
    <text x="12" y="28" fill="lime" font-size="18">${found.photo.file} err ${found.error.toFixed(1)}°</text></svg>`;
  stage.insertAdjacentHTML('beforeend', svg);
}

function placeMarker() {
  const { x, y } = cursor;
  const sx = x + 18 > innerWidth ? -1 : 1;
  const sy = y + 24 > innerHeight ? -1 : 1;
  marker.style.transform = `translate(${x - 2}px, ${y - 2}px) scale(${sx}, ${sy})`;
}

function onPointer(event) {
  if (event.target === credit) return; // keep the credit link clickable
  const touch = event.pointerType === 'touch';
  if (touch && (!event.isPrimary || event.type === 'pointerenter')) return;
  if (!touch && event.type === 'pointerup') return;
  touching = touch && event.type !== 'pointerup';
  cursor = { x: event.clientX, y: event.clientY, touch };
  marker.toggleAttribute('hidden', !touch);
  if (touch) placeMarker();
  if (!photos.length) return; // list not loaded yet; it starts by itself once loaded
  if (!touch && shownAt && !shownAt.touch && Math.hypot(cursor.x - shownAt.x, cursor.y - shownAt.y) < JITTER) return;
  shownAt = null;
  schedule();
}

function onLeave(event) {
  const cancelled = event.type === 'pointercancel';
  if (cancelled ? !touching || !event.isPrimary : event.pointerType !== 'mouse' || cursor?.touch) return;
  touching = false;
  marker.setAttribute('hidden', '');
  clearTimeout(timer);
  request++; // discard any photo still loading
  cursor = null;
  shownAt = null;
  if (!photos.length) return;
  document.body.classList.add('moving');
  if (cancelled) return promptForInput();
  say('Your mouse left the page. Nobody can find it.');
}

promptForInput();
addEventListener('pointermove', onPointer);
document.documentElement.addEventListener('pointerenter', onPointer);
document.documentElement.addEventListener('pointerleave', onLeave);
addEventListener('pointerdown', onPointer);
addEventListener('pointerup', onPointer);
addEventListener('pointercancel', onLeave);
addEventListener('resize', () => {
  if (!cursor) return;
  if (cursor.touch) {
    cursor.x = Math.min(cursor.x, innerWidth - 1);
    cursor.y = Math.min(cursor.y, innerHeight - 1);
    placeMarker();
  }
  schedule();
});

try {
  const res = await fetch('photos.json');
  if (!res.ok) throw new Error(res.status);
  photos = await res.json();
  if (cursor) schedule();
} catch {
  say('Could not load the photo list. Open this page through a local server (npm start).');
}
