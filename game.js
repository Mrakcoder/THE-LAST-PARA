import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { buildTown } from './environment.js';
import { createRig } from './animation.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const $ = id => document.getElementById(id);
const setText = (id, v) => { const e = $(id); if (e && e.textContent !== String(v)) e.textContent = v; };

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.fog = new THREE.FogExp2(0x0b1220, 0.0115);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 300);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
scene.add(new THREE.HemisphereLight(0x3a547a, 0x16120c, 0.45));
const sun = new THREE.DirectionalLight(0x9ab6e8, 0.55);
sun.castShadow = true;
scene.add(sun, sun.target);
const mat = color => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), mat(0x1f1c18));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const town = buildTown(scene) || {};
const solids = town.solids || [], colliders = town.colliders || [];

// ---------- sound ----------
let audio = null;
// ########################################################
// ##  MUSIC 1 of 3: YOUR MUSIC FILE NAME GOES HERE
// ########################################################
const music = new Audio('Cold_Pursuit_of_Kings.mp3');
music.loop = true;
music.volume = 0.3; // 0 to 1
// ##  GUN SOUND: file name is here
const gunshot = new Audio('gunshots.mp3');
function playShot(volume) {
  const sound = gunshot.cloneNode();
  sound.volume = volume;
  sound.play().catch(() => {});
  setTimeout(() => sound.pause(), 400); // cut long clips to one short burst
}
function tone(from, to, time, volume, type = 'triangle') {
  if (!audio) return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + time);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + time);
}

// ---------- weapons and targets ----------
function box(w, h, d, x, y, z, material, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const metal = new THREE.MeshStandardMaterial({ color: 0x202426, metalness: 0.7, roughness: 0.4 });
const polymer = mat(0x30332e);
function makeRifle() {
  const g = new THREE.Group();
  box(0.07, 0.11, 0.38, 0, 0, -0.02, metal, g);    // receiver
  box(0.06, 0.1, 0.22, 0, -0.02, -0.3, polymer, g); // stock
  box(0.08, 0.08, 0.22, 0, 0, 0.27, polymer, g);    // handguard
  box(0.03, 0.03, 0.26, 0, 0.01, 0.5, metal, g);    // barrel
  box(0.045, 0.14, 0.06, 0, -0.11, -0.13, polymer, g); // grip
  box(0.05, 0.18, 0.09, 0, -0.13, 0.06, metal, g);  // magazine
  box(0.05, 0.05, 0.12, 0, 0.08, 0, metal, g);      // sight
  g.userData.flash = new THREE.PointLight(0xffaa33, 0, 8);
  g.userData.flash.position.z = 0.68;
  g.add(g.userData.flash);
  return g;
}
const targets = [];
for (let i = 0; i < 6; i++) {
  targets.push(box(0.7, 1.6, 0.3, (i % 3 - 1) * 5, 0.8, 12 + Math.floor(i / 3) * 8, mat(0xb5432f), scene));
}

// ---------- state ----------
const player = new THREE.Group();
scene.add(player);
const gun = makeRifle();
gun.visible = false;
scene.add(gun);
let template = null, playerRig = null, enemies = [];
let health, score, kills, headshots, ammo, reload, cooldown, hurt, state;
let yaw = 0, pitch = 0.15, velocityY = 0, aimBlend = 0, aiming = false, firing = false;
let feedTime = 0, hitTime = 0;

function feed(text) {
  setText('event-feed', text);
  if ($('event-feed')) $('event-feed').style.opacity = 1;
  feedTime = 1.4;
}

// ---------- collision ----------
function collide(p, r = 0.4) {
  for (const c of colliders) {
    const gaps = [p.x - c.min.x + r, c.max.x + r - p.x, p.z - c.min.z + r, c.max.z + r - p.z];
    const g = Math.min(...gaps);
    if (g <= 0) continue;
    const i = gaps.indexOf(g);
    if (i === 0) p.x -= g; else if (i === 1) p.x += g; else if (i === 2) p.z -= g; else p.z += g;
  }
}

// ---------- enemies ----------
const SPAWNS = [[-12, 16], [12, 16], [-20, 28], [20, 28], [0, 32], [-12, -18], [14, -18], [0, -28]];
const hidden = new THREE.MeshBasicMaterial({ visible: false });
function spawnEnemies() {
  enemies.forEach(e => scene.remove(e.root));
  enemies = SPAWNS.map(([x, z], i) => {
    const root = new THREE.Group(), visual = new THREE.Group();
    root.position.set(x, 0, z);
    collide(root.position, 0.9);
    root.add(visual);
    scene.add(root);
    const model = SkeletonUtils.clone(template);
    model.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.color.lerp(new THREE.Color(0x8c2a1c), 0.45);
    });
    visual.add(model);
    const weapon = makeRifle();
    visual.add(weapon);
    const bar = box(0.7, 0.06, 0.02, 0, 2.05, 0, new THREE.MeshBasicMaterial({ color: 0xef4444 }), root);
    const e = {
      root, visual, weapon, bar, rig: createRig(model, root), flash: weapon.userData.flash,
      health: 100, alive: true, alert: false, fall: 0, wait: 1 + Math.random(), home: root.position.clone(), dir: i % 2 ? 1 : -1
    };
    e.hits = [box(0.65, 1.4, 0.5, 0, 0.72, 0, hidden, root), box(0.36, 0.36, 0.36, 0, 1.62, 0, hidden, root)];
    e.hits.forEach((h, n) => h.userData = { enemy: e, head: n === 1 });
    return e;
  });
}

const sight = new THREE.Raycaster();
function canSee(from, to) {
  const d = to.clone().sub(from);
  sight.set(from, d.clone().normalize());
  sight.far = d.length();
  return sight.intersectObjects(solids, true).length === 0;
}

// ---------- effects ----------
const effects = [];
function tracer(a, b, color) {
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color }));
  scene.add(line);
  effects.push({ line, life: 0.07 });
}

function end(result) {
  state = result;
  aiming = firing = false;
  if (document.pointerLockElement) document.exitPointerLock();
  if (result === 'victory') {
    setText('victory-score', score);
    setText('victory-headshots', headshots);
    $('victory-overlay')?.classList.add('visible');
  } else {
    setText('gameover-score', score);
    setText('gameover-remaining', enemies.filter(e => e.alive).length);
    $('gameover-overlay')?.classList.add('visible');
  }
}

function updateEnemies(dt) {
  const eye = player.position.clone().add(V(0, 1.35, 0));
  for (const e of enemies) {
    e.flash.intensity *= Math.pow(0.03, dt);
    if (!e.alive) {
      e.fall = Math.min(1, e.fall + dt * 2.8);
      e.visual.rotation.x = -e.fall * Math.PI / 2;
      e.visual.position.y = e.fall * 0.14;
      continue;
    }
    e.bar.quaternion.copy(camera.quaternion);
    if (state !== 'playing') continue;
    const to = player.position.clone().sub(e.root.position).setY(0);
    const dist = to.length();
    const seen = dist < 24 && canSee(e.root.position.clone().add(V(0, 1.45, 0)), eye);
    if (seen) e.alert = true;
    const attack = seen && dist < 16;
    let run = false;
    if (e.alert) {
      e.root.rotation.y = Math.atan2(to.x, to.z);
      if (!attack) {
        run = dist > 16;
        e.root.position.addScaledVector(to.normalize(), (run ? 3.4 : 1.6) * dt);
      } else if (dist < 6) {
        e.root.position.addScaledVector(to.normalize(), -1.1 * dt);
      }
    } else { // patrol
      e.root.position.x += e.dir * 1.3 * dt;
      e.root.rotation.y = e.dir * Math.PI / 2;
      if (Math.abs(e.root.position.x - e.home.x) > 4) e.dir = -Math.sign(e.root.position.x - e.home.x);
    }
    collide(e.root.position);
    e.rig.update(dt, { run, aim: attack });
    e.rig.placeGun(e.weapon);
    e.wait -= dt;
    if (attack && e.wait <= 0) {
      e.wait = 1 + Math.random() * 0.7;
      e.flash.intensity = 10;
      playShot(0.25);
      const hit = Math.random() < Math.max(0.45, 0.85 - dist * 0.018);
      const aimAt = eye.clone();
      if (!hit) aimAt.add(V(Math.random() * 2 - 1, 0.5, Math.random() * 2 - 1));
      tracer(e.weapon.localToWorld(V(0, 0, 0.65)), aimAt, 0xff6b57);
      if (hit) {
        health = Math.max(0, health - 8 - Math.floor(Math.random() * 5));
        hurt = 0.65;
        if (health === 0) end('gameover');
      }
    }
  }
}

// ---------- shooting ----------
const ray = new THREE.Raycaster();
function shoot() {
  ammo--;
  cooldown = 0.12;
  gun.userData.flash.intensity = 12;
  playShot(0.6);
  ray.setFromCamera(new THREE.Vector2(), camera);
  const hit = ray.intersectObjects([
    ...enemies.filter(e => e.alive).flatMap(e => e.hits),
    ...targets.filter(t => t.visible), ...solids, ground
  ], true)[0];
  tracer(gun.localToWorld(V(0, 0, 0.65)), hit ? hit.point : ray.ray.at(60, V()), 0xffe28a);
  if (!hit) return;
  const { enemy, head } = hit.object.userData;
  if (!enemy && !targets.includes(hit.object)) return;
  const headshot = !!head;
  $('crosshair')?.classList.add(headshot ? 'headshot' : 'hit');
  hitTime = 0.14;
  tone(headshot ? 1200 : 420, headshot ? 1600 : 180, 0.09, 0.1, 'square');
  if (!enemy) {
    const target = hit.object;
    target.visible = false;
    setTimeout(() => target.visible = true, 4000);
    return;
  }
  enemy.alert = true;
  enemy.health -= headshot ? 100 : 35;
  enemy.bar.scale.x = Math.max(0.001, enemy.health / 100);
  if (enemy.health > 0) return;
  enemy.alive = false;
  enemy.bar.visible = false;
  kills++;
  if (headshot) headshots++;
  score += headshot ? 125 : 100;
  feed(headshot ? 'HEADSHOT! +125' : 'ENEMY ELIMINATED +100');
  if (enemies.every(e => !e.alive)) end('victory');
}

function startReload() {
  if (reload > 0 || ammo === 30 || state !== 'playing') return;
  reload = 1.5;
  tone(360, 520, 0.18, 0.08);
}

function restart() {
  health = 100; score = kills = headshots = 0; ammo = 30;
  reload = cooldown = hurt = velocityY = yaw = 0; pitch = 0.15;
  aiming = firing = false;
  state = 'playing';
  player.position.set(0, 0, 0);
  player.rotation.set(0, 0, 0);
  targets.forEach(t => t.visible = true);
  $('victory-overlay')?.classList.remove('visible');
  $('gameover-overlay')?.classList.remove('visible');
  if (template) spawnEnemies();
}
restart();
for (const id of ['victory-restart', 'gameover-restart']) {
  $(id)?.addEventListener('click', () => { restart(); renderer.domElement.requestPointerLock(); });
}

// ---------- character ----------
new GLTFLoader().load('model.glb', gltf => {
  const model = gltf.scene, bones = {};
  model.traverse(o => {
    if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
    if (o.isBone) bones[o.name.replace(/_\d+$/, '')] = o;
  });
  const pos = name => bones[name].getWorldPosition(V());
  model.updateMatrixWorld(true);
  const ys = Object.keys(bones).map(n => pos(n).y);
  model.scale.setScalar(1.75 / (Math.max(...ys) - Math.min(...ys)));
  model.updateMatrixWorld(true);
  const facing = pos('LeftToe').sub(pos('LeftFoot'));
  model.rotation.y = -Math.atan2(facing.x, facing.z);
  model.updateMatrixWorld(true);
  const hips = pos('Hips');
  model.position.set(-hips.x, 0.04 - pos('LeftToe').y, -hips.z);
  template = SkeletonUtils.clone(model); // untouched copy for enemies
  player.add(model);
  playerRig = createRig(model, player);
  gun.visible = true;
  spawnEnemies();
  setText('status', 'Commando ready');
}, e => {
  if (e.total) setText('status', `Loading ${Math.round(e.loaded / e.total * 100)}%`);
}, error => {
  console.error(error);
  setText('status', 'Could not load model.glb');
});

// ---------- input ----------
const keys = new Set();
addEventListener('keydown', e => {
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  if (e.code === 'KeyR') startReload();
  // ########################################################
  // ##  MUSIC 2 of 3: M KEY MUTES AND UNMUTES
  // ########################################################
  if (e.code === 'KeyM') music.muted = !music.muted;
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); aiming = firing = false; });
renderer.domElement.addEventListener('click', () => {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  // ########################################################
  // ##  MUSIC 3 of 3: MUSIC STARTS ON FIRST CLICK
  // ########################################################
  if (music.paused) music.play().catch(() => {});
  if (state === 'playing' && !document.pointerLockElement) renderer.domElement.requestPointerLock();
});
addEventListener('mousemove', e => {
  if (!document.pointerLockElement || state !== 'playing') return;
  yaw -= e.movementX * 0.0025;
  pitch = THREE.MathUtils.clamp(pitch + e.movementY * 0.002, -0.3, 0.8);
});
addEventListener('mousedown', e => {
  if (!document.pointerLockElement || state !== 'playing') return;
  if (e.button === 2) aiming = true;
  if (e.button === 0) firing = true;
});
addEventListener('mouseup', e => {
  if (e.button === 2) aiming = false;
  if (e.button === 0) firing = false;
});
addEventListener('contextmenu', e => e.preventDefault());

// ---------- loop ----------
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const playing = state === 'playing';
  const f = playing ? keys.has('KeyW') - keys.has('KeyS') : 0;
  const s = playing ? keys.has('KeyD') - keys.has('KeyA') : 0;
  const aim = aiming || firing;
  const run = !aim && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
  const move = V(Math.sin(yaw) * f - Math.cos(yaw) * s, 0, Math.cos(yaw) * f + Math.sin(yaw) * s);
  const moving = move.lengthSq() > 0;
  if (moving) player.position.addScaledVector(move.normalize(), (run ? 5 : aim ? 1.3 : 2.3) * dt);
  collide(player.position);
  if (moving || aim) {
    let d = (aim ? yaw : Math.atan2(move.x, move.z)) - player.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    player.rotation.y += d * Math.min(1, dt * 12);
  }
  if (playing && keys.has('Space') && player.position.y === 0) velocityY = 6.5;
  velocityY -= 12 * dt;
  player.position.y = Math.max(0, player.position.y + velocityY * dt);
  if (player.position.y === 0) velocityY = 0;
  aimBlend += ((aim ? 1 : 0) - aimBlend) * Math.min(1, dt * 10);

  if (playerRig) {
    player.updateMatrixWorld(true);
    playerRig.update(dt, { run, aim, pitch, recoil: firing ? cooldown / 0.12 : 0, air: player.position.y > 0.08 });
    playerRig.placeGun(gun);
  }

  // camera before shooting, so bullets follow the crosshair
  const back = THREE.MathUtils.lerp(4.5, 2.5, aimBlend);
  const look = player.position.clone().add(V(0, 1.45, 0))
    .addScaledVector(V(-Math.cos(yaw), 0, Math.sin(yaw)), 0.65 * aimBlend);
  camera.position.set(
    look.x - Math.sin(yaw) * Math.cos(pitch) * back,
    Math.max(0.2, look.y + Math.sin(pitch) * back),
    look.z - Math.cos(yaw) * Math.cos(pitch) * back);
  camera.lookAt(look);
  camera.updateMatrixWorld();

  cooldown = Math.max(0, cooldown - dt);
  gun.userData.flash.intensity *= Math.pow(0.05, dt);
  if (reload > 0 && playing) {
    reload -= dt;
    if (reload <= 0) { reload = 0; ammo = 30; }
  }
  if (playing && firing && cooldown === 0 && reload === 0 && playerRig) {
    if (ammo > 0) shoot(); else startReload();
  }
  updateEnemies(dt);
  for (let i = effects.length - 1; i >= 0; i--) {
    const fx = effects[i];
    if ((fx.life -= dt) > 0) continue;
    scene.remove(fx.line);
    fx.line.geometry.dispose();
    fx.line.material.dispose();
    effects.splice(i, 1);
  }

  hurt = Math.max(0, hurt - dt * 2.2);
  if ($('damage-overlay')) $('damage-overlay').style.opacity = hurt;
  if ((feedTime -= dt) <= 0 && $('event-feed')) $('event-feed').style.opacity = 0;
  if ((hitTime -= dt) <= 0) $('crosshair')?.classList.remove('hit', 'headshot');

  const left = enemies.filter(e => e.alive).length;
  setText('score', score);
  setText('kills', kills);
  setText('remaining', left);
  setText('health-text', health);
  if ($('health-fill')) $('health-fill').style.width = health + '%';
  setText('ammo', reload > 0 ? 'RELOADING...' : `${ammo} / 30`);
  setText('objective', left ? `Eliminate hostiles (${left} remaining)` : 'All hostiles eliminated!');

  sun.position.copy(player.position).add(V(8, 15, 6));
  sun.target.position.copy(player.position);
  renderer.render(scene, camera);
});

// ########################################################
// ##  START MENU AND PAUSE MENU
// ########################################################
const menu = document.createElement('div');
menu.style.cssText = 'position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#070b14d9;color:#fbeccb;font-family:system-ui,sans-serif;text-align:center';
menu.innerHTML = '<h1 style="margin:0 0 16px;font-size:clamp(32px,7vw,64px);letter-spacing:4px">THE LAST PARA</h1>';
const note = document.createElement('p');
note.textContent = 'Game dev in progress'; // change the text here
note.textContent = 'A game by Aakash Kumar';
note.style.cssText = 'margin:-10px 0 14px;font-size:18px;color:#d4a62f;letter-spacing:2px';
menu.appendChild(note);
function menuButton(label, action) {
  const b = document.createElement('button');
  b.textContent = label;
  b.style.cssText = 'width:240px;padding:12px;font-size:18px;font-weight:700;cursor:pointer;border:1px solid #d4a62f;background:#4a2a14;color:#fbeccb';
  b.addEventListener('click', () => action(b));
  menu.appendChild(b);
  return b;
}
const startButton = menuButton('START MISSION', () => {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  music.play().catch(error => console.warn('Music could not play:', error.message));
  menu.style.display = 'none';
  state = 'playing';
  renderer.domElement.requestPointerLock();
});
menuButton('CONTROLS', () => help.hidden = !help.hidden);
menuButton('MUSIC: ON / OFF', () => music.muted = !music.muted);
menuButton('EXIT GAME', () => {
  music.pause();
  music.currentTime = 0;
  window.close(); // only works if a script opened the tab
  // otherwise show a goodbye screen
  renderer.setAnimationLoop(null);
  menu.innerHTML = '<h1>MISSION CLOSED</h1><p>Thanks for playing. You can close this tab.</p>';
  menuButton('BACK TO GAME', () => location.reload());
});
const help = document.createElement('p');
help.hidden = true;
help.innerHTML = 'WASD move · Shift run · Space jump<br>Right mouse aim · Left mouse fire<br>R reload · M music · Esc pause';
menu.appendChild(help);
document.body.appendChild(menu);
state = 'menu';

// Esc releases the mouse: show the menu again as a pause screen
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement || state !== 'playing') return;
  state = 'menu';
  aiming = firing = false;
  keys.clear();
  startButton.textContent = 'RESUME';
  menu.style.display = 'flex';
});
