'use strict';
const $ = (id) => document.getElementById(id);
const canvas = $('view');
const ctx = canvas.getContext('2d');
const minimap = $('minimap');
const minimapCtx = minimap.getContext('2d');
const bigmap = $('bigmap');
const bigmapCtx = bigmap.getContext('2d');
let W = canvas.width;
let H = canvas.height;
const TAU = Math.PI * 2;
const CATEGORIES = {
  'Hotel':['#c9a45c','#8f713b','#3a2d1b'],
  'Escuela':['#b7b096','#77705d','#26231d'],
  'Apartamentos':['#c2a06d','#876f4b','#2f261c'],
  'Casas':['#bf9a68','#80684a','#2b2118'],
  'Centro comercial':['#cbb27a','#8b7a58','#2d271e'],
  'Hospital':['#b9bfae','#77806f','#232820'],
  'Oficinas':['#b6a58d','#776c5b','#25211c'],
  'Recreo':['#c7ad72','#8a7350','#2c2318'],
  'Transporte':['#b09b78','#77664d','#272018'],
  'Otros lugares':['#c0a173','#827052','#292117']
};
const state = {
  levels: [],
  levelIndex: 0,
  selectedIndex: 0,
  level: null,
  adjacency: new Map(),
  solution: [],
  mode: 'home',
  px: 0.5,
  py: 0.5,
  angle: 0,
  moveAnim: null,
  angleAnim: null,
  monsterCell: null,
  monsterPos: {x:0.5,y:0.5},
  monsterAnim: null,
  monsterHp: 3,
  monsterActive: true,
  monsterStunUntil: 0,
  monsterNextAt: 0,
  monsterRespawnAt: 0,
  visited: new Set(),
  props: [],
  running: false,
  flashlight: false,
  soundOn: true,
  startedAt: 0,
  attempts: 0,
  completed: false,
  lastFrame: 0,
  homeAngle: 0,
  audio: null,
  ambientNodes: null
};
const held = { forward:false, back:false, left:false, right:false };
function resizeCanvas(){
  const stage = $('stage');
  const cw = stage ? stage.clientWidth : 0;
  const ch = stage ? stage.clientHeight : 0;
  if(!cw || !ch) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.min(dpr, 1280 / cw, 1600 / ch);
  const w = Math.max(320, Math.round(cw * scale));
  const h = Math.max(240, Math.round(w * ch / cw));
  canvas.width = w; canvas.height = h; W = w; H = h;
}
let toastTimer = 0;

function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function key(x,y){ return x + ',' + y; }
function cellKey(cell){ return key(cell[0], cell[1]); }
function sameCell(a,b){ return a && b && a[0]===b[0] && a[1]===b[1]; }
function playerCell(){ return [Math.floor(state.px), Math.floor(state.py)]; }
function normalizeAngle(a){
  while(a > Math.PI) a -= TAU;
  while(a <= -Math.PI) a += TAU;
  return a;
}
function angleTo(from,to){
  return Math.atan2(to[1]-from[1], to[0]-from[0]);
}
function hashString(s){
  let h = 2166136261;
  for(let i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}
function showToast(text, ms){
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove('show'), ms || 1800);
}
function storageGet(k, fallback){
  try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); }
  catch(e){ return fallback; }
}
function storageSet(k,v){
  try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){}
}
function buildAdjacency(level){
  const adj = new Map();
  for(let y=0;y<level.height;y++){
    for(let x=0;x<level.width;x++) adj.set(key(x,y), []);
  }
  for(const pair of level.passages){
    const a = pair[0], b = pair[1];
    const ka = key(a[0],a[1]), kb = key(b[0],b[1]);
    if(adj.has(ka) && adj.has(kb)){
      adj.get(ka).push(b);
      adj.get(kb).push(a);
    }
  }
  return adj;
}
function bfsPath(level, adj, from, to){
  if(!level || !sameCell(from,from)) return [];
  const startK = cellKey(from), goalK = cellKey(to);
  if(!adj.has(startK) || !adj.has(goalK)) return [];
  const prev = new Map([[startK, null]]);
  const queue = [from];
  for(let head=0; head<queue.length; head++){
    const cur = queue[head];
    if(cellKey(cur) === goalK) break;
    for(const nb of (adj.get(cellKey(cur)) || [])){
      const nk = cellKey(nb);
      if(!prev.has(nk)){
        prev.set(nk, cur);
        queue.push(nb);
      }
    }
  }
  if(!prev.has(goalK)) return [];
  const path = [];
  let cur = to;
  while(cur){
    path.push(cur);
    cur = prev.get(cellKey(cur));
  }
  path.reverse();
  return path;
}
function bfsDistances(level, adj, from){
  const dist = new Map([[cellKey(from), 0]]);
  const queue = [from];
  for(let head=0; head<queue.length; head++){
    const cur = queue[head];
    const d = dist.get(cellKey(cur));
    for(const nb of (adj.get(cellKey(cur)) || [])){
      const nk = cellKey(nb);
      if(!dist.has(nk)){
        dist.set(nk, d+1);
        queue.push(nb);
      }
    }
  }
  return dist;
}
function farthestCell(level, adj, from, avoid){
  const dist = bfsDistances(level, adj, from);
  let best = from, bestD = -1;
  for(let y=0;y<level.height;y++){
    for(let x=0;x<level.width;x++){
      const c=[x,y];
      if(avoid && sameCell(c,avoid)) continue;
      const d = dist.get(key(x,y));
      if(typeof d === 'number' && d > bestD){ bestD=d; best=c; }
    }
  }
  return best;
}
function buildProps(level){
  const props = [];
  const names = level.props || [];
  for(let y=0;y<level.height;y++){
    for(let x=0;x<level.width;x++){
      const c=[x,y];
      if(sameCell(c,level.start) || sameCell(c,level.exit)) continue;
      const h = hashString(level.slug + ':' + x + ':' + y + ':' + level.seed);
      if(h < 0.34){
        const prop = names[Math.floor(hashString(level.slug+':prop:'+x+':'+y)*names.length)] || 'mueble';
        props.push({ cell:c, x:x+0.24+h*0.45, y:y+0.24+((h*7)%1)*0.45, prop, kind:Math.floor(h*100)%3 });
      }
    }
  }
  return props;
}

function ensureAudio(){
  if(state.audio || !state.soundOn) return;
  try{
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return;
    state.audio = new AC();
  }catch(e){ state.audio = null; }
}
function tone(freq, dur, type, gain, slideTo){
  if(!state.soundOn) return;
  ensureAudio();
  if(!state.audio) return;
  const ac = state.audio;
  if(ac.state === 'suspended') ac.resume();
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if(slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20,slideTo), t+dur);
  g.gain.setValueAtTime(gain || 0.08, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t); osc.stop(t+dur+0.02);
}
function noiseBurst(dur, gain, freq){
  if(!state.soundOn) return;
  ensureAudio();
  if(!state.audio) return;
  const ac = state.audio;
  if(ac.state === 'suspended') ac.resume();
  const t = ac.currentTime;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for(let i=0;i<len;i++) data[i] = (Math.random()*2-1) * (1-i/len);
  const src = ac.createBufferSource(); src.buffer = buffer;
  const filter = ac.createBiquadFilter(); filter.type='bandpass'; filter.frequency.value=freq||900; filter.Q.value=0.8;
  const g = ac.createGain(); g.gain.setValueAtTime(gain||0.16,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t);
}
function startAmbient(){
  if(!state.soundOn || state.ambientNodes || !state.audio) return;
  try{
    const ac = state.audio;
    if(ac.state === 'suspended') ac.resume();
    const g = ac.createGain(); g.gain.value = 0.018; g.connect(ac.destination);
    const o1 = ac.createOscillator(); o1.type='sine'; o1.frequency.value=54;
    const o2 = ac.createOscillator(); o2.type='sine'; o2.frequency.value=54.7;
    o1.connect(g); o2.connect(g); o1.start(); o2.start();
    state.ambientNodes = {gain:g, osc:[o1,o2]};
  }catch(e){}
}
function stopAmbient(){
  if(!state.ambientNodes) return;
  try{
    const n = state.ambientNodes;
    n.gain.gain.setTargetAtTime(0.0001, state.audio.currentTime, 0.08);
    setTimeout(()=>{ n.osc.forEach(o=>{try{o.stop()}catch(e){}}); }, 250);
  }catch(e){}
  state.ambientNodes = null;
}
function updateLevelLabels(){
  const lvl = state.levels[state.selectedIndex];
  if(!lvl) return;
  $('levelNumber').value = lvl.id;
  $('levelRange').value = lvl.id;
  $('selectedLevel').textContent = 'Nivel ' + lvl.id + ' · ' + lvl.name + ' (' + lvl.category + ')';
  const cat = $('categorySelect');
  if(cat){
    for(const opt of cat.options){
      if(opt.value === lvl.category){ cat.value = lvl.category; break; }
    }
  }
}
function setSelectedLevel(id, loadBackground){
  if(!state.levels.length) return;
  const idx = clamp(Math.round(id)-1, 0, state.levels.length-1);
  state.selectedIndex = idx;
  state.levelIndex = idx;
  updateLevelLabels();
  if(loadBackground) loadLevel(idx, true);
}
function resetMonster(now){
  const level = state.level;
  if(!level) return;
  const far = farthestCell(level, state.adjacency, level.start, level.exit);
  state.monsterCell = far.slice();
  state.monsterPos = {x:far[0]+0.5, y:far[1]+0.5};
  state.monsterAnim = null;
  state.monsterHp = 3;
  state.monsterActive = true;
  state.monsterStunUntil = 0;
  state.monsterRespawnAt = 0;
  state.monsterNextAt = (now || performance.now()) + 1400;
}
function loadLevel(index, background){
  const level = state.levels[index];
  if(!level) return false;
  state.levelIndex = index;
  state.selectedIndex = index;
  state.level = level;
  state.adjacency = buildAdjacency(level);
  state.solution = bfsPath(level, state.adjacency, level.start, level.exit);
  state.px = level.start[0] + 0.5;
  state.py = level.start[1] + 0.5;
  if(state.solution.length > 1) state.angle = angleTo(level.start, state.solution[1]);
  else state.angle = 0;
  state.moveAnim = null;
  state.angleAnim = null;
  state.visited = new Set([cellKey(level.start)]);
  state.props = buildProps(level);
  state.completed = false;
  state.startedAt = performance.now();
  resetMonster(performance.now());
  updateLevelLabels();
  $('levelBadge').textContent = 'Nivel ' + level.id + ' de ' + state.levels.length;
  $('levelName').textContent = level.name;
  $('monsterState').textContent = 'Ella está lejos';
  $('introBadge').textContent = 'Nivel ' + level.id + ' de ' + state.levels.length;
  $('introName').textContent = level.name;
  $('introMeta').textContent = level.category + ' · ' + level.width + ' × ' + level.height + ' · ' + level.atmosphere;
  $('mapTitle').textContent = 'Nivel ' + level.id + ' · ' + level.name;
  drawMinimap(minimapCtx, minimap.width);
  if(!background) drawBigMap();
  return true;
}
function setMode(mode){
  state.mode = mode;
  const app = $('app');
  app.classList.toggle('home-mode', mode === 'home');
  const playing = mode === 'playing';
  $('hud').hidden = !playing;
  $('controls').hidden = !playing;
  $('homePanel').hidden = mode !== 'home';
  $('introPanel').hidden = mode !== 'intro';
  $('completePanel').hidden = mode !== 'complete';
  $('caughtPanel').hidden = mode !== 'caught';
  if(mode !== 'playing' && mode !== 'caught') $('mapPanel').hidden = true;
  if(mode === 'playing'){
    ensureAudio(); startAmbient();
    drawMinimap(minimapCtx, minimap.width);
  }
}
function startLevel(index){
  if(!loadLevel(index, false)) return;
  state.attempts = 0;
  setMode('playing');
  showToast('Nivel ' + state.level.id + ': busca la puerta ámbar');
}
function restartCurrentLevel(){
  const idx = state.levelIndex;
  loadLevel(idx, false);
  state.attempts++;
  setMode('playing');
  showToast('Otra vez. Tú puedes.');
}

function cardinalDirection(angle){
  const dirs = [[1,0],[0,1],[-1,0],[0,-1]];
  let best = [1,0], bestScore = -Infinity;
  for(const d of dirs){
    const a = Math.atan2(d[1], d[0]);
    let diff = Math.abs(normalizeAngle(a-angle));
    const score = -diff;
    if(score > bestScore){ bestScore = score; best = d; }
  }
  return best;
}
function canMove(from, to){
  if(!state.level) return false;
  const list = state.adjacency.get(cellKey(from)) || [];
  return list.some(c => sameCell(c,to));
}
function finishMove(){
  if(!state.moveAnim) return;
  const anim = state.moveAnim;
  state.moveAnim = null;
  state.px = anim.toX; state.py = anim.toY;
  const cell = playerCell();
  state.visited.add(cellKey(cell));
  tone(95, 0.09, 'sine', 0.045, 55);
  if(state.level && sameCell(cell, state.level.exit)) completeLevel();
  else if(state.monsterActive && state.monsterCell && sameCell(cell, state.monsterCell)) caughtByMonster();
  drawMinimap(minimapCtx, minimap.width);
  if(!$('mapPanel').hidden) drawBigMap();
}
function moveRelative(sign, instant){
  if(state.mode !== 'playing' || state.moveAnim || state.completed) return false;
  const cell = playerCell();
  const dir = cardinalDirection(state.angle);
  const target = [cell[0] + dir[0]*sign, cell[1] + dir[1]*sign];
  if(!canMove(cell, target)){
    tone(70, 0.08, 'square', 0.035);
    showToast('Ahí hay una pared', 900);
    return false;
  }
  const dur = instant ? 1 : (state.running ? 145 : 230);
  const now = performance.now();
  state.moveAnim = { fromX:state.px, fromY:state.py, toX:target[0]+0.5, toY:target[1]+0.5, start:now, dur };
  if(instant) finishMove();
  return true;
}
function turn(delta, instant){
  if(state.mode !== 'playing' || state.angleAnim) return false;
  const now = performance.now();
  const from = state.angle;
  const to = normalizeAngle(from + delta);
  state.angleAnim = { from, delta, to, start:now, dur: instant ? 1 : 165 };
  if(instant){
    state.angle = to;
    state.angleAnim = null;
  }
  return true;
}
function monsterDistanceToPlayer(){
  if(!state.level || !state.monsterCell) return 99;
  const path = bfsPath(state.level, state.adjacency, state.monsterCell, playerCell());
  return path.length ? path.length-1 : 99;
}
function updateMonsterHUD(){
  if(state.mode !== 'playing') return;
  const el = $('monsterState');
  if(!state.monsterActive){
    el.textContent = 'Ella se alejó… por ahora';
    return;
  }
  const d = monsterDistanceToPlayer();
  if(d <= 1) el.textContent = '¡Está aquí! Dispara o muévete';
  else if(d === 2) el.textContent = 'Está muy cerca';
  else if(d <= 4) el.textContent = 'La sientes cerca';
  else el.textContent = 'Ella está lejos';
}
function monsterStep(now){
  if(state.mode !== 'playing' || !state.level || !state.monsterActive || !state.monsterCell) return;
  if(now < state.monsterStunUntil) return;
  const player = playerCell();
  if(sameCell(state.monsterCell, player)){ caughtByMonster(); return; }
  const path = bfsPath(state.level, state.adjacency, state.monsterCell, player);
  if(path.length < 2) return;
  const next = path[1];
  const from = {x:state.monsterPos.x, y:state.monsterPos.y};
  state.monsterCell = next.slice();
  state.monsterAnim = {fromX:from.x, fromY:from.y, toX:next[0]+0.5, toY:next[1]+0.5, start:now, dur:420};
  const interval = state.running ? 820 : (state.flashlight ? 1250 : 1080);
  state.monsterNextAt = now + interval;
  if(playerCell() && sameCell(next, playerCell())){
    setTimeout(()=>{ if(state.mode==='playing' && state.monsterActive && state.monsterCell && sameCell(state.monsterCell, playerCell())) caughtByMonster(); }, 430);
  }
  updateMonsterHUD();
}
function caughtByMonster(){
  if(state.mode !== 'playing' || state.completed) return;
  state.mode = 'caught';
  $('hud').hidden = true;
  $('controls').hidden = true;
  $('caughtPanel').hidden = false;
  $('hurt').style.opacity = '1';
  noiseBurst(0.5, 0.22, 500);
  tone(420, 0.55, 'sawtooth', 0.12, 55);
  setTimeout(()=>{ $('hurt').style.opacity = '0'; }, 700);
  stopAmbient();
}
function completeLevel(){
  if(state.completed || !state.level) return;
  state.completed = true;
  const doneId = state.level.id;
  const unlocked = storageGet('wd_unlocked', 1);
  if(doneId + 1 > unlocked) storageSet('wd_unlocked', doneId + 1);
  storageSet('wd_selected', doneId + 1 <= state.levels.length ? doneId + 1 : doneId);
  tone(523,0.16,'sine',0.08); setTimeout(()=>tone(659,0.18,'sine',0.08),110); setTimeout(()=>tone(784,0.28,'sine',0.09),230);
  if(doneId >= state.levels.length){
    $('completeTitle').textContent = '¡Completaste los 1000 niveles!';
    $('completeText').textContent = 'Saliste de todos los lugares imposibles. WeirdDream está completo.';
    $('nextBtn').textContent = 'Volver al nivel 1';
  } else {
    $('completeTitle').textContent = 'Nivel ' + doneId + ' superado';
    $('completeText').textContent = 'Siguiente: ' + state.levels[doneId].name + ' (' + state.levels[doneId].category + ').';
    $('nextBtn').textContent = 'Siguiente nivel';
  }
  setTimeout(()=>setMode('complete'), 260);
  showToast('¡Salida encontrada!', 1600);
}
function shoot(instant){
  if(state.mode !== 'playing' || !state.monsterActive) return false;
  const now = performance.now();
  if(state._lastShot && now - state._lastShot < 320) return false;
  state._lastShot = now;
  const flash = $('flash');
  flash.style.opacity = '1';
  setTimeout(()=>{ flash.style.opacity = '0'; }, instant ? 40 : 150);
  noiseBurst(0.18, 0.22, 1400);
  tone(180, 0.12, 'square', 0.07, 60);
  if(!state.monsterCell) return false;
  const dx = state.monsterPos.x - state.px;
  const dy = state.monsterPos.y - state.py;
  const dist = Math.hypot(dx,dy);
  const targetAngle = Math.atan2(dy,dx);
  const diff = Math.abs(normalizeAngle(targetAngle - state.angle));
  const gridDist = monsterDistanceToPlayer();
  if(dist <= 3.6 && diff < 0.55 && gridDist <= 3){
    state.monsterHp--;
    state.monsterStunUntil = now + 1100;
    if(state.monsterHp <= 0){
      state.monsterActive = false;
      state.monsterRespawnAt = now + 6000;
      showToast('La alejaste. Corre a la salida', 2000);
      tone(300,0.35,'sawtooth',0.08,80);
    } else {
      showToast('Le diste. Quedan ' + state.monsterHp, 1300);
      const neighbors = state.adjacency.get(cellKey(state.monsterCell)) || [];
      let best = state.monsterCell, bestScore = -1;
      for(const nb of neighbors){
        const p = bfsPath(state.level, state.adjacency, nb, playerCell());
        const score = p.length;
        if(score > bestScore){ bestScore = score; best = nb; }
      }
      if(!sameCell(best, state.monsterCell)){
        state.monsterAnim = {fromX:state.monsterPos.x, fromY:state.monsterPos.y, toX:best[0]+0.5, toY:best[1]+0.5, start:now, dur:360};
        state.monsterCell = best.slice();
      }
    }
    updateMonsterHUD();
    return true;
  }
  showToast('Fallaste', 800);
  return false;
}
function respawnMonsterIfNeeded(now){
  if(state.completed || state.monsterActive || !state.level || now < state.monsterRespawnAt) return;
  const far = farthestCell(state.level, state.adjacency, playerCell(), state.level.exit);
  state.monsterCell = far.slice();
  state.monsterPos = {x:far[0]+0.5, y:far[1]+0.5};
  state.monsterAnim = null;
  state.monsterHp = 3;
  state.monsterActive = true;
  state.monsterNextAt = now + 1200;
  showToast('Ella volvió…', 1500);
  updateMonsterHUD();
}

function shade(hex, amt){
  const n = parseInt(hex.slice(1),16);
  let r=(n>>16)&255, g=(n>>8)&255, b=n&255;
  r=clamp(Math.round(r+amt),0,255); g=clamp(Math.round(g+amt),0,255); b=clamp(Math.round(b+amt),0,255);
  return 'rgb('+r+','+g+','+b+')';
}
function rgbFromHue(hue, light){
  const c = Math.sin((hue[0]-0.5)*TAU)*0.18 + (hue[2]-0.39)*0.12;
  const base = light + c*30;
  return {r:clamp(Math.round(base+18*hue[0]),0,255), g:clamp(Math.round(base),0,255), b:clamp(Math.round(base-22*(1-hue[2])),0,255)};
}
function isWallBoundary(fromCell, toCell){
  if(toCell[0] < 0 || toCell[1] < 0 || !state.level || toCell[0] >= state.level.width || toCell[1] >= state.level.height) return true;
  return !canMove(fromCell, toCell);
}
function castRay(rayDirX, rayDirY){
  const level = state.level;
  let mapX = Math.floor(state.px), mapY = Math.floor(state.py);
  const deltaX = Math.abs(rayDirX) < 1e-9 ? 1e30 : Math.abs(1/rayDirX);
  const deltaY = Math.abs(rayDirY) < 1e-9 ? 1e30 : Math.abs(1/rayDirY);
  let stepX, stepY, sideX, sideY;
  if(rayDirX < 0){ stepX=-1; sideX=(state.px-mapX)*deltaX; } else { stepX=1; sideX=(mapX+1-state.px)*deltaX; }
  if(rayDirY < 0){ stepY=-1; sideY=(state.py-mapY)*deltaY; } else { stepY=1; sideY=(mapY+1-state.py)*deltaY; }
  let side = 0, guard = 0;
  while(guard++ < 64){
    if(sideX < sideY){
      const from=[mapX,mapY];
      mapX += stepX; sideX += deltaX; side=0;
      if(isWallBoundary(from,[mapX,mapY])) break;
    } else {
      const from=[mapX,mapY];
      mapY += stepY; sideY += deltaY; side=1;
      if(isWallBoundary(from,[mapX,mapY])) break;
    }
  }
  let dist;
  if(side===0) dist = sideX-deltaX; else dist = sideY-deltaY;
  dist = Math.max(0.0001, dist);
  let wallX;
  if(side===0) wallX = state.py + dist*rayDirY; else wallX = state.px + dist*rayDirX;
  wallX -= Math.floor(wallX);
  return {dist, side, wallX, cell:[mapX,mapY]};
}
function drawSpriteObject(obj, dirX, dirY, planeX, planeY, invDet, zBuffer, drawFn){
  const relX = obj.x-state.px, relY = obj.y-state.py;
  const tx = invDet * (dirY*relX - dirX*relY);
  const ty = invDet * (-planeY*relX + planeX*relY);
  if(ty <= 0.08) return;
  const screenX = (W/2) * (1 + tx/ty);
  const col = clamp(Math.floor(screenX/2),0,zBuffer.length-1);
  if(ty > zBuffer[col] + 0.12) return;
  drawFn(screenX, ty);
}
function drawMonsterSprite(screenX, ty, stunned){
  const size = H / ty;
  const h = size * 1.55;
  const w = size * 0.42;
  const ground = H/2 + size*0.42;
  const top = ground - h;
  const cx = screenX;
  ctx.save();
  ctx.globalAlpha = clamp(1.15 - ty*0.13, 0.25, 1);
  // Long dark body.
  ctx.fillStyle = stunned ? '#211a17' : '#070606';
  ctx.beginPath();
  ctx.moveTo(cx-w*0.28, top+h*0.22);
  ctx.bezierCurveTo(cx-w*0.55, top+h*0.45, cx-w*0.38, top+h*0.78, cx-w*0.32, ground);
  ctx.lineTo(cx+w*0.32, ground);
  ctx.bezierCurveTo(cx+w*0.38, top+h*0.78, cx+w*0.55, top+h*0.45, cx+w*0.28, top+h*0.22);
  ctx.closePath(); ctx.fill();
  // Arms hanging almost to the floor.
  ctx.strokeStyle = '#050505'; ctx.lineWidth = Math.max(2,size*0.045); ctx.lineCap='round';
  ctx.beginPath(); ctx.moveTo(cx-w*0.28, top+h*0.34); ctx.lineTo(cx-w*0.52, ground-h*0.08); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx+w*0.28, top+h*0.34); ctx.lineTo(cx+w*0.52, ground-h*0.08); ctx.stroke();
  // Pale elongated head without a face.
  const headW = w*0.42, headH = h*0.27;
  ctx.fillStyle = stunned ? '#8d8175' : '#b8ab98';
  ctx.beginPath();
  ctx.ellipse(cx, top+headH*0.48, headW*0.5, headH*0.62, 0, 0, TAU);
  ctx.fill();
  // Amber eyes.
  const eyeY = top+headH*0.48;
  const glow = state.flashlight ? 1 : 0.75;
  ctx.shadowColor = 'rgba(255,170,40,.95)';
  ctx.shadowBlur = (state.flashlight ? 18 : 8) * glow;
  ctx.fillStyle = '#ffb52e';
  ctx.beginPath(); ctx.arc(cx-headW*0.18, eyeY, Math.max(1.5,size*0.018), 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(cx+headW*0.18, eyeY, Math.max(1.5,size*0.018), 0, TAU); ctx.fill();
  ctx.restore();
}
function drawExitSprite(screenX, ty){
  const size = H/ty;
  const h = size*0.92, w = size*0.48;
  const ground = H/2 + size*0.42;
  const x = screenX-w/2, y = ground-h;
  ctx.save();
  ctx.shadowColor='rgba(255,180,50,.9)'; ctx.shadowBlur=22;
  ctx.fillStyle='#2a1b08'; ctx.fillRect(x,y,w,h);
  ctx.shadowBlur=0;
  ctx.fillStyle='#f2b83d'; ctx.fillRect(x+4,y+4,w-8,h-8);
  ctx.fillStyle='#7a4b12'; ctx.fillRect(x+w*0.18,y+h*0.16,w*0.64,h*0.68);
  ctx.fillStyle='#ffe08a'; ctx.beginPath(); ctx.arc(x+w*0.72,y+h*0.52,Math.max(2,w*0.045),0,TAU); ctx.fill();
  ctx.restore();
}
function drawPropSprite(screenX, ty, prop, kind){
  const size = H/ty;
  const h = size*0.42, w = size*0.38;
  const ground = H/2 + size*0.42;
  const x = screenX-w/2, y = ground-h;
  ctx.save();
  ctx.globalAlpha = clamp(1.05-ty*0.10,0.2,1);
  ctx.fillStyle = kind===0 ? '#3a2d20' : (kind===1 ? '#2f332c' : '#40342a');
  ctx.fillRect(x,y,w,h);
  ctx.fillStyle = 'rgba(255,230,170,.75)';
  if(/lámpara|pizarras|vitrina/.test(prop)){
    ctx.beginPath(); ctx.arc(screenX,y-h*0.12,Math.max(2,size*0.035),0,TAU); ctx.fill();
  } else {
    ctx.fillRect(x+w*0.15,y-h*0.12,w*0.7,h*0.14);
  }
  ctx.restore();
}
function render(now){
  if(!state.level) return;
  const level = state.level;
  const palette = CATEGORIES[level.category] || CATEGORIES['Otros lugares'];
  const hue = level.light_hue || [0,0.3,0.78];
  const tint = rgbFromHue(hue, 128);
  const horizon = H/2 + Math.sin(now*0.0022)* (state.moveAnim ? 3 : 1);
  const gradSky = ctx.createLinearGradient(0,0,0,horizon);
  gradSky.addColorStop(0,'rgb(' + Math.max(0,tint.r-105) + ',' + Math.max(0,tint.g-102) + ',' + Math.max(0,tint.b-88) + ')');
  gradSky.addColorStop(1,'rgb(' + Math.max(0,tint.r-58) + ',' + Math.max(0,tint.g-56) + ',' + Math.max(0,tint.b-48) + ')');
  ctx.fillStyle = gradSky; ctx.fillRect(0,0,W,horizon);
  const gradFloor = ctx.createLinearGradient(0,horizon,0,H);
  gradFloor.addColorStop(0,'rgb(' + clamp(tint.r-42,0,255) + ',' + clamp(tint.g-42,0,255) + ',' + clamp(tint.b-36,0,255) + ')');
  gradFloor.addColorStop(1,'rgb(' + clamp(tint.r-92,0,255) + ',' + clamp(tint.g-90,0,255) + ',' + clamp(tint.b-78,0,255) + ')');
  ctx.fillStyle = gradFloor; ctx.fillRect(0,horizon,W,H-horizon);

  const dirX = Math.cos(state.angle), dirY = Math.sin(state.angle);
  const planeLen = state.running && state.moveAnim ? 0.80 : 0.66;
  const planeX = -dirY*planeLen, planeY = dirX*planeLen;
  const det = planeX*dirY - dirX*planeY;
  const invDet = Math.abs(det) < 1e-6 ? 0 : 1/det;
  const cols = Math.floor(W/2);
  const zBuffer = new Array(cols).fill(99);

  for(let i=0;i<cols;i++){
    const cameraX = 2*(i+0.5)/cols - 1;
    const rayDirX = dirX + planeX*cameraX;
    const rayDirY = dirY + planeY*cameraX;
    const hit = castRay(rayDirX, rayDirY);
    zBuffer[i] = hit.dist;
    const lineH = H / hit.dist;
    const y0 = horizon - lineH/2;
    const fog = clamp(1 - hit.dist*0.13, 0.18, 1);
    let light = (state.flashlight ? 1.18 : 0.92) * fog;
    if(hit.side === 1) light *= 0.72;
    const band = Math.floor(hit.wallX*8)%2;
    const panel = Math.abs(hit.wallX*8 - Math.floor(hit.wallX*8)) < 0.08 ? 0.62 : 1;
    const variation = 0.9 + hashString(level.slug+':'+hit.cell[0]+':'+hit.cell[1]+':'+Math.floor(hit.wallX*8))*0.18;
    const base = palette[band ? 1 : 0];
    ctx.fillStyle = shade(base, Math.round((light*variation*panel-1)*95));
    ctx.fillRect(i*2, y0, 2, lineH);
    // faint wallpaper stripes
    ctx.fillStyle = 'rgba(255,244,200,' + (0.05*fog) + ')';
    ctx.fillRect(i*2, y0, 1, lineH);
  }

  const sprites = [];
  for(const p of state.props) sprites.push({x:p.x,y:p.y,type:'prop',prop:p.prop,kind:p.kind});
  sprites.push({x:level.exit[0]+0.5,y:level.exit[1]+0.5,type:'exit'});
  let monsterObj = null;
  if(state.mode === 'playing' && state.monsterActive){
    monsterObj = {x:state.monsterPos.x,y:state.monsterPos.y,type:'monster'};
    sprites.push(monsterObj);
  }
  sprites.sort((a,b)=>{
    const da=(a.x-state.px)**2+(a.y-state.py)**2;
    const db=(b.x-state.px)**2+(b.y-state.py)**2;
    return db-da;
  });
  for(const s of sprites){
    drawSpriteObject(s, dirX, dirY, planeX, planeY, invDet, zBuffer, (screenX,ty)=>{
      if(s.type==='exit') drawExitSprite(screenX,ty);
      else if(s.type==='monster') drawMonsterSprite(screenX,ty, now < state.monsterStunUntil);
      else drawPropSprite(screenX,ty,s.prop,s.kind);
    });
  }

  // Vignette and flashlight cone.
  const vig = ctx.createRadialGradient(W/2,H/2,H*0.32,W/2,H/2,W*0.72);
  vig.addColorStop(0,'rgba(0,0,0,0)');
  vig.addColorStop(1,'rgba(0,0,0,' + (state.flashlight ? 0.42 : 0.58) + ')');
  ctx.fillStyle=vig; ctx.fillRect(0,0,W,H);
  if(state.flashlight){
    const cone = ctx.createRadialGradient(W/2,H*0.54,10,W/2,H*0.54,W*0.46);
    cone.addColorStop(0,'rgba(255,230,160,.20)');
    cone.addColorStop(1,'rgba(255,230,160,0)');
    ctx.fillStyle=cone; ctx.fillRect(0,0,W,H);
  }
}

function drawMapOn(c, size){
  c.clearRect(0,0,size,size);
  if(!state.level) return;
  const level=state.level;
  const pad=size*0.07;
  const cellW=(size-pad*2)/level.width;
  const cellH=(size-pad*2)/level.height;
  const cell=Math.min(cellW,cellH);
  const ox=pad+( (size-pad*2)-cell*level.width)/2;
  const oy=pad+( (size-pad*2)-cell*level.height)/2;
  c.fillStyle='rgba(255,255,255,.04)';
  c.fillRect(ox,oy,cell*level.width,cell*level.height);
  for(const k of state.visited){
    const parts=k.split(',').map(Number);
    c.fillStyle='rgba(242,193,78,.20)';
    c.fillRect(ox+parts[0]*cell,oy+parts[1]*cell,cell,cell);
  }
  c.strokeStyle='rgba(245,234,210,.92)';
  c.lineWidth=Math.max(2,cell*0.13); c.lineCap='round';
  for(const pair of level.passages){
    const a=pair[0], b=pair[1];
    c.beginPath();
    c.moveTo(ox+(a[0]+0.5)*cell, oy+(a[1]+0.5)*cell);
    c.lineTo(ox+(b[0]+0.5)*cell, oy+(b[1]+0.5)*cell);
    c.stroke();
  }
  function cellRect(cellArr,color){
    c.fillStyle=color;
    c.beginPath(); c.arc(ox+(cellArr[0]+0.5)*cell, oy+(cellArr[1]+0.5)*cell, Math.max(3,cell*0.22),0,TAU); c.fill();
  }
  cellRect(level.start,'#ffffff');
  cellRect(level.exit,'#f2c14e');
  if(state.mode==='playing' && state.monsterActive && state.monsterCell) cellRect(state.monsterCell,'#ff5142');
  const px=ox+state.px*cell, py=oy+state.py*cell;
  c.save(); c.translate(px,py); c.rotate(state.angle);
  c.fillStyle='#ffffff';
  c.beginPath(); c.moveTo(cell*0.34,0); c.lineTo(-cell*0.22,-cell*0.20); c.lineTo(-cell*0.22,cell*0.20); c.closePath(); c.fill();
  c.restore();
}
function drawMinimap(c,size){ drawMapOn(c,size); }
function drawBigMap(){ drawMapOn(bigmapCtx,bigmap.width); }

function ease(t){ return t<0.5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2; }
function updateAnimations(now){
  if(state.moveAnim){
    const a=state.moveAnim;
    const t=clamp((now-a.start)/a.dur,0,1);
    const e=ease(t);
    state.px=a.fromX+(a.toX-a.fromX)*e;
    state.py=a.fromY+(a.toY-a.fromY)*e;
    if(t>=1) finishMove();
  }
  if(state.angleAnim){
    const a=state.angleAnim;
    const t=clamp((now-a.start)/a.dur,0,1);
    state.angle=a.from+a.delta*ease(t);
    if(t>=1){ state.angle=normalizeAngle(a.to); state.angleAnim=null; }
  }
  if(state.monsterAnim){
    const a=state.monsterAnim;
    const t=clamp((now-a.start)/a.dur,0,1);
    const e=ease(t);
    state.monsterPos.x=a.fromX+(a.toX-a.fromX)*e;
    state.monsterPos.y=a.fromY+(a.toY-a.fromY)*e;
    if(t>=1){ state.monsterPos.x=a.toX; state.monsterPos.y=a.toY; state.monsterAnim=null; }
  }
  if(state.mode==='home' || state.mode==='intro'){
    state.homeAngle += 0.00045;
    state.angle = state.homeAngle;
  }
}
function processHeldInput(){
  if(state.mode !== 'playing') return;
  if(held.left && !state.angleAnim) turn(-Math.PI/2);
  else if(held.right && !state.angleAnim) turn(Math.PI/2);
  else if(held.forward && !state.moveAnim && !state.angleAnim) moveRelative(1);
  else if(held.back && !state.moveAnim && !state.angleAnim) moveRelative(-1);
}
function frame(now){
  requestAnimationFrame(frame);
  if(!state.level) return;
  updateAnimations(now);
  if(state.mode==='playing'){
    respawnMonsterIfNeeded(now);
    if(state.monsterActive && !state.monsterAnim && now >= state.monsterNextAt) monsterStep(now);
    if(!state._lastHud || now-state._lastHud > 350){ updateMonsterHUD(); state._lastHud=now; }
    processHeldInput();
  }
  render(now);
  if(state.mode==='playing' && now%3<1) drawMinimap(minimapCtx,minimap.width);
}

function bindHold(id, prop, action){
  const el=$(id);
  const start=(e)=>{
    e.preventDefault();
    ensureAudio(); startAmbient();
    if(action) action();
    else held[prop]=true;
    try{ el.setPointerCapture(e.pointerId); }catch(err){}
  };
  const end=(e)=>{ if(!action) held[prop]=false; };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
  el.addEventListener('contextmenu', e=>e.preventDefault());
}
function bindEvents(){
  bindHold('turnLeftBtn','left');
  bindHold('turnRightBtn','right');
  bindHold('forwardBtn','forward');
  bindHold('backBtn','back');
  $('shootBtn').addEventListener('pointerdown', e=>{ e.preventDefault(); ensureAudio(); startAmbient(); shoot(); });
  $('runBtn').addEventListener('click', ()=>{
    state.running=!state.running;
    $('runBtn').setAttribute('aria-pressed', String(state.running));
    showToast(state.running ? 'Correr activado' : 'Correr desactivado', 900);
  });
  $('lightBtn').addEventListener('click', ()=>{
    state.flashlight=!state.flashlight;
    $('lightBtn').setAttribute('aria-pressed', String(state.flashlight));
    tone(state.flashlight?880:520,0.08,'sine',0.06);
  });
  $('soundBtn').addEventListener('click', ()=>{
    state.soundOn=!state.soundOn;
    $('soundBtn').textContent = state.soundOn ? 'Sonido' : 'Silencio';
    if(state.soundOn){ ensureAudio(); startAmbient(); tone(660,0.1,'sine',0.06); }
    else stopAmbient();
  });
  $('playBtn').addEventListener('click', ()=>{ ensureAudio(); startLevel(state.selectedIndex); });
  $('continueBtn').addEventListener('click', ()=>{ ensureAudio(); startLevel(clamp(storageGet('wd_unlocked',1)-1,0,999)); });
  $('homeBtn').addEventListener('click', ()=>{ stopAmbient(); setMode('home'); loadLevel(state.selectedIndex,true); });
  $('startBtn').addEventListener('click', ()=>startLevel(state.levelIndex));
  $('introHomeBtn').addEventListener('click', ()=>setMode('home'));
  $('nextBtn').addEventListener('click', ()=>{
    if(state.level && state.level.id >= state.levels.length) startLevel(0);
    else startLevel(state.levelIndex+1);
  });
  $('replayBtn').addEventListener('click', ()=>startLevel(state.levelIndex));
  $('completeHomeBtn').addEventListener('click', ()=>{ setMode('home'); loadLevel(state.selectedIndex,true); });
  $('retryBtn').addEventListener('click', ()=>{ $('hurt').style.opacity='0'; ensureAudio(); startAmbient(); restartCurrentLevel(); });
  $('mapBtn').addEventListener('click', ()=>{ drawBigMap(); $('mapPanel').hidden=false; });
  $('closeMapBtn').addEventListener('click', ()=>{ $('mapPanel').hidden=true; drawMinimap(minimapCtx,minimap.width); });

  $('levelRange').addEventListener('input', e=>setSelectedLevel(Number(e.target.value), true));
  $('levelNumber').addEventListener('change', e=>setSelectedLevel(Number(e.target.value), true));
  $('levelMinus10').addEventListener('click', ()=>setSelectedLevel(state.selectedIndex+1-10,true));
  $('levelPlus10').addEventListener('click', ()=>setSelectedLevel(state.selectedIndex+1+10,true));
  $('categorySelect').addEventListener('change', e=>{
    const idx=state.levels.findIndex(l=>l.category===e.target.value);
    if(idx>=0) setSelectedLevel(idx+1,true);
  });

  let touchStart=null;
  canvas.addEventListener('pointerdown', e=>{ touchStart={x:e.clientX,y:e.clientY,t:performance.now()}; });
  canvas.addEventListener('pointerup', e=>{
    if(!touchStart || state.mode!=='playing') { touchStart=null; return; }
    const dx=e.clientX-touchStart.x, dy=e.clientY-touchStart.y;
    const adx=Math.abs(dx), ady=Math.abs(dy);
    if(Math.max(adx,ady) > 34){
      if(adx>ady) turn(dx>0 ? Math.PI/2 : -Math.PI/2);
      else if(dy<0) moveRelative(1);
      else moveRelative(-1);
    }
    touchStart=null;
  });

  window.addEventListener('keydown', e=>{
    const k=e.key.toLowerCase();
    if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
    if(k==='arrowleft' || k==='a') held.left=true;
    else if(k==='arrowright' || k==='d') held.right=true;
    else if(k==='arrowup' || k==='w') held.forward=true;
    else if(k==='arrowdown' || k==='s') held.back=true;
    else if(k==='shift') { state.running=true; $('runBtn').setAttribute('aria-pressed','true'); }
    else if(k===' ') shoot();
    else if(k==='f') $('lightBtn').click();
    else if(k==='m') $('mapBtn').click();
  });
  window.addEventListener('keyup', e=>{
    const k=e.key.toLowerCase();
    if(k==='arrowleft' || k==='a') held.left=false;
    else if(k==='arrowright' || k==='d') held.right=false;
    else if(k==='arrowup' || k==='w') held.forward=false;
    else if(k==='arrowdown' || k==='s') held.back=false;
    else if(k==='shift') { state.running=false; $('runBtn').setAttribute('aria-pressed','false'); }
  });
  document.addEventListener('visibilitychange', ()=>{
    if(document.hidden){ held.forward=held.back=held.left=held.right=false; stopAmbient(); }
  });
}
function populateCategories(){
  const select=$('categorySelect');
  const cats=[...new Set(state.levels.map(l=>l.category))];
  select.innerHTML='';
  for(const cat of cats){
    const opt=document.createElement('option');
    opt.value=cat; opt.textContent=cat;
    select.appendChild(opt);
  }
}
function getPublicState(){
  return {
    total: state.levels.length,
    mode: state.mode,
    levelId: state.level ? state.level.id : null,
    levelName: state.level ? state.level.name : null,
    category: state.level ? state.level.category : null,
    playerCell: playerCell(),
    monsterCell: state.monsterCell ? state.monsterCell.slice() : null,
    monsterActive: state.monsterActive,
    monsterHp: state.monsterHp,
    exitCell: state.level ? state.level.exit.slice() : null,
    solutionLength: state.solution.length,
    completed: state.completed,
    width: state.level ? state.level.width : null,
    height: state.level ? state.level.height : null
  };
}
function exposeTestApi(){
  window.__weirdDream = {
    state: getPublicState,
    loadLevel: (id)=>{ const ok=loadLevel(clamp(Math.round(id)-1,0,999),false); return ok ? getPublicState() : null; },
    startLevel: (id)=>{ startLevel(clamp(Math.round(id)-1,0,999)); return getPublicState(); },
    moveForward: (instant)=>{ const r=moveRelative(1, !!instant); return {moved:r, state:getPublicState()}; },
    moveBack: (instant)=>{ const r=moveRelative(-1, !!instant); return {moved:r, state:getPublicState()}; },
    turnLeft: (instant)=>{ const r=turn(-Math.PI/2, !!instant); return {turned:r, state:getPublicState()}; },
    turnRight: (instant)=>{ const r=turn(Math.PI/2, !!instant); return {turned:r, state:getPublicState()}; },
    shoot: ()=>({shot:shoot(true), state:getPublicState()}),
    solveCurrent: ()=>{
      if(!state.level) return null;
      const wasMonsterActive=state.monsterActive;
      state.monsterActive=false;
      const path=bfsPath(state.level, state.adjacency, playerCell(), state.level.exit);
      let steps=[];
      for(let i=1;i<path.length;i++){
        const from=path[i-1], to=path[i];
        const dx=to[0]-from[0], dy=to[1]-from[1];
        const need=Math.atan2(dy,dx);
        let turns=[];
        let guard=0;
        while(Math.abs(normalizeAngle(need-state.angle))>0.01 && guard++<4){
          const diff=normalizeAngle(need-state.angle);
          if(diff>0){ turn(Math.PI/2,true); turns.push('R'); } else { turn(-Math.PI/2,true); turns.push('L'); }
        }
        const moved=moveRelative(1,true);
        steps.push({from,to,turns,moved});
        if(!moved) break;
        if(state.completed) break;
      }
      if(!state.completed) state.monsterActive=wasMonsterActive;
      return {steps, state:getPublicState()};
    },
    counts: ()=>({total:state.levels.length, categories:[...new Set(state.levels.map(l=>l.category))].length})
  };
}
async function init(){
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('orientationchange', ()=>setTimeout(resizeCanvas, 60));
  if(window.visualViewport) window.visualViewport.addEventListener('resize', resizeCanvas);
  bindEvents();
  exposeTestApi();
  requestAnimationFrame(frame);
  try{
    const res=await fetch('levels.json', {cache:'no-store'});
    if(!res.ok) throw new Error('No se pudo cargar levels.json ('+res.status+')');
    const data=await res.json();
    state.levels=data.levels;
    if(!Array.isArray(state.levels) || state.levels.length!==1000) throw new Error('levels.json no contiene 1000 niveles');
    populateCategories();
    const unlocked=clamp(storageGet('wd_unlocked',1),1,1000);
    const selected=clamp(storageGet('wd_selected',1),1,1000);
    $('stats').textContent = '1000 niveles · 10 tipos de lugar · listo para jugar';
    if(unlocked>1){
      $('continueBtn').hidden=false;
      $('continueBtn').textContent='Seguir en el nivel '+unlocked;
    }
    setSelectedLevel(selected,true);
    setMode('home');
  }catch(err){
    console.error(err);
    $('loadError').textContent='No pude cargar los niveles. Revisa tu conexión y recarga la página.';
    $('stats').textContent='Error al cargar los niveles';
  }
}
document.addEventListener('DOMContentLoaded', init);
