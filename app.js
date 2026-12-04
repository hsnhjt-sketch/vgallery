// منطق اصلی نمایشگاه مجازی
import * as THREE from 'three';
import { WORKS } from './works.js';
import { VOTE_API_URL } from './vote-config.js';

/* =========================================================
   ۰) تشخیص دستگاه لمسی
   ========================================================= */
const isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches)
             || ('ontouchstart' in window);

/* =========================================================
   ۱) داده‌های آثار
   ========================================================= */
/* =========================================================
   ۲) تنظیمات
   ========================================================= */
const CFG = {
  HX: 28, HZ: 14, HEIGHT: 5.5, T: 0.4,
  FRAME_W: 1.8, FRAME_H: 2.6, FRAME_Y: 2.2,
  WALK: 4.2, RUN: 7.5, RADIUS: 0.45, EYE: 1.65,
};
const IZ = 5;

/* محدوده بارگذاری تصاویر (بارگذاری تنبل برای موبایل) */
const LOAD_DIST    = isTouch ? 20 : 26;
const UNLOAD_DIST  = LOAD_DIST + 8;
const MAX_TEX      = isTouch ? 640 : 1024;   // حداکثر ضلع بافت
const MAX_CONCURRENT = isTouch ? 3 : 6;

/* =========================================================
   ۳) صحنه، دوربین، رندرر
   ========================================================= */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101018);

const camera = new THREE.PerspectiveCamera(
  isTouch ? 78 : 72, innerWidth / innerHeight, 0.1, 400
);

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.25 : 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

/* =========================================================
   ۴) نورپردازی
   ========================================================= */
scene.add(new THREE.AmbientLight(0xffffff, 1.0));
scene.add(new THREE.HemisphereLight(0xffffff, 0x30303d, 1.3));
const dir = new THREE.DirectionalLight(0xffffff, 0.5);
dir.position.set(0, 20, 0);
scene.add(dir);
for (const x of [-15, 15]) {
  const pl = new THREE.PointLight(0xffeedd, 30, 34, 1.5);
  pl.position.set(x, CFG.HEIGHT - 0.7, 0);
  scene.add(pl);
}

/* =========================================================
   ۵) کف و سقف
   ========================================================= */
function floorTexture() {
  const s = 512, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = '#33333d'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1, 1);
  }
  g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 4; g.strokeRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(28, 14); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(CFG.HX * 2, CFG.HZ * 2),
  new THREE.MeshLambertMaterial({ map: floorTexture() })
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

const ceil = new THREE.Mesh(
  new THREE.PlaneGeometry(CFG.HX * 2, CFG.HZ * 2),
  new THREE.MeshLambertMaterial({ color: 0x1a1a22 })
);
ceil.rotation.x = Math.PI / 2; ceil.position.y = CFG.HEIGHT;
scene.add(ceil);

const stripMat = new THREE.MeshBasicMaterial({ color: 0xfff4e0 });
for (let x = -24; x <= 24; x += 8) for (const z of [-10, 0, 10]) {
  const s = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.06, 0.45), stripMat);
  s.position.set(x, CFG.HEIGHT - 0.12, z);
  scene.add(s);
}

/* =========================================================
   ۶) دیوارها و برخورد
   ========================================================= */
const colliders = [];
const wallMat = new THREE.MeshLambertMaterial({ color: 0xe9e9ee });
function addWall(cx, cz, w, d) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, CFG.HEIGHT, d), wallMat);
  m.position.set(cx, CFG.HEIGHT / 2, cz);
  scene.add(m);
  colliders.push({ x1: cx - w / 2, x2: cx + w / 2, z1: cz - d / 2, z2: cz + d / 2 });
}
const { HX, HZ, T } = CFG;
addWall(0, -HZ, HX * 2 + T, T);
addWall(0,  HZ, HX * 2 + T, T);
addWall(-HX, 0, T, HZ * 2 + T);
addWall( HX, 0, T, HZ * 2 + T);
for (const z of [-IZ, IZ]) {
  addWall(-12, z, 20, T);
  addWall( 12, z, 20, T);
}

/* =========================================================
   ۷) سطوح قاب‌گذاری
   ========================================================= */
const SURFACES = [];
SURFACES.push({ type: 'z', from: -26, to: 26, at: -HZ + T / 2 + 0.02, normal:  1 });
SURFACES.push({ type: 'z', from: -26, to: 26, at:  HZ - T / 2 - 0.02, normal: -1 });
SURFACES.push({ type: 'x', from: -11, to: 11, at: -HX + T / 2 + 0.02, normal:  1 });
SURFACES.push({ type: 'x', from: -11, to: 11, at:  HX - T / 2 - 0.02, normal: -1 });
for (const z of [-IZ, IZ]) for (const [a, b] of [[-22, -2], [2, 22]]) {
  SURFACES.push({ type: 'z', from: a, to: b, at: z - T / 2 - 0.02, normal: -1 });
  SURFACES.push({ type: 'z', from: a, to: b, at: z + T / 2 + 0.02, normal:  1 });
}

/* =========================================================
   ۸) سیستم رای
   ========================================================= */
const BROWSER_ID_KEY = 'gallery_browser_id_v1';
function getBrowserId() {
  try {
    let id = localStorage.getItem(BROWSER_ID_KEY);
    if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return id;
    id = crypto.randomUUID();
    localStorage.setItem(BROWSER_ID_KEY, id);
    return id;
  } catch {
    return null;
  }
}

const browserId = getBrowserId();
const votes = Object.create(null);
const myVotes = new Set();
const heartMeshes = {};
let votesReady = false;

async function loadServerVotes() {
  if (!VOTE_API_URL || !browserId) return;
  const base = VOTE_API_URL.replace(/\/$/, '');
  try {
    const [resultsResponse, mineResponse] = await Promise.all([
      fetch(base + '/api/results'),
      fetch(base + '/api/my-votes?browserId=' + encodeURIComponent(browserId))
    ]);
    if (!resultsResponse.ok || !mineResponse.ok) throw new Error('vote_api_unavailable');
    const results = await resultsResponse.json();
    const mine = await mineResponse.json();
    for (const key of Object.keys(votes)) delete votes[key];
    Object.assign(votes, results.votes || {});
    myVotes.clear();
    for (const id of mine.workIds || []) myVotes.add(Number(id));
    votesReady = true;
    for (const [id, heart] of Object.entries(heartMeshes)) {
      heart.material.map = myVotes.has(Number(id)) ? HEART_FILLED : HEART_EMPTY;
      heart.material.needsUpdate = true;
    }
    updateHud();
  } catch (error) {
    console.warn('Voting service is not available.');
  }
}

async function voteFor(workId) {
  if (!VOTE_API_URL || !browserId || !votesReady) return 'unavailable';
  if (myVotes.has(workId)) return 'duplicate';

  try {
    const response = await fetch(VOTE_API_URL.replace(/\/$/, '') + '/api/vote', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workId, browserId })
    });
    if (!response.ok) throw new Error('vote_request_failed');
    const data = await response.json();
    if (!data.ok) throw new Error('vote_rejected');

    votes[workId] = Number(data.votes || 0);
    if (data.accepted) {
      myVotes.add(workId);
      const h = heartMeshes[workId];
      if (h) { h.material.map = HEART_FILLED; h.material.needsUpdate = true; }
      if (navigator.vibrate) { try { navigator.vibrate(28); } catch {} }
      return 'accepted';
    }

    myVotes.add(workId);
    const h = heartMeshes[workId];
    if (h) { h.material.map = HEART_FILLED; h.material.needsUpdate = true; }
    return 'duplicate';
  } catch (error) {
    return 'unavailable';
  }
}

/* =========================================================
   ۹) بافت قلب رای
   ========================================================= */
function makeHeartTexture(filled) {
  const s = 128, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.clearRect(0, 0, s, s);
  g.font = `bold ${s * 0.85}px system-ui, "Segoe UI Symbol", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (filled) {
    g.fillStyle = '#ff4060';
    g.fillText('♥', s / 2, s / 2);
  } else {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.arc(s / 2, s / 2, s * 0.42, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 7;
    g.strokeText('♥', s / 2, s / 2);
    g.fillStyle = 'rgba(255,255,255,0.15)';
    g.fillText('♥', s / 2, s / 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const HEART_EMPTY = makeHeartTexture(false);
const HEART_FILLED = makeHeartTexture(true);

/* =========================================================
   ۹.۵) بافت کپشن (نام فایل بدون پسوند)
   ========================================================= */
function makeLabelTexture(text) {
  const W = 384, H = 64, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  g.fillStyle = 'rgba(12, 12, 18, 0.85)';
  const r = 14;
  g.beginPath();
  g.moveTo(r, 0);
  g.lineTo(W - r, 0); g.quadraticCurveTo(W, 0, W, r);
  g.lineTo(W, H - r); g.quadraticCurveTo(W, H, W - r, H);
  g.lineTo(r, H);     g.quadraticCurveTo(0, H, 0, H - r);
  g.lineTo(0, r);     g.quadraticCurveTo(0, 0, r, 0);
  g.closePath();
  g.fill();

  g.fillStyle = '#f0f0f8';
  g.font = 'bold 30px system-ui, Tahoma, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = 'ltr';
  g.fillText(text, W / 2, H / 2 + 1);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

/* =========================================================
   ۱۰) بافت جایگزین (سبک، برای موبایل)
   ========================================================= */
function makePlaceholder(work) {
  const W = 128, H = 180, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const hue = (work.id * 37) % 360;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, `hsl(${hue}, 30%, 93%)`);
  bg.addColorStop(1, `hsl(${(hue + 50) % 360}, 35%, 74%)`);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = `hsla(${(hue + 180) % 360}, 40%, 35%, 0.22)`;
  g.beginPath();
  g.moveTo(W * 0.50, H * 0.16); g.lineTo(W * 0.74, H * 0.32);
  g.lineTo(W * 0.63, H * 0.86); g.lineTo(W * 0.37, H * 0.86);
  g.lineTo(W * 0.26, H * 0.32); g.closePath(); g.fill();
  g.fillStyle = 'rgba(20,20,30,0.55)';
  g.font = 'bold 34px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(work.id), W / 2, H * 0.5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}

/* =========================================================
   ۱۱) ساخت قاب + قلب رای + کپشن
   ========================================================= */
const frameMat = new THREE.MeshLambertMaterial({ color: 0x14141a });
const hoverables = [];
const artItems = [];            // برای بارگذاری تنبل

function createArtwork(work, surf, t) {
  let x, z, rotY;
  if (surf.type === 'z') { x = t; z = surf.at; rotY = surf.normal > 0 ? 0 : Math.PI; }
  else { x = surf.at; z = t; rotY = surf.normal > 0 ? Math.PI / 2 : -Math.PI / 2; }

  const g = new THREE.Group();
  g.position.set(x, CFG.FRAME_Y, z);
  g.rotation.y = rotY;

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(CFG.FRAME_W + 0.24, CFG.FRAME_H + 0.24, 0.08),
    frameMat
  );
  frame.position.z = 0.04;
  g.add(frame);

  const placeholder = makePlaceholder(work);
  const mat = new THREE.MeshLambertMaterial({ map: placeholder });
  const art = new THREE.Mesh(new THREE.PlaneGeometry(CFG.FRAME_W, CFG.FRAME_H), mat);
  art.position.z = 0.09;
  art.userData = { work, isHeart: false };
  g.add(art); hoverables.push(art);

  const hasVoted = myVotes.has(work.id);
  const heartMat = new THREE.MeshBasicMaterial({
    map: hasVoted ? HEART_FILLED : HEART_EMPTY,
    transparent: true, depthWrite: false,
  });
  const heart = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), heartMat);
  heart.position.set(CFG.FRAME_W / 2 + 0.45, 0, 0.12);
  heart.userData = { work, isHeart: true };
  g.add(heart); hoverables.push(heart);
  heartMeshes[work.id] = heart;

  // کپشن: نام فایل بدون پسوند
  const fileName = (work.image || '').split('/').pop().replace(/\.[^.]+$/, '').trim();
  if (fileName) {
    const labelMat = new THREE.MeshBasicMaterial({
      map: makeLabelTexture(fileName), transparent: true, depthWrite: false,
    });
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(CFG.FRAME_W * 0.85, 0.26), labelMat
    );
    label.position.set(0, -(CFG.FRAME_H / 2) - 0.28, 0.12);
    g.add(label);
  }

  artItems.push({
    group: g, mat, placeholder,
    tex: null, url: work.image, state: 'idle', work,
  });

  scene.add(g);
}

(function placeWorks() {
  const totalLen = SURFACES.reduce((a, s) => a + (s.to - s.from), 0);
  const plan = SURFACES.map((s) => {
    const exact = (WORKS.length * (s.to - s.from)) / totalLen;
    return { s, n: Math.floor(exact), frac: exact - Math.floor(exact) };
  });
  let assigned = plan.reduce((a, p) => a + p.n, 0);
  const byFrac = [...plan].sort((a, b) => b.frac - a.frac);
  let k = 0;
  while (assigned < WORKS.length) { byFrac[k % byFrac.length].n++; assigned++; k++; }
  let idx = 0;
  for (const p of plan) {
    const step = (p.s.to - p.s.from) / p.n;
    for (let i = 0; i < p.n && idx < WORKS.length; i++) {
      createArtwork(WORKS[idx], p.s, p.s.from + step * (i + 0.5));
      idx++;
    }
  }
})();

/* =========================================================
   ۱۱.۵) بارگذاری تنبل تصاویر + مدیریت خطا
   ========================================================= */
let loadingCount = 0;
const failedSet = new Set();
const noticeEl = null;
let noticeShown = false;

function refreshNotice() {
  // خطای فنی بارگذاری تصاویر به بازدیدکننده نمایش داده نمی‌شود.
  noticeShown = true;
}

function loadArtTexture(item) {
  item.state = 'loading';
  loadingCount++;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  let finished = false;
  const done = () => { if (!finished) { finished = true; loadingCount--; } };

  img.onload = () => {
    try {
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (!w || !h) throw new Error('size');

      const s = Math.min(1, MAX_TEX / Math.max(w, h));
      const cw = Math.max(1, Math.round(w * s));
      const ch = Math.max(1, Math.round(h * s));

      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      c.getContext('2d').drawImage(img, 0, 0, cw, ch);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 1;

      if (item.tex) item.tex.dispose();
      item.tex = tex;
      item.mat.map = tex;
      item.mat.needsUpdate = true;
      item.state = 'ready';
    } catch (err) {
      item.state = 'error';
      failedSet.add(item.url);
      refreshNotice();
    }
    done();
  };

  img.onerror = () => {
    item.state = 'error';
    failedSet.add(item.url);
    refreshNotice();
    done();
  };

  img.src = encodeURI(item.url);
}

let lazyAcc = 0, forceLazy = true;
function updateLazy(dt) {
  lazyAcc += dt;
  if (lazyAcc < 0.3 && !forceLazy) return;
  lazyAcc = 0; forceLazy = false;

  for (let i = 0; i < artItems.length; i++) {
    const it = artItems[i];
    if (it.state !== 'idle' || loadingCount >= MAX_CONCURRENT) continue;
    if (it.group.position.distanceTo(camera.position) < LOAD_DIST) loadArtTexture(it);
  }
  for (let i = 0; i < artItems.length; i++) {
    const it = artItems[i];
    if (it.state !== 'ready') continue;
    if (it.group.position.distanceTo(camera.position) > UNLOAD_DIST) {
      it.mat.map = it.placeholder;
      it.mat.needsUpdate = true;
      if (it.tex) { it.tex.dispose(); it.tex = null; }
      it.state = 'idle';
    }
  }
}

/* =========================================================
   ۱۲) بازیکن و کنترل
   ========================================================= */
const player = { pos: new THREE.Vector3(0, CFG.EYE, 11), yaw: 0, pitch: 0 };
const keys = Object.create(null);

let active = false;      // آیا بازدید شروع شده؟
let locked = false;      // pointer lock (فقط دسکتاپ)

const overlay   = document.getElementById('overlay');
const crosshair = document.getElementById('crosshair');
const hud       = document.getElementById('hud');
const statsEl   = document.getElementById('stats');
const toast     = document.getElementById('toast');
const joyEl     = document.getElementById('joy');
const knobEl    = document.getElementById('joyKnob');

/* ---- متن راهنما بر اساس دستگاه ---- */
if (isTouch) {
  document.getElementById('ovDesc').textContent = 'برای ورود، صفحه را لمس کنید. با جوی‌استیک راه بروید، با کشیدن انگشت بچرخید و برای رای دادن روی اثر ضربه بزنید.';
  document.getElementById('deskKeys').style.display = 'none';
  document.getElementById('touchKeys').style.display = 'flex';
  document.getElementById('ctaText').textContent = 'ورود به نمایشگاه';
} else {
  document.getElementById('ovDesc').textContent = 'برای ورود کلیک کنید. با ماوس بچرخید و با کلیدها راه بروید.';
}

function startExperience() {
  if (isTouch) {
    active = true;
    overlay.classList.add('hidden');
    crosshair.style.display = 'block';
    statsEl.style.display = 'block';
    joyEl.style.display = 'block';
    forceLazy = true;
  } else {
    renderer.domElement.requestPointerLock();
  }
}
overlay.addEventListener('click', startExperience);

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === renderer.domElement;
  active = locked;
  overlay.classList.toggle('hidden', locked);
  crosshair.style.display = locked ? 'block' : 'none';
  statsEl.style.display = locked ? 'block' : 'none';
  if (!locked) { for (const k in keys) keys[k] = false; hud.classList.remove('show'); }
});

document.addEventListener('mousemove', (e) => {
  if (!locked) return;
  player.yaw   -= e.movementX * 0.0022;
  player.pitch -= e.movementY * 0.0022;
  const lim = Math.PI / 2 - 0.05;
  player.pitch = Math.max(-lim, Math.min(lim, player.pitch));
});

let currentHover = null;

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove('show'), 1400);
}

function updateHud() {
  if (!currentHover) { hud.classList.remove('show'); return; }
  const w = currentHover;
  const count = votes[w.id] || 0;
  const voted = myVotes.has(w.id);
  const hint = voted
    ? '✓ رای شما برای این اثر ثبت شده'
    : (isTouch ? 'برای رای دادن روی اثر ضربه بزنید' : 'کلید E یا کلیک برای رای دادن');
  const title = w.title || ('اثر ' + w.id);
  hud.innerHTML =
    `<b>${title}</b>` +
    `<div class="vote-row">${count} رای &nbsp;·&nbsp; <small>${hint}</small></div>`;
  hud.classList.add('show');
}

async function handleVote() {
  if (!currentHover || !active) return;
  const w = currentHover;
  if (!votesReady) { showToast('سامانه رای‌گیری هنوز آماده نیست'); return; }
  const result = await voteFor(w.id);
  if (result === 'accepted') showToast('✓ رای ثبت شد');
  else if (result === 'duplicate') showToast('قبلاً رای داده‌اید');
  else showToast('ارتباط با سامانه رای‌گیری برقرار نشد');
  updateHud();
}

/* ---- کیبورد ---- */
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyE') handleVote();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

/* ---- کلیک دسکتاپ ---- */
if (!isTouch) {
  document.addEventListener('click', () => { if (locked) handleVote(); });
}

/* =========================================================
   ۱۲.۵) کنترل لمسی: جوی‌استیک + چرخش + ضربه برای رای
   ========================================================= */
const joyVec = { x: 0, y: 0 };
let joyId = null;

function setKnob(dx, dy) {
  knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
}
function updateJoy(e) {
  const r = joyEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const max = r.width / 2 - 12;
  const len = Math.hypot(dx, dy);
  if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
  joyVec.x = dx / max;
  joyVec.y = dy / max;
  setKnob(dx, dy);
}
joyEl.addEventListener('pointerdown', (e) => {
  e.preventDefault(); e.stopPropagation();
  joyId = e.pointerId;
  try { joyEl.setPointerCapture(e.pointerId); } catch {}
  updateJoy(e);
});
joyEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyId) return;
  e.preventDefault();
  updateJoy(e);
});
function endJoy(e) {
  if (e.pointerId !== joyId) return;
  joyId = null;
  joyVec.x = 0; joyVec.y = 0;
  setKnob(0, 0);
}
joyEl.addEventListener('pointerup', endJoy);
joyEl.addEventListener('pointercancel', endJoy);

/* ---- چرخش با کشیدن انگشت روی صحنه ---- */
const canvasEl = renderer.domElement;
let lookId = null;
let lookLastX = 0, lookLastY = 0;
let lookStartX = 0, lookStartY = 0, lookStartT = 0, lookMove = 0;
let lookDX = 0, lookDY = 0;

canvasEl.addEventListener('pointerdown', (e) => {
  if (!isTouch || !active) return;
  if (lookId !== null) return;
  lookId = e.pointerId;
  lookLastX = lookStartX = e.clientX;
  lookLastY = lookStartY = e.clientY;
  lookStartT = performance.now();
  lookMove = 0;
  try { canvasEl.setPointerCapture(e.pointerId); } catch {}
});

canvasEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== lookId) return;
  const dx = e.clientX - lookLastX;
  const dy = e.clientY - lookLastY;
  lookLastX = e.clientX; lookLastY = e.clientY;
  lookDX += dx; lookDY += dy;
  lookMove += Math.abs(dx) + Math.abs(dy);
});

function endLook(e) {
  if (e.pointerId !== lookId) return;
  lookId = null;
  const dur = performance.now() - lookStartT;
  if (lookMove < 14 && dur < 400) {
    const nx = (e.clientX / innerWidth) * 2 - 1;
    const ny = -(e.clientY / innerHeight) * 2 + 1;
    tapVote(nx, ny);
  }
}
canvasEl.addEventListener('pointerup', endLook);
canvasEl.addEventListener('pointercancel', (e) => { if (e.pointerId === lookId) lookId = null; });

const tapRay = new THREE.Raycaster();
async function tapVote(nx, ny) {
  tapRay.far = 14;
  tapRay.setFromCamera({ x: nx, y: ny }, camera);
  const hit = tapRay.intersectObjects(hoverables, false)[0];
  if (!hit) return;
  const w = hit.object.userData.work;
  currentHover = w;
  if (!votesReady) { showToast('سامانه رای‌گیری هنوز آماده نیست'); return; }
  const result = await voteFor(w.id);
  if (result === 'accepted') showToast('✓ رای ثبت شد');
  else if (result === 'duplicate') showToast('قبلاً رای داده‌اید');
  else showToast('ارتباط با سامانه رای‌گیری برقرار نشد');
  updateHud();
}

/* =========================================================
   ۱۳) حرکت و برخورد
   ========================================================= */
function blocked(x, z) {
  const R = CFG.RADIUS;
  for (const c of colliders) {
    if (x > c.x1 - R && x < c.x2 + R && z > c.z1 - R && z < c.z2 + R) return true;
  }
  return false;
}
function tryMove(dx, dz) {
  const nx = player.pos.x + dx;
  if (!blocked(nx, player.pos.z)) player.pos.x = nx;
  const nz = player.pos.z + dz;
  if (!blocked(player.pos.x, nz)) player.pos.z = nz;
}

/* =========================================================
   ۱۴) حلقه رندر
   ========================================================= */
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
raycaster.far = 7;
const CENTER = new THREE.Vector2(0, 0);
let fpsFrames = 0, fpsAcc = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (active) {
    /* ---------- ورودی چرخش (لمسی) ---------- */
    if (lookDX !== 0 || lookDY !== 0) {
      const s = 0.0032;
      player.yaw   -= lookDX * s;
      player.pitch -= lookDY * s;
      const lim = Math.PI / 2 - 0.05;
      player.pitch = Math.max(-lim, Math.min(lim, player.pitch));
      lookDX = 0; lookDY = 0;
    }

    /* ---------- ورودی حرکت ---------- */
    let inF = 0, inS = 0;
    if (keys['KeyW'] || keys['ArrowUp'])    inF += 1;
    if (keys['KeyS'] || keys['ArrowDown'])  inF -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) inS += 1;
    if (keys['KeyA'] || keys['ArrowLeft'])  inS -= 1;
    if (isTouch) { inF += -joyVec.y; inS += joyVec.x; }

    let mag = Math.hypot(inS, inF);
    if (mag > 1) { inS /= mag; inF /= mag; mag = 1; }

    if (mag > 0.01) {
      const speed = (keys['ShiftLeft'] || keys['ShiftRight']) ? CFG.RUN : CFG.WALK;
      const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
      const rx =  Math.cos(player.yaw), rz = -Math.sin(player.yaw);
      const mx = fx * inF + rx * inS;
      const mz = fz * inF + rz * inS;
      tryMove(mx * speed * dt, mz * speed * dt);
    }

    /* ---------- تشخیص اثر زیر نشانگر ---------- */
    raycaster.setFromCamera(CENTER, camera);
    const hit = raycaster.intersectObjects(hoverables, false)[0];
    const newHover = hit ? hit.object.userData.work : null;
    if (newHover !== currentHover) { currentHover = newHover; updateHud(); }
  }

  camera.position.copy(player.pos);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');

  updateLazy(dt);

  renderer.render(scene, camera);

  fpsFrames++; fpsAcc += dt;
  if (fpsAcc >= 0.5) {
    statsEl.textContent = Math.round(fpsFrames / fpsAcc) + ' FPS';
    fpsFrames = 0; fpsAcc = 0;
    if (!noticeShown && failedSet.size > 0) refreshNotice();
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.25 : 1.5));
});

/* شروع بارگذاری تصاویر نزدیک */
forceLazy = true;
loadServerVotes();
animate();
