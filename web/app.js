import * as THREE from '/extension/vendor/three/three.module.min.js';
import { OrbitControls } from '/extension/vendor/three/addons/controls/OrbitControls.js';
import { FBXLoader } from '/extension/vendor/three/addons/loaders/FBXLoader.js';
import { SignLibrary } from '/extension/viewer/engine/SignLibrary.js';
import { SignAnimationPlayer } from '/extension/viewer/engine/SignAnimationPlayer.js';
import { SignScheduler } from '/extension/viewer/engine/SignScheduler.js';
import { setAvatarCameraView } from '/extension/viewer/engine/AvatarCameraView.mjs';
import { correctNonFiniteHelperBoneRotations } from '/extension/viewer/engine/NonFiniteHelperBoneCorrection.mjs';

const workspaceEl = document.getElementById('workspace');
const canvas = document.getElementById('aether-canvas');
const loadingEl = document.getElementById('aether-loading');
const hudEl = document.getElementById('web-hud');
const fsBannerEl = document.getElementById('fs-banner');
const stageGrammarEl = document.getElementById('stage-grammar-pill');
const cueProgressFill = document.getElementById('cue-progress-fill');
const stageEl = document.getElementById('avatar-stage');
const aetherDot = document.getElementById('aether-dot');
const gpuDot = document.getElementById('gpu-dot');
const gpuStatusEl = document.getElementById('gpu-status');
const jobBadge = document.getElementById('job-badge');
const cueTimeEl = document.getElementById('cue-time');
const cueNmmEl = document.getElementById('cue-nmm');
const cueEnglishEl = document.getElementById('cue-english');
const cueNextEl = document.getElementById('cue-next');
const cueGlossEl = document.getElementById('cue-gloss');
const cueTimelineEl = document.getElementById('cue-timeline');
const presetsEl = document.getElementById('video-presets');
const statSignEl = document.getElementById('stat-sign');
const statQueueEl = document.getElementById('stat-queue');
const statVRateEl = document.getElementById('stat-vrate');
const statARateEl = document.getElementById('stat-arate');
const urlInput = document.getElementById('youtube-url');
const btnLoad = document.getElementById('btn-load');

const DEFAULT_VIDEOS = [
  { id: 'sCiG6rlk2Bc', label: '1. Verb Tenses (sCiG6rlk2Bc)' },
  { id: 'y8tFSuOMAqQ', label: '2. How to Vlog (y8tFSuOMAqQ)' },
  { id: 'B-zN3MbwFTg', label: '3. Journey & Trip (B-zN3MbwFTg)' }
];

let currentViewMode = 'half';
let autoSlowEnabled = true;
let userPacing = 1.0;
let backdropMode = 'dark';
let stageSizeMode = 'balanced';
let viewerReady = false;
let signLibrary = null;
let signPlayer = null;
let signScheduler = null;
let ytPlayer = null;
let currentCues = [];
let currentJobId = null;
let currentVideoId = 'sCiG6rlk2Bc';
let activeCueIndex = -1;
let activeCueOccCursor = -1;
let cueActivationSeq = 0;
let lastVideoTime = -1;
let slowHoldUntilMs = 0;

// Three.js scene
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 50);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
setAvatarCameraView(camera, controls, currentViewMode);

scene.add(new THREE.AmbientLight(0xdbeafe, 1.35));
scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x1e293b, 1.15));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
keyLight.position.set(1.5, 2.4, 2.5);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
fillLight.position.set(-1.8, 1.4, 1.8);
scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.9);
rimLight.position.set(0, 2.0, -2.0);
scene.add(rimLight);

function resizeRenderer() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const w = Math.max(200, Math.floor(rect.width));
  const h = Math.max(200, Math.floor(rect.height));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', resizeRenderer);
resizeRenderer();

const bonesMap = new Map();
const HandRig = {
  left: { hand: null, thumb: [], index: [], middle: [], ring: [], pinky: [] },
  right: { hand: null, thumb: [], index: [], middle: [], ring: [], pinky: [] }
};

function buildRigMaps(fbx) {
  bonesMap.clear();
  for (const side of ['left', 'right']) {
    HandRig[side].hand = null;
    for (const f of ['thumb', 'index', 'middle', 'ring', 'pinky']) HandRig[side][f] = [];
  }
  fbx.traverse(obj => {
    if (obj.isMesh) {
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(m => { if (m) m.side = THREE.DoubleSide; });
    }
    if (obj.isBone) {
      obj.userData.initialRotation = obj.rotation.clone();
      bonesMap.set(obj.name, obj);
    }
  });
  const fingerSuffixes = { thumb: ['0', '01', '02'], index: ['1', '11', '12'], middle: ['2', '21', '22'], ring: ['3', '31', '32'], pinky: ['4', '41', '42'] };
  for (const [side, code] of [['left', 'L'], ['right', 'R']]) {
    HandRig[side].hand = bonesMap.get(`Bip001_${code}_Hand`) || null;
    for (const [finger, suffixes] of Object.entries(fingerSuffixes)) {
      HandRig[side][finger] = suffixes.map(s => bonesMap.get(`Bip001_${code}_Finger${s}`)).filter(Boolean);
    }
  }
}

function formatTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

function formatNmmLabel(markers = []) {
  if (!markers.length) return '';
  if (markers.includes('NEGATION') || markers.includes('NMM-NEG-HEADSHAKE')) return 'Negation · Headshake';
  if (markers.includes('WH_QUESTION')) return 'WH-Question · Brow Furrow';
  if (markers.includes('YES_NO_QUESTION')) return 'Yes/No Question · Raised Brows';
  return markers.join(' · ');
}

function renderSavedVideoChips(activeId) {
  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem('aether_web_videos') || '[]');
  } catch {}
  const merged = [...DEFAULT_VIDEOS];
  for (const item of saved) {
    if (item?.id && !merged.some(m => m.id === item.id)) merged.push(item);
  }
  presetsEl.innerHTML = '';
  merged.slice(0, 6).forEach(item => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn-chip${item.id === activeId ? ' active' : ''}`;
    btn.dataset.vid = item.id;
    btn.textContent = item.label || item.id;
    btn.addEventListener('click', () => loadVideo(item.id));
    presetsEl.appendChild(btn);
  });
}

function saveCustomVideo(videoId, title) {
  if (!videoId || DEFAULT_VIDEOS.some(d => d.id === videoId)) {
    renderSavedVideoChips(videoId);
    return;
  }
  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem('aether_web_videos') || '[]');
  } catch {}
  const shortTitle = String(title || videoId).slice(0, 22);
  const next = [{ id: videoId, label: `${shortTitle} (${videoId})` }, ...saved.filter(x => x.id !== videoId)].slice(0, 4);
  try { localStorage.setItem('aether_web_videos', JSON.stringify(next)); } catch {}
  renderSavedVideoChips(videoId);
}

function advanceGlossCursor(activeId) {
  const pills = cueGlossEl.querySelectorAll('.gloss-pill');
  if (!pills.length || !activeId) return;
  for (let i = Math.max(0, activeCueOccCursor + 1); i < pills.length; i += 1) {
    if (pills[i].dataset.sign === activeId) {
      activeCueOccCursor = i;
      break;
    }
  }
  pills.forEach((pill, i) => {
    pill.classList.toggle('is-active', i === activeCueOccCursor);
    pill.classList.toggle('is-done', activeCueOccCursor > -1 && i < activeCueOccCursor);
  });
}

function updateGlossPillHighlight(activeId) {
  const pills = cueGlossEl.querySelectorAll('.gloss-pill');
  if (!pills.length) return;
  if (activeCueOccCursor < 0 && activeId) {
    advanceGlossCursor(activeId);
    return;
  }
  pills.forEach((pill, i) => {
    pill.classList.toggle('is-active', i === activeCueOccCursor);
    pill.classList.toggle('is-done', activeCueOccCursor > -1 && i < activeCueOccCursor);
  });
}

function updateHud() {
  if (!signScheduler) return;
  const st = signScheduler.getState();
  const activeId = st.current;
  const activeSign = activeId ? (signLibrary?.cache?.get(activeId) || signPlayer?.currentSign) : null;
  const activeLang = activeSign?.metadata?.language || (String(activeId || '').startsWith('fs_') ? 'ISL' : null);
  const displayWord = activeSign?.metadata?.display_name || String(activeId || '').replace(/^fs_/i, 'Fingerspell: ').toUpperCase();
  const isAdapted = Boolean(activeLang && activeLang !== 'ISL');
  const langTag = isAdapted ? `Adapted from ${activeLang} — not native ISL` : (activeLang || 'ISL');
  const speed = signPlayer?.playbackSpeed || 1.0;

  if (activeId && String(activeId).startsWith('fs_')) {
    const word = String(activeId).slice(3).toUpperCase();
    fsBannerEl.textContent = `FINGERSPELLING: ${word.split('').join(' · ')}`;
    fsBannerEl.classList.remove('hidden');
  } else {
    fsBannerEl.classList.add('hidden');
  }

  hudEl.classList.toggle('is-adapted', Boolean(activeId && isAdapted));
  hudEl.textContent = activeId
    ? `Word: ${displayWord} • [${langTag}] • ${speed.toFixed(2)}x (${currentViewMode})`
    : `Aether Ready (${signLibrary?.cache?.size || 0} signs · ${currentViewMode})`;

  statSignEl.textContent = activeId || '—';
  statQueueEl.textContent = String(signScheduler.queue?.length || 0);
  statARateEl.textContent = `${speed.toFixed(2)}x`;
  updateGlossPillHighlight(activeId);
}

async function initAether() {
  try {
    const health = await (await fetch('/health')).json();
    if (health?.gpu?.available) {
      gpuDot.classList.add('ok');
      gpuStatusEl.textContent = `GPU: ${health.gpu.gpu_name} (${health.gpu.selected_compute_type})`;
    } else {
      gpuStatusEl.textContent = 'Runtime connected (CPU fallback)';
    }
  } catch {
    gpuStatusEl.textContent = 'Local runtime offline';
  }

  signLibrary = new SignLibrary('');
  const fbxLoader = new FBXLoader();
  fbxLoader.setPath('/Avatar_Boy_Gun_AetherShadow/');
  fbxLoader.setResourcePath('/Avatar_Boy_Gun_AetherShadow/');

  const [, fbx] = await Promise.all([
    signLibrary.preloadBundle('/signs/bundle.json', '/signs/manifest.json'),
    fbxLoader.loadAsync('Avatar_Boy_Gun_AetherShadow.fbx')
  ]);

  const rawBox = new THREE.Box3().setFromObject(fbx);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  if (rawSize.y > 5) {
    fbx.scale.multiplyScalar(1.72 / rawSize.y);
    fbx.updateMatrixWorld(true);
  }
  const groundedBox = new THREE.Box3().setFromObject(fbx);
  const center = new THREE.Vector3();
  groundedBox.getCenter(center);
  fbx.position.x -= center.x;
  fbx.position.z -= center.z;
  fbx.position.y -= groundedBox.min.y;
  scene.add(fbx);

  buildRigMaps(fbx);
  const protectedBones = [
    HandRig.left.hand,
    HandRig.right.hand,
    ...['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap(f => [...HandRig.left[f], ...HandRig.right[f]])
  ].filter(Boolean);
  correctNonFiniteHelperBoneRotations({ model: fbx, protectedBones });

  signPlayer = new SignAnimationPlayer(fbx, bonesMap, HandRig);
  signScheduler = new SignScheduler(
    signPlayer,
    signLibrary,
    bonesMap,
    () => updateHud(),
    evt => {
      if (evt.type === 'playback_start') advanceGlossCursor(evt.signId || evt.id);
      updateHud();
    }
  );
  signScheduler.setExternalPlaybackRate(userPacing);
  viewerReady = true;
  aetherDot.classList.add('ok');
  loadingEl.classList.add('hidden');
  updateHud();
}

let lastFrameMs = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const deltaMs = Math.min(100, Math.max(1, now - lastFrameMs));
  lastFrameMs = now;
  if (signPlayer) signPlayer.update(deltaMs);
  controls.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

function extractVideoId(raw) {
  const txt = String(raw || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(txt)) return txt;
  try {
    const u = new URL(txt);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1, 12);
    return u.searchParams.get('v') || '';
  } catch {
    return '';
  }
}

function createOrLoadYtPlayer(videoId) {
  return new Promise(resolve => {
    let settled = false;
    const done = p => {
      if (settled) return;
      settled = true;
      resolve(p);
    };
    const mount = () => {
      if (!window.YT?.Player) return false;
      if (ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
        ytPlayer.stopVideo?.();
        ytPlayer.cueVideoById(videoId);
        done(ytPlayer);
        return true;
      }
      ytPlayer = new window.YT.Player('yt-player', {
        videoId,
        playerVars: { autoplay: 0, playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: evt => done(evt.target),
          onStateChange: evt => {
            if (!signScheduler) return;
            if (evt.data === window.YT.PlayerState.PAUSED || evt.data === window.YT.PlayerState.BUFFERING) {
              signScheduler.pause();
            } else if (evt.data === window.YT.PlayerState.PLAYING) {
              signScheduler.resume();
            }
          }
        }
      });
      return true;
    };
    if (!mount()) {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === 'function') prev();
        mount();
      };
      const pollTimer = setInterval(() => {
        if (mount()) clearInterval(pollTimer);
      }, 250);
    }
  });
}

function renderTimeline() {
  cueTimelineEl.innerHTML = '';
  currentCues.forEach((cue, i) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'timeline-row';
    row.dataset.index = String(i);
    row.innerHTML = `<span class="t-time">${formatTime(cue.start)}</span><span>${(cue.source_text || '').replace(/</g, '&lt;')}</span>`;
    row.addEventListener('click', () => {
      if (ytPlayer?.seekTo) {
        ytPlayer.seekTo(cue.start + 0.05, true);
        ytPlayer.playVideo?.();
      }
    });
    cueTimelineEl.appendChild(row);
  });
}

function enqueueCue(cue, idx) {
  if (!signScheduler || !cue) return;
  activeCueIndex = idx;
  activeCueOccCursor = -1;
  cueEnglishEl.textContent = cue.source_text || '';
  const nextCue = currentCues[idx + 1];
  if (nextCue?.source_text) {
    cueNextEl.textContent = `Next (${formatTime(nextCue.start)}): ${nextCue.source_text}`;
    cueNextEl.classList.remove('hidden');
  } else {
    cueNextEl.classList.add('hidden');
  }

  cueGlossEl.innerHTML = '';
  const occurrences = Array.isArray(cue.sign_occurrences) ? cue.sign_occurrences : [];
  occurrences.forEach((occ, k) => {
    const id = String(occ.sign_id || '');
    const signDef = signLibrary?.cache?.get(id);
    const isAsl = Boolean(signDef?.metadata?.language && signDef.metadata.language !== 'ISL');
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `gloss-pill${isAsl ? ' is-asl' : ''}`;
    pill.dataset.sign = id;
    pill.textContent = isAsl ? `${id.toUpperCase()} (${signDef.metadata.language})` : id.toUpperCase();
    pill.title = 'Click to preview this sign on Aether';
    pill.addEventListener('click', () => {
      signScheduler.cancel();
      signScheduler.resume();
      signScheduler.enqueue(id, `preview:${Date.now()}:${k}`, null, null);
    });
    cueGlossEl.appendChild(pill);
  });

  const nmmText = formatNmmLabel(Array.isArray(cue.non_manual_markers) ? cue.non_manual_markers : []);
  if (nmmText) {
    cueNmmEl.textContent = nmmText;
    cueNmmEl.classList.remove('hidden');
    stageGrammarEl.textContent = nmmText;
    stageGrammarEl.classList.remove('hidden');
  } else {
    cueNmmEl.classList.add('hidden');
    stageGrammarEl.classList.add('hidden');
  }

  cueTimelineEl.querySelectorAll('.timeline-row').forEach((row, i) => {
    row.classList.toggle('active', i === idx);
  });

  cueActivationSeq += 1;
  const seq = cueActivationSeq;
  signScheduler.cancel();
  signScheduler.resume();
  occurrences.forEach((occ, k) => {
    signScheduler.enqueue(occ.sign_id, `${currentJobId}:${cue.cue_id}:${seq}:${k}`, cue.cue_id, currentJobId, {
      cueStartSeconds: cue.start,
      cueEndSeconds: cue.end,
      nonManualMarkers: cue.non_manual_markers || [],
      spatialYawDeg: cue.spatial_plan?.yaw_deg || 0
    });
  });
}

setInterval(() => {
  if (!ytPlayer || typeof ytPlayer.getCurrentTime !== 'function' || !currentCues.length || !viewerReady) return;
  const t = Number(ytPlayer.getCurrentTime()) || 0;
  cueTimeEl.textContent = formatTime(t);
  const pState = ytPlayer.getPlayerState?.();
  const isPlaying = pState === window.YT?.PlayerState?.PLAYING;
  if (isPlaying && signScheduler.isPaused) {
    signScheduler.resume();
  }

  if (lastVideoTime >= 0 && Math.abs(t - lastVideoTime) > 1.1) {
    signScheduler.cancel();
    activeCueIndex = -1;
  }
  lastVideoTime = t;

  const idx = currentCues.findIndex(c => t >= c.start && t < c.end);
  if (isPlaying && idx !== -1 && idx !== activeCueIndex) {
    enqueueCue(currentCues[idx], idx);
  }
  if (idx !== -1) {
    const c = currentCues[idx];
    const pct = Math.max(0, Math.min(100, ((t - c.start) / Math.max(0.2, c.end - c.start)) * 100));
    cueProgressFill.style.width = `${pct.toFixed(1)}%`;
  } else {
    cueProgressFill.style.width = '0%';
  }

  if (isPlaying && autoSlowEnabled && typeof ytPlayer.setPlaybackRate === 'function' && typeof ytPlayer.getPlaybackRate === 'function') {
    const st = signScheduler.getState();
    const hasFs = Boolean((st.current && String(st.current).startsWith('fs_')) || (st.queued || []).some(id => String(id).startsWith('fs_')));
    const now = Date.now();
    if (st.estimatedBacklogMs >= 1000 || hasFs || (signScheduler.currentTempo >= 1.25)) slowHoldUntilMs = now + 2200;
    const targetRate = now < slowHoldUntilMs ? 0.6 : 1.0;
    if (Math.abs((ytPlayer.getPlaybackRate() || 1.0) - targetRate) > 0.05) {
      ytPlayer.setPlaybackRate(targetRate);
    }
    const desiredAvatarRate = Number((userPacing * targetRate).toFixed(2));
    if (Math.abs((signScheduler.externalPlaybackRate || 1.0) - desiredAvatarRate) > 0.02) {
      signScheduler.setExternalPlaybackRate(desiredAvatarRate);
      updateHud();
    }
    statVRateEl.textContent = `${(ytPlayer.getPlaybackRate() || 1.0).toFixed(2)}x`;
  }
}, 100);

async function loadVideo(rawInput) {
  const videoId = extractVideoId(rawInput);
  if (!videoId) {
    cueEnglishEl.textContent = 'Please enter a valid YouTube URL or 11-character video ID.';
    return;
  }
  currentVideoId = videoId;
  urlInput.value = `https://www.youtube.com/watch?v=${videoId}`;
  renderSavedVideoChips(videoId);
  btnLoad.disabled = true;
  btnLoad.textContent = 'Translating…';
  jobBadge.textContent = 'PROCESSING';
  jobBadge.classList.remove('ready');
  activeCueIndex = -1;
  lastVideoTime = -1;
  currentCues = [];
  if (signScheduler) {
    signScheduler.cancel();
    signScheduler.resume();
  }
  if (signPlayer?.resetNeutral) signPlayer.resetNeutral();
  stageGrammarEl.classList.add('hidden');
  cueNmmEl.classList.add('hidden');
  fsBannerEl.classList.add('hidden');

  try {
    const ytPromise = createOrLoadYtPlayer(videoId);
    const procRes = await (await fetch('/youtube/process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${videoId}` })
    })).json();
    await ytPromise;
    currentJobId = procRes.job_id;

    let st = procRes;
    let jobState = st.stage || st.state || 'QUEUED';
    for (let i = 0; i < 300; i++) {
      if (jobState === 'READY' || jobState === 'ERROR') break;
      await new Promise(r => setTimeout(r, 400));
      st = await (await fetch(`/youtube/status/${currentJobId}`)).json();
      jobState = st.stage || st.state || 'WORKING';
      jobBadge.textContent = `${jobState} ${Math.round((st.progress || 0) * 100)}%`;
    }
    if (jobState === 'ERROR') throw new Error(st.error || 'Translation failed');

    const resData = await (await fetch(`/youtube/result/${currentJobId}`)).json();
    const manifest = await window.ISLYouTubeCueManifest.buildYoutubeCueManifest(currentJobId, resData.result);
    currentCues = manifest.cues || [];
    saveCustomVideo(videoId, resData.result?.metadata?.title);
    renderTimeline();
    jobBadge.textContent = `READY · ${currentCues.length} CUES`;
    jobBadge.classList.add('ready');
    cueEnglishEl.textContent = `Ready: ${resData.result?.metadata?.title || videoId}. Press Play on the video!`;
    cueNextEl.classList.add('hidden');
    cueGlossEl.innerHTML = '';
    updateHud();
  } catch (err) {
    jobBadge.textContent = 'ERROR';
    cueEnglishEl.textContent = `Error: ${err.message}`;
  } finally {
    btnLoad.disabled = false;
    btnLoad.textContent = 'Load & Translate';
  }
}

function jumpCue(delta) {
  if (!currentCues.length || !ytPlayer?.seekTo) return;
  const targetIdx = Math.max(0, Math.min(currentCues.length - 1, (activeCueIndex < 0 ? 0 : activeCueIndex) + delta));
  ytPlayer.seekTo(currentCues[targetIdx].start + 0.05, true);
  ytPlayer.playVideo?.();
}

document.getElementById('video-form').addEventListener('submit', e => {
  e.preventDefault();
  loadVideo(urlInput.value);
});

document.getElementById('btn-prev-cue').addEventListener('click', () => jumpCue(-1));
document.getElementById('btn-next-cue').addEventListener('click', () => jumpCue(1));
document.getElementById('btn-replay-cue').addEventListener('click', () => {
  if (activeCueIndex >= 0 && currentCues[activeCueIndex]) {
    signScheduler?.cancel();
    signScheduler?.resume();
    enqueueCue(currentCues[activeCueIndex], activeCueIndex);
  }
});

document.getElementById('btn-toggle-timeline').addEventListener('click', () => {
  cueTimelineEl.classList.toggle('hidden');
});

const btnSwap = document.getElementById('btn-swap-sides');
const btnStageWidth = document.getElementById('btn-stage-width');
const btnHalf = document.getElementById('btn-view-half');
const btnFull = document.getElementById('btn-view-full');
const btnBackdrop = document.getElementById('btn-backdrop');
const btnPacing = document.getElementById('btn-pacing');
const btnAutoSlow = document.getElementById('btn-auto-slow');

btnSwap.addEventListener('click', () => {
  workspaceEl.classList.toggle('swapped');
  btnSwap.classList.toggle('active', workspaceEl.classList.contains('swapped'));
  resizeRenderer();
});

const stageSizes = [
  { key: 'balanced', label: '460px' },
  { key: 'focus', label: '540px' },
  { key: 'compact', label: '380px' }
];
btnStageWidth.addEventListener('click', () => {
  const idx = stageSizes.findIndex(s => s.key === stageSizeMode);
  const next = stageSizes[(idx + 1) % stageSizes.length];
  stageSizeMode = next.key;
  workspaceEl.dataset.stageSize = stageSizeMode;
  btnStageWidth.textContent = next.label;
  resizeRenderer();
});

function setViewMode(mode) {
  currentViewMode = mode === 'full' ? 'full' : 'half';
  btnHalf.classList.toggle('active', currentViewMode === 'half');
  btnFull.classList.toggle('active', currentViewMode === 'full');
  setAvatarCameraView(camera, controls, currentViewMode);
  updateHud();
}

btnHalf.addEventListener('click', () => setViewMode('half'));
btnFull.addEventListener('click', () => setViewMode('full'));

const backdrops = ['dark', 'slate', 'warm'];
btnBackdrop.addEventListener('click', () => {
  backdropMode = backdrops[(backdrops.indexOf(backdropMode) + 1) % backdrops.length];
  stageEl.dataset.backdrop = backdropMode;
  btnBackdrop.textContent = backdropMode[0].toUpperCase() + backdropMode.slice(1);
});

const pacings = [0.8, 1.0, 1.2];
btnPacing.addEventListener('click', () => {
  userPacing = pacings[(pacings.indexOf(userPacing) + 1) % pacings.length];
  btnPacing.textContent = `${userPacing.toFixed(1)}x`;
  signScheduler?.setExternalPlaybackRate(userPacing);
  updateHud();
});

btnAutoSlow.addEventListener('click', () => {
  autoSlowEnabled = !autoSlowEnabled;
  btnAutoSlow.classList.toggle('active', autoSlowEnabled);
  if (!autoSlowEnabled) {
    if (ytPlayer?.setPlaybackRate) ytPlayer.setPlaybackRate(1.0);
    signScheduler?.setExternalPlaybackRate(userPacing);
    updateHud();
  }
});

window.addEventListener('keydown', e => {
  if (document.activeElement === urlInput) return;
  if (e.key === 'r' || e.key === 'R') {
    document.getElementById('btn-replay-cue').click();
  } else if (e.key === 'ArrowLeft') {
    jumpCue(-1);
  } else if (e.key === 'ArrowRight') {
    jumpCue(1);
  }
});

window.AetherWeb = {
  probeRig: () => {
    if (!signPlayer || !bonesMap.size) return null;
    signScheduler?.cancel();
    signPlayer.stop();
    const pos = name => {
      const b = bonesMap.get(name);
      if (!b) return null;
      const v = new THREE.Vector3();
      b.getWorldPosition(v);
      return [Number(v.x.toFixed(3)), Number(v.y.toFixed(3)), Number(v.z.toFixed(3))];
    };
    const testBone = (bName, dx, dy, dz, probeName) => {
      const b = bonesMap.get(bName);
      const rest = signPlayer.restRotations.get(bName);
      if (!b || !rest) return null;
      b.rotation.set(rest.x + THREE.MathUtils.degToRad(dx), rest.y + THREE.MathUtils.degToRad(dy), rest.z + THREE.MathUtils.degToRad(dz));
      signPlayer.avatarModel.updateMatrixWorld(true);
      const out = pos(probeName);
      b.rotation.copy(rest);
      signPlayer.avatarModel.updateMatrixWorld(true);
      return out;
    };
    const testPair = (rUa, rFa, lUa, lFa) => {
      const apply = (n, r) => {
        const b = bonesMap.get(n);
        const rest = signPlayer.restRotations.get(n);
        if (b && rest) b.rotation.set(rest.x + THREE.MathUtils.degToRad(r[0]), rest.y + THREE.MathUtils.degToRad(r[1]), rest.z + THREE.MathUtils.degToRad(r[2]));
      };
      apply('Bip001_R_UpperArm', rUa); apply('Bip001_R_Forearm', rFa);
      apply('Bip001_L_UpperArm', lUa); apply('Bip001_L_Forearm', lFa);
      signPlayer.avatarModel.updateMatrixWorld(true);
      const out = { rHand: pos('Bip001_R_Hand'), lHand: pos('Bip001_L_Hand') };
      for (const n of ['Bip001_R_UpperArm','Bip001_R_Forearm','Bip001_L_UpperArm','Bip001_L_Forearm']) {
        const b = bonesMap.get(n); const rest = signPlayer.restRotations.get(n);
        if (b && rest) b.rotation.copy(rest);
      }
      signPlayer.avatarModel.updateMatrixWorld(true);
      return out;
    };
    signPlayer.avatarModel.updateMatrixWorld(true);
    return {
      l_negZ: testPair([-26, -21, -84], [0, -25, -66], [-18, 18, -75], [0, 24, -66]),
      l_negZ_negY: testPair([-26, -21, -84], [0, -25, -66], [-18, -18, -75], [0, -24, -66]),
      l_xPos_negZ: testPair([-26, -21, -84], [0, -25, -66], [20, 18, -65], [0, 24, -66]),
      l_xPos_posZ: testPair([-26, -21, -84], [0, -25, -66], [20, 18, 65], [0, 24, 66])
    };
  },
  evalPose: (bonesSpec = {}, fingerCurls = null) => {
    if (!signPlayer || !bonesMap.size) return null;
    signScheduler?.cancel();
    signPlayer.stop();
    const touched = [];
    for (const [bName, rotDeg] of Object.entries(bonesSpec)) {
      const b = bonesMap.get(bName);
      const rest = signPlayer.restRotations.get(bName);
      if (b && rest && Array.isArray(rotDeg) && rotDeg.length >= 3) {
        b.rotation.set(
          rest.x + THREE.MathUtils.degToRad(rotDeg[0]),
          rest.y + THREE.MathUtils.degToRad(rotDeg[1]),
          rest.z + THREE.MathUtils.degToRad(rotDeg[2])
        );
        touched.push(bName);
      }
    }
    if (fingerCurls && typeof signPlayer._applyFingerCurls === 'function') {
      signPlayer._applyFingerCurls(fingerCurls, 1, touched);
    }
    signPlayer.avatarModel.updateMatrixWorld(true);
    const pos = name => {
      const b = bonesMap.get(name);
      if (!b) return null;
      const v = new THREE.Vector3();
      b.getWorldPosition(v);
      return [Number(v.x.toFixed(3)), Number(v.y.toFixed(3)), Number(v.z.toFixed(3))];
    };
    const out = {
      head: pos('Bip001_Head'),
      chest: pos('Bip001_Spine1'),
      rHand: pos('Bip001_R_Hand'),
      lHand: pos('Bip001_L_Hand'),
      rIdxTip: pos('Bip001_R_Finger12'),
      lIdxTip: pos('Bip001_L_Finger12')
    };
    for (const [bName, rest] of signPlayer.restRotations.entries()) {
      const b = bonesMap.get(bName);
      if (b) b.rotation.copy(rest);
    }
    signPlayer.avatarModel.updateMatrixWorld(true);
    return out;
  },
  getStats: () => {
    const rArm = bonesMap.get('Bip001_R_UpperArm')?.rotation;
    return {
      viewerReady,
      videoId: currentVideoId,
      signsLoaded: signLibrary?.cache?.size || 0,
      bonesCount: bonesMap.size,
      cuesCount: currentCues.length,
      currentSign: signScheduler?.getState()?.current || null,
      queuedCount: signScheduler?.queue?.length || 0,
      playerPlaying: Boolean(signPlayer?.isPlaying),
      playerTimeMs: Number((signPlayer?.currentTimeMs || 0).toFixed(1)),
      rArmRot: rArm ? [Number(rArm.x.toFixed(2)), Number(rArm.y.toFixed(2)), Number(rArm.z.toFixed(2))] : null,
      hud: hudEl.textContent,
      fsBanner: fsBannerEl.classList.contains('hidden') ? '' : fsBannerEl.textContent,
      nmmBanner: stageGrammarEl.classList.contains('hidden') ? '' : stageGrammarEl.textContent,
      videoTime: ytPlayer?.getCurrentTime ? Number(ytPlayer.getCurrentTime().toFixed(1)) : 0,
      videoRate: ytPlayer?.getPlaybackRate ? ytPlayer.getPlaybackRate() : 1
    };
  },
  loadVideo,
  setViewMode,
  jumpCue,
  seekAndPlay: sec => {
    if (ytPlayer) {
      ytPlayer.mute?.();
      ytPlayer.seekTo?.(sec, true);
      ytPlayer.playVideo?.();
      setTimeout(() => ytPlayer?.playVideo?.(), 300);
    }
  }
};

renderSavedVideoChips('sCiG6rlk2Bc');
initAether()
  .then(() => loadVideo('sCiG6rlk2Bc'))
  .catch(err => {
    const message = err?.message || String(err || 'Unknown Aether initialization error');
    loadingEl.textContent = `Aether failed to initialize: ${message}`;
    loadingEl.classList.remove('hidden');
    aetherDot.classList.remove('ok');
    hudEl.textContent = 'Aether initialization failed';
    console.error('[Aether] initialization failed', err);
  });
