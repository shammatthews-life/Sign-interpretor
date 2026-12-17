# Aether ISL Studio — Complete Web & Translation Architecture Reference

> **Scope & Truthfulness Notice:** Every file path, symbol name, HTTP route, JSON schema, bone axis convention, and command documented in this manual is derived directly from the live repository at `d:\sign interpretor`. Human Deaf/ISL linguistic validation remains `PENDING_DEAF_COMMUNITY_REVIEW` until certified by qualified Deaf / ISL signers.

---

## Table of Contents

1. [System Overview & End-to-End Execution Architecture](#1-system-overview--end-to-end-execution-architecture)
2. [Complete Startup, Launch & Verification Guide](#2-complete-startup-launch--verification-guide)
3. [Exact File Address, URL & Port Map](#3-exact-file-address-url--port-map)
4. [Backend HTTP Server (`tools/run_avatar_viewer.py`)](#4-backend-http-server-toolsrun_avatar_viewerpy)
5. [GPU Execution & Whisper ASR Engine (`tools/asr/`)](#5-gpu-execution--whisper-asr-engine-toolsasr)
6. [YouTube Audio Ingestion & Caching Pipeline (`tools/youtube_pipeline/youtube_ingest.py`)](#6-youtube-audio-ingestion--caching-pipeline-toolsyoutube_pipelineyoutube_ingestpy)
7. [Transcript Coalescing & Segment Bridge (`tools/youtube_pipeline/translate_segments.mjs`)](#7-transcript-coalescing--segment-bridge-toolsyoutube_pipelinetranslate_segmentsmjs)
8. [English-to-ISL Translation Engine (`tools/avatar_viewer/EnglishToISLTranslator.js`)](#8-english-to-isl-translation-engine-toolsavatar_viewerenglishtoisltranslatorjs)
9. [Timestamped Cue Manifest & SHA-256 Alignment (`extension/shared/youtube-cue-manifest.js`)](#9-timestamped-cue-manifest--sha-256-alignment-extensionsharedyoutube-cue-manifestjs)
10. [Web Studio Frontend Layout & Styling (`web/index.html`, `web/styles.css`)](#10-web-studio-frontend-layout--styling-webindexhtml-webstylescss)
11. [Web Studio Runtime Controller (`web/app.js`)](#11-web-studio-runtime-controller-webappjs)
12. [3D Sign Library & Fingerspelling Composition (`extension/viewer/engine/SignLibrary.js`)](#12-3d-sign-library--fingerspelling-composition-extensionviewerenginesignlibraryjs)
13. [Real-Time Sign Scheduler & Pacing Math (`extension/viewer/engine/SignScheduler.js`)](#13-real-time-sign-scheduler--pacing-math-extensionviewerenginesignschedulerjs)
14. [3D Skeleton, Forward Kinematics & Animation Player (`extension/viewer/engine/SignAnimationPlayer.js`)](#14-3d-skeleton-forward-kinematics--animation-player-extensionviewerenginesignanimationplayerjs)
15. [Sign JSON Schema 2.0.0 & 774-Sign Inventory (`signs/`)](#15-sign-json-schema-200--774-sign-inventory-signs)
16. [Testing, Quality Assurance, Extension Coexistence & Troubleshooting](#16-testing-quality-assurance-extension-coexistence--troubleshooting)

---

## 1. System Overview & End-to-End Execution Architecture

Aether ISL Studio (`web/`) is a split-screen, Deaf-first web application that pairs an embedded YouTube IFrame video player on one side with a real-time 3D Indian Sign Language (ISL) signing avatar (`Avatar_Boy_Gun_AetherShadow.fbx`, 243 bones) rendered in WebGL via Three.js on the other side.

### 1.1 Why a Single Local Loopback Server Powers Everything

The web application cannot run by opening `web/index.html` directly via `file://`. Chrome enforces strict Cross-Origin Resource Sharing (CORS) and ES-module restrictions on `file://` URLs, which would block:
1. ES module imports (`/extension/vendor/three/three.module.min.js`, `SignLibrary.js`, `SignScheduler.js`, `SignAnimationPlayer.js`).
2. Binary `FBXLoader` requests for `/Avatar_Boy_Gun_AetherShadow.fbx` and its PNG textures.
3. Dynamic `fetch()` requests for `/signs/bundle.json`, `/signs/manifest.json`, and `/signs/*.json`.
4. REST API calls to `/health`, `/youtube/process`, `/youtube/status/<job_id>`, `/youtube/result/<job_id>`, and `/asr/*`.

Therefore, **one Python HTTP + GPU ASR server** (`tools/run_avatar_viewer.py`) binds strictly to `127.0.0.1:8000` (loopback only) and serves both:
- Static frontend files (`web/`, `extension/`, `Avatar_Boy_Gun_AetherShadow/`, `signs/`)
- Dynamic backend APIs (GPU Whisper ASR, `yt-dlp` audio ingestion, Node.js ISL translation, and sign bundle aggregation).

### 1.2 High-Level End-to-End Data Flow

```text
+-----------------------------------------------------------------------------------+
| 1. USER ACTION IN CHROME (http://127.0.0.1:8000/web/index.html)                   |
|    Clicks preset chip (sCiG6rlk2Bc / y8tFSuOMAqQ / B-zN3MbwFTg) or enters URL     |
+-----------------------------------------------------------------------------------+
                                        |
         +------------------------------+------------------------------+
         | (Parallel A: YouTube IFrame)                                | (Parallel B: Backend Pipeline)
         v                                                             v
+----------------------------------------+      +--------------------------------------------+
| web/app.js: createOrLoadYtPlayer()     |      | POST http://127.0.0.1:8000/youtube/process |
| - Stops previous video (stopVideo)     |      | -> YouTubeJobManager.submit_job(url)       |
| - Cues new videoId (cueVideoById)      |      | -> Returns { job_id, state: "QUEUED" }     |
| - Never auto-plays before ready        |      +--------------------------------------------+
+----------------------------------------+                             |
                                                                       v
                                                +--------------------------------------------+
                                                | tools/youtube_pipeline/youtube_ingest.py   |
                                                | 1. validate_youtube_url() -> 11-char ID    |
                                                | 2. yt-dlp -> audio-only stream             |
                                                | 3. ffmpeg -> mono 16 kHz PCM WAV           |
                                                | 4. faster-whisper (CUDA float16 GPU)       |
                                                |    -> timestamped transcript segments      |
                                                +--------------------------------------------+
                                                                       |
                                                                       v
                                                +--------------------------------------------+
                                                | Node.js Translation Subprocess             |
                                                | tools/youtube_pipeline/translate_segments.mjs
                                                | 1. coalesceIncompleteSegments()            |
                                                | 2. EnglishToISLTranslator.translate()      |
                                                |    - SemanticUnderstandingEngine.js        |
                                                |    - Lexicon/Lemma & G2/G3 ISL grammar     |
                                                |    - NMM markers + spatial_plan            |
                                                |    - SIGN_AVAILABILITY + fs_<word> gate    |
                                                +--------------------------------------------+
                                                                       |
                                                                       v
+----------------------------------------+      +--------------------------------------------+
| web/app.js polls GET /youtube/status   | <--- | Durable Result JSON cached by SHA-256      |
| -> Fetches GET /youtube/result/<jobId> |      | translation_implementation_hash()          |
+----------------------------------------+      +--------------------------------------------+
         |
         v
+-----------------------------------------------------------------------------------+
| 2. FRONTEND CUE MANIFEST & 3D ASSET PRELOAD                                       |
| - ISLYouTubeCueManifest.buildYoutubeCueManifest(jobId, result)                    |
|   * Verifies SHA-256 transcript identity & monotonic non-overlapping timestamps   |
|   * Produces timed cues[] with tokens[], non_manual_markers[], spatial_plan       |
| - SignLibrary.preloadBundle('/signs/bundle.json', '/signs/manifest.json')         |
|   * Caches 748 top-level signs + 26 alphabet signs (774 total) in RAM             |
+-----------------------------------------------------------------------------------+
         |
         v
+-----------------------------------------------------------------------------------+
| 3. REAL-TIME PLAYBACK & DEAF-UX SYNCHRONIZATION LOOP (100 ms + requestAnimationFrame)
| - User presses Play -> YT.PlayerState.PLAYING                                     |
| - 100 ms clock matches currentTime against cues[idx] (start <= t < end)           |
| - enqueueCue(cue, idx) -> SignScheduler.cancel() -> SignScheduler.enqueue(...)    |
| - Auto 0.6x controller slows BOTH YouTube video (0.6x) AND avatar (userPacing*0.6)|
|   whenever backlog >= 1000 ms, fingerspelling (fs_*) is active, or tempo >= 1.25  |
| - SignAnimationPlayer.update(deltaMs) interpolates keyframes + finger_curls +     |
|   200 ms entry co-articulation blend + NMM head/spine actuation on 243 FBX bones  |
| - Three.js WebGLRenderer draws 60 FPS frame to #aether-canvas                     |
+-----------------------------------------------------------------------------------+
```

### 1.3 Core Architectural Principles

1. **Zero Silent Fabrication:** Unknown or unauthored concepts are never silently replaced with random gestures. Unknown words fall back cleanly to ISL two-handed fingerspelling (`fs_<word>`) synthesized from `signs/alphabet/*.json`, while explicitly flagged unavailable concepts remain visible in diagnostics.
2. **Co-Articulated 3D Motion:** Consecutive signs inside a cue blend smoothly over `200 ms` from the ending bone rotations of the previous sign (`entryFromPose`) rather than snapping to zero between every word.
3. **Synchronized Video + Avatar Pacing:** Slowing down only the video while letting the avatar run at `2.20x` hurts Deaf comprehension. In `web/app.js`, `Auto 0.6x` scales both `ytPlayer.setPlaybackRate(0.6)` and `signScheduler.setExternalPlaybackRate(userPacing * 0.6)` in lockstep so dense cues remain readable (`<= 1.32x`).
4. **Shared Engine Between Web Studio and Chrome Extension:** `web/app.js` imports the exact same `SignLibrary`, `SignScheduler`, `SignAnimationPlayer`, `AvatarCameraView`, `NonFiniteHelperBoneCorrection`, and `ISLYouTubeCueManifest` modules used by `extension/`, guaranteeing parity between the split-screen studio and the YouTube overlay extension.
5. **Loopback Security & Extension Isolation:** The server binds only to `127.0.0.1`, blocks hidden/internal directories (`BLOCKED_PATH_PARTS`), validates `Host` and `Origin` headers, and disables extension injection on `/web/*` via `exclude_matches` in `extension/manifest.json`.

---

## 2. Complete Startup, Launch & Verification Guide

### 2.1 Environment Prerequisites

- **OS:** Windows (verified on Windows with PowerShell).
- **Python Virtual Environment:** `d:\sign interpretor\.venv\Scripts\python.exe` with `faster-whisper`, `ctranslate2`, `yt-dlp`, `numpy`, and `imageio-ffmpeg` installed.
- **GPU Hardware:** NVIDIA GeForce RTX 4050 Laptop GPU (CUDA 12 `cublas64_12.dll` + `nvidia-smi` for `float16` Whisper inference).
- **Node.js:** Node.js v24+ (for `EnglishToISLTranslator.js` subprocess, manifest validation, 3D FK audits, and `node --test` unit suites).
- **Browser:** Google Chrome (or repo-bundled Chrome 158 at `runtime/browsers/chrome/win64-158.0.8127.88/chrome-win64/chrome.exe` for automated verification).

### 2.2 Mode A — Starting the Web Studio Alone

Run one command from the repository root:

```powershell
cd "d:\sign interpretor"
.venv\Scripts\python.exe -u tools\run_avatar_viewer.py --port 8000 --no-browser
```

Then open Chrome and navigate to:

```text
http://127.0.0.1:8000/web/index.html
```

**Startup sequence inside Chrome:**
1. `web/app.js` calls `GET /health` to verify the GPU runtime and updates `#gpu-dot` / `#gpu-status` (e.g., `GPU: NVIDIA GeForce RTX 4050 Laptop GPU (float16)`).
2. `initAether()` loads `/Avatar_Boy_Gun_AetherShadow.fbx` via `FBXLoader`, builds the 243-bone `bonesMap`, preloads all bundled signs via `SignLibrary.preloadBundle()`, and instantiates `SignAnimationPlayer` and `SignScheduler`.
3. Once `viewerReady` becomes `true`, `loadVideo('sCiG6rlk2Bc')` starts automatically, mounting the YouTube IFrame player (`cueVideoById`) and submitting `/youtube/process` in parallel.

### 2.3 Mode B — Starting Web Studio + Chrome Extension Together

If you also want the unpacked Chrome extension (`d:\sign interpretor\extension`) active on regular `youtube.com` tabs while using Web Studio on `http://127.0.0.1:8000/web/index.html`, pass `--extension-id`:

```powershell
cd "d:\sign interpretor"
.venv\Scripts\python.exe -u tools\run_avatar_viewer.py --port 8000 --no-browser --extension-id pdabldggmjpcildkjlpcfmgdemecpaha
```

**Why only one server must run:** Both `web/` and `extension/` share port `8000`, the loaded GPU Whisper model, `/youtube/*` job cache, and `signs/`. Starting a second server on port `8000` will fail with a socket bind `RuntimeError`.

**Why they do not collide in Chrome:** `extension/manifest.json` excludes `/web/*` from content-script injection:
- `http://localhost/web/*`
- `http://127.0.0.1/web/*`
- `http://localhost/*/web/*`
- `http://127.0.0.1/*/web/*`

### 2.4 Mode C — Standalone Avatar Inspection Viewer (`tools/avatar_viewer/index.html`)

If you run `tools/run_avatar_viewer.py` **without** `--no-browser`, it opens the standalone inspection viewer at:

```text
http://localhost:8000/tools/avatar_viewer/index.html
```

Note that `GET /` on `127.0.0.1:8000` returns HTTP `302` redirecting to `/tools/avatar_viewer/index.html`. Always use `/web/index.html` for the full Deaf-first split-screen YouTube + Aether studio.

### 2.5 CLI Options of `tools/run_avatar_viewer.py`

| Flag | Default | Validation Rule | Purpose |
|---|---|---|---|
| `--port` | `8000` | Integer `1..65535` | TCP loopback port (`127.0.0.1:<port>`) |
| `--no-browser` | `False` | Boolean flag | Suppresses automatic `webbrowser.open()` launch |
| `--extension-id` | `os.environ["SIGN_ALLOWED_EXTENSION_ID"]` or `""` | Exact 32 lowercase `[a-p]{32}` Chrome extension ID | Authorizes `chrome-extension://<id>` CORS `Origin` for extension API calls |

### 2.6 Health Check & Verification Commands

| Check | Command / URL | Expected Result |
|---|---|---|
| Server & GPU Health | `http://127.0.0.1:8000/health` | JSON with `"ok": true`, `"gpu": { "available": true, ... }` |
| Sign Schema & Manifest Sync | `npm.cmd run validate:signs` | `Total Valid Signs: 748`, updates `signs/manifest.json` |
| H46 Spatial & Uniqueness Audit | `node tools/test_h46_comprehension_and_spatial_audit.mjs` | `5/5 passed`, `0 exact rotation-duplicate groups` |
| Full Unit & Integration Suite | `npm.cmd test` | `115/115` tests passed (`0` failed, `0` skipped) |
| Full 3D Forward-Kinematics Audit | `node tools/audit_all_767_fk.mjs` | `total: 774`, `issueCount: 0` (0 behind/below/torso collisions) |
| Live Chrome 158 Split-Screen E2E | `node tools/verify_web_app.mjs` | `extensionOverlayPresent: false`, `consoleErrors: []`, 3 preset videos verified |

---

## 3. Exact File Address, URL & Port Map

Every resource in the web application maps deterministically between a **HTTP URL** on `127.0.0.1:8000` and a **disk path** under `d:\sign interpretor\`.

### 3.1 Static Frontend & Asset Address Map

| HTTP URL (`http://127.0.0.1:8000...`) | Local Filesystem Path | Purpose | Cache-Control |
|---|---|---|---|
| `/web/index.html` | `d:\sign interpretor\web\index.html` | Main split-screen HTML shell | `no-cache` |
| `/web/styles.css` | `d:\sign interpretor\web\styles.css` | Dark Deaf-UX split-screen CSS | `no-cache` |
| `/web/app.js` | `d:\sign interpretor\web\app.js` | Web Studio controller ES module | `no-cache` |
| `/extension/shared/youtube-cue-manifest.js` | `d:\sign interpretor\extension\shared\youtube-cue-manifest.js` | UMD cue manifest builder & SHA-256 validator | `no-cache` |
| `/extension/vendor/three/three.module.min.js` | `d:\sign interpretor\extension\vendor\three\three.module.min.js` | Bundled Three.js core ES module | `no-cache` |
| `/extension/vendor/three/addons/controls/OrbitControls.js` | `d:\sign interpretor\extension\vendor\three\addons\controls\OrbitControls.js` | Camera orbit/pan/zoom controller | `no-cache` |
| `/extension/vendor/three/addons/loaders/FBXLoader.js` | `d:\sign interpretor\extension\vendor\three\addons\loaders\FBXLoader.js` | Binary FBX model & skeleton parser | `no-cache` |
| `/extension/viewer/engine/SignLibrary.js` | `d:\sign interpretor\extension\viewer\engine\SignLibrary.js` | Sign loader, validator, fingerspeller | `no-cache` |
| `/extension/viewer/engine/SignScheduler.js` | `d:\sign interpretor\extension\viewer\engine\SignScheduler.js` | Queue, tempo scaler, lifecycle emitter | `no-cache` |
| `/extension/viewer/engine/SignAnimationPlayer.js` | `d:\sign interpretor\extension\viewer\engine\SignAnimationPlayer.js` | Keyframe & NMM 3D skeleton animator | `no-cache` |
| `/extension/viewer/engine/AvatarCameraView.mjs` | `d:\sign interpretor\extension\viewer\engine\AvatarCameraView.mjs` | `half` vs `full` body camera framing | `no-cache` |
| `/extension/viewer/engine/NonFiniteHelperBoneCorrection.mjs` | `d:\sign interpretor\extension\viewer\engine\NonFiniteHelperBoneCorrection.mjs` | Sanitizes NaN/Inf FBX helper bone transforms | `no-cache` |
| `/extension/viewer/engine/ISLFingerspelling.js` | `d:\sign interpretor\extension\viewer\engine\ISLFingerspelling.js` | Composes `fs_<word>` multi-letter signs | `no-cache` |
| `/Avatar_Boy_Gun_AetherShadow.fbx` | `d:\sign interpretor\Avatar_Boy_Gun_AetherShadow.fbx` | 3D Aether rigged FBX mesh (`243` bones) | `no-cache` |
| `/Avatar_Boy_Gun_AetherShadow/*` | `d:\sign interpretor\Avatar_Boy_Gun_AetherShadow\*` | Avatar FBX textures (`.png`/`.jpg`/`.webp`) | `public, max-age=3600` |
| `/signs/<sign_id>.json` | `d:\sign interpretor\signs\<sign_id>.json` | Individual lexical sign motion JSON (`748` files) | `no-cache` |
| `/signs/alphabet/<letter>.json` | `d:\sign interpretor\signs\alphabet\<letter>.json` | 26 ISL alphabet handshapes (`a.json`–`z.json`) | `no-cache` |
| `/signs/manifest.json` | `d:\sign interpretor\signs\manifest.json` | Manifest index of valid playable signs | `no-cache` |

### 3.2 Dynamic Backend API Endpoints

| Method & URL | Handler Source | Request Payload | Response Payload | Cache-Control |
|---|---|---|---|---|
| `GET /` | `run_avatar_viewer.py` | None | `302` redirect to `/tools/avatar_viewer/index.html` | `no-cache` |
| `GET /health` | `run_avatar_viewer.py` | None | `{ ok, pid, port, uptime_seconds, asr, gpu }` | `no-store` |
| `GET /signs/bundle.json` | `run_avatar_viewer.py` | None | `{ schema_version: "2.0.0", count, signs: { ... } }` | `no-store` |
| `POST /youtube/process` | `run_avatar_viewer.py` -> `YOUTUBE_JOBS` | `{ "url": "https://www.youtube.com/watch?v=..." }` | `202` `{ job_id, state: "QUEUED" }` | `no-store` |
| `GET /youtube/status/<job_id>` | `run_avatar_viewer.py` -> `YOUTUBE_JOBS` | None | `{ job_id, video_id, url, stage, progress, error, title }` | `no-store` |
| `GET /youtube/result/<job_id>` | `run_avatar_viewer.py` -> `YOUTUBE_JOBS` | None | `200` `{ job_id, state: "READY", result }` (or `409`/`404`) | `no-store` |
| `GET /asr/status` | `run_avatar_viewer.py` -> `ASR_SERVICE` | None | Live ASR session metrics & execution mode | `no-store` |
| `POST /asr/start` | `run_avatar_viewer.py` -> `ASR_SERVICE` | `{ model, execution_mode, device_index, session_id, ... }` | ASR startup confirmation & device info | `no-store` |
| `POST /asr/chunk` | `run_avatar_viewer.py` -> `ASR_SERVICE` | Base64 PCM chunk (up to ~2.67 MB JSON) | Partial/final transcript deltas | `no-store` |
| `POST /asr/<control>` | `run_avatar_viewer.py` -> `ASR_SERVICE` | `{ session_id }` | Pause/resume/flush/stop state | `no-store` |
| `POST /save_sign` | `run_avatar_viewer.py` | Schema `2.0.0` sign JSON (`X-Overwrite-Sign: true` optional) | `200` `Saved <sign_id>.json` (or `409` if exists) | `no-store` |
| `POST /report_diagnostics` | `run_avatar_viewer.py` | Diagnostic text/JSON up to 1 MB | `200 OK`, writes `tools/avatar_viewer/diagnostics_result.txt` | `no-store` |

### 3.3 Blocked Filesystem Prefixes (`BLOCKED_PATH_PARTS`)

To prevent accidental exposure of local credentials, Python virtual environments, cached media, git metadata, or test outputs over HTTP, `QuietSimpleHTTPRequestHandler.translate_path()` rejects any URL containing:
- Backslashes (`\`)
- Dot-segments (`.`, `..`) or any dot-prefixed segment (`.env`, `.git`, `.venv`, etc.)
- Any path part matching (case-insensitive): `.git`, `.venv`, `backup`, `data`, `runtime`, `artifacts`, `node_modules`, `__pycache__`.

Any matching request resolves to a non-existent `.blocked-resource-404` path and returns HTTP `404`. Directory listings are also disabled (`list_directory()` always returns `404`).

---

## 4. Backend HTTP Server (`tools/run_avatar_viewer.py`)

`tools/run_avatar_viewer.py` (533 lines) is the single Python entry point that hosts the web application, static assets, sign bundle API, GPU diagnostics, YouTube job API, and live ASR bridge.

### 4.1 Server Initialization & Threading Model

- **`ViewerHTTPServer(socketserver.ThreadingTCPServer)`:** Uses `daemon_threads = True` so concurrent requests (e.g., browser preloading FBX + fetching `/youtube/status/<job_id>` + checking `/health`) do not block each other, and threads terminate cleanly on Ctrl+C.
- **Loopback Binding:** Binds strictly to `("127.0.0.1", port)`. It never binds to `0.0.0.0`.
- **Process-Wide Singletons:**
  - `ASR_SERVICE = LocalASRService()` — manages live Whisper streaming sessions.
  - `YOUTUBE_JOBS = YouTubeJobManager()` — manages background YouTube audio download, Whisper batch transcription, and Node.js ISL translation jobs.
  - `gpu_runtime_health()` — `@lru_cache(maxsize=1)` wrapper calling `verify_nvidia_cuda()` from `tools/asr/gpu_execution.py`.

### 4.2 Host, Origin & Private-Network Access Security

Every HTTP request passes through strict local-origin checks:

1. **`_request_host_is_local()`:** Parses the `Host` header as `//{host_header}` and accepts **only** `localhost:<port>` or `127.0.0.1:<port>` with no username, password, path, query, or fragment. Non-matching `Host` headers receive `403 Request host is not allowed.` (prevents DNS rebinding attacks).
2. **`_origin_is_allowed()`:** Used on `POST`, `OPTIONS`, and CORS JSON responses:
   - Requires `_request_host_is_local()` to pass.
   - If `Origin` is absent (`None`, e.g., same-origin navigation or local `curl`/Node `fetch`), returns `True`.
   - If `Origin` matches `chrome-extension://[a-p]{32}`, accepts **only** if it exactly equals `chrome-extension://${SIGN_ALLOWED_EXTENSION_ID}` (passed via `--extension-id`).
   - Otherwise, parses `Origin` and accepts only `http://localhost:<port>` or `http://127.0.0.1:<port>`.
3. **`Access-Control-Allow-Private-Network`:** In `end_headers()` and `do_OPTIONS()`, handles Chrome Private Network Access preflights (`https://www.youtube.com` -> `127.0.0.1:8000`) for `GET, HEAD, OPTIONS` when `Access-Control-Request-Private-Network: true` is present.

### 4.3 Dynamic Sign Bundle Endpoint (`GET /signs/bundle.json`)

Instead of forcing the browser to make 748 separate HTTP `GET /signs/<id>.json` calls on every page load:
1. `GET /signs/bundle.json` scans `PROJECT_ROOT / "signs"` for all `*.json` files (excluding `manifest.json`).
2. Reads and parses each JSON file, indexing it by `data["sign_id"]`.
3. Returns `{ "schema_version": "2.0.0", "count": <N>, "signs": { ... } }` with `Cache-Control: no-store` so newly authored or updated signs take effect immediately on page reload.

### 4.4 Atomic Sign Authoring (`POST /save_sign`)

Used by authoring/diagnostic tooling to save or update signs safely:
- `validate_sign_definition(payload)` enforces:
  - Exact top-level keys: `{"schema_version", "sign_id", "metadata", "motion"}`.
  - `schema_version == "2.0.0"`.
  - `sign_id` matches `^[a-z0-9_]{1,96}$`.
  - `metadata.display_name` and `metadata.gloss` are non-empty strings (`<= 200` chars) and `metadata.source` is a dict.
  - `motion.status == "playable"`, `duration_ms` is a positive finite number, `keyframes` is non-empty with valid `time_ms` and numeric `{x, y, z}` bone rotations.
- `save_sign_definition()` writes to a temporary file (`NamedTemporaryFile(..., delete=False)`), calls `os.fsync()`, and atomically replaces the target via `os.replace()`. If the file already exists and `X-Overwrite-Sign: true` is not set, returns `409 Conflict`.

### 4.5 YouTube Job API Endpoints (`/youtube/*`)

1. **`POST /youtube/process`:**
   - Reads JSON body (up to `16,384` bytes), extracts `url` string.
   - Calls `YOUTUBE_JOBS.submit_job(url)` (which validates the URL and either returns an existing completed/running deterministic `job_id` or spawns a worker thread).
   - Responds `202 Accepted` with `{ "job_id": "<id>", "state": "QUEUED" }`.
2. **`GET /youtube/status/<job_id>`:**
   - Validates `job_id` matches `^[A-Za-z0-9_-]{1,96}$`.
   - Returns live stage/progress (`QUEUED`, `DOWNLOADING_AUDIO`, `TRANSCRIBING`, `TRANSLATING`, `READY`, `ERROR`), or reconstructs `READY` status from durable disk cache if the server restarted after a previous run completed.
3. **`GET /youtube/result/<job_id>`:**
   - Returns `200 OK` `{ "job_id": job_id, "state": "READY", "result": { ... } }` when finished, `409 Conflict` if still processing, `404` if unknown, or `ERROR` details if failed.


---

## 5. GPU Execution & Whisper ASR Engine (`tools/asr/`)

Automatic Speech Recognition (ASR) is handled by two core Python modules under `tools/asr/`:
- `tools/asr/gpu_execution.py` (251 lines) — CUDA runtime verification, DLL loading, and shared `WhisperModel` singleton caching.
- `tools/asr/asr_service.py` (301 lines) — thread-safe live streaming ASR service (`LocalASRService`) backing `/asr/*`.

### 5.1 CUDA DLL Registration & Verification (`tools/asr/gpu_execution.py`)

On Windows, `ctranslate2` packages `cublas64_12.dll` inside its site-packages directory, which is not automatically on Python's DLL search path. `gpu_execution.py` solves this cleanly:

1. **`_register_packaged_cuda_dirs()`:**
   - Locates `os.path.dirname(ctranslate2.__file__)`.
   - Checks for `cublas64_12.dll` inside that directory.
   - Calls `os.add_dll_directory(ct2_dir)` and prepends `ct2_dir` to `os.environ["PATH"]` so CTranslate2/faster-whisper initializes on GPU without manual system-wide CUDA PATH edits.
2. **`_ensure_windows_cublas()`:**
   - Loads `ctypes.WinDLL("cublas64_12.dll")` once and caches the handle, raising `CudaExecutionError` with actionable diagnostics if missing.
3. **`verify_nvidia_cuda(device_index=0, compute_type="float16", expected_gpu_name="NVIDIA GeForce RTX 4050 Laptop GPU")`:**
   - Verifies `nvidia-smi` exists on `PATH`.
   - Queries GPU visibility, driver version, and device name.
   - Verifies `cublas64_12.dll` loads cleanly.
   - Returns structured GPU metadata used by `GET /health` and displayed in the Web Studio topbar (`#gpu-status`: e.g. `GPU: NVIDIA GeForce RTX 4050 Laptop GPU (float16)`).

### 5.2 Shared Model Cache (`get_shared_whisper_model`)

Loading a Whisper model into VRAM for every YouTube job or ASR session would waste seconds and GPU memory. `get_shared_whisper_model(model_name, *, device, compute_type, device_index=None)` solves this with:
- Key: `(model_name, device, device_index, compute_type)` inside `_model_cache` protected by `_model_cache_lock`.
- Instantiates `faster_whisper.WhisperModel(model_name, device=device, compute_type=compute_type, device_index=...)` once per configuration.
- Returns `(model, inference_lock)` so concurrent callers serialize GPU inference safely without VRAM contention.

### 5.3 Execution Modes (`ExecutionMode`)

`gpu_execution.py` defines three explicit modes:
- `"GPU_REQUIRED"` — Strict CUDA execution; fails loudly if GPU/cuBLAS is unavailable.
- `"GPU_PREFERRED"` — Attempts CUDA `float16` first, falling back only when permitted.
- `"CPU_TEST_ONLY"` — Explicitly blocked in HTTP `POST /asr/start` (`400 CPU_TEST_ONLY is only available to local tests and diagnostics.`) so production browser sessions never silently degrade to slow CPU transcription.

### 5.4 Live Streaming ASR (`LocalASRService` in `tools/asr/asr_service.py`)

While the Web Studio primarily uses batch YouTube ingestion (`/youtube/*`), the same server also exposes `/asr/*` for live tab-audio capture (used by the Chrome extension):
- `MAX_AUDIO_CHUNK_BYTES = 2 * 1024 * 1024` (2 MB per chunk).
- Default sliding window parameters: `model = "base.en"`, `minimum_decode_ms = 1000`, `decode_hop_ms = 750`, `rolling_window_ms = 4000`.
- Tracks `audio_duration_ms`, `first_partial_latency_ms`, `final_latency_ms`, `last_partial`, `last_final`, `last_rtf`, and `_active_session_id` (supporting `force_takeover` when a new capture tab starts).

---

## 6. YouTube Audio Ingestion & Caching Pipeline (`tools/youtube_pipeline/youtube_ingest.py`)

`tools/youtube_pipeline/youtube_ingest.py` (970 lines) orchestrates the complete backend pipeline from YouTube URL to cached, translated ISL segments.

### 6.1 URL Validation (`validate_youtube_url`)

Supports four canonical YouTube URL formats via `YOUTUBE_URL_PATTERNS` and extracts the exact 11-character `video_id`:
1. `https://www.youtube.com/watch?v=<11-char-id>` (`www.` or `m.`)
2. `https://youtu.be/<11-char-id>`
3. `https://www.youtube.com/shorts/<11-char-id>`
4. `https://www.youtube.com/embed/<11-char-id>`

Non-YouTube URLs or malformed IDs are rejected with `ValueError`, returning HTTP `400`. All external subprocess calls pass structured argument arrays (`subprocess.run([...])`) — never shell strings — eliminating shell-injection risks.

### 6.2 Step-by-Step Job Execution Stages

When `YouTubeJobManager.submit_job(url)` receives a valid URL, it generates a deterministic `job_id` (`yt_<videoId>_<hash12>`) and runs the following stages in a background worker thread:

1. **Stage 1 — `DOWNLOADING_AUDIO` (`yt-dlp` + `ffmpeg`):**
   - Invokes `yt-dlp` to fetch metadata JSON (title, duration, uploader, channel_id, upload_date, view_count, description) and the audio-only stream (never downloading video frames).
   - Invokes `ffmpeg` to transcode the stream into mono, `16 kHz`, 16-bit PCM WAV for Whisper.
2. **Stage 2 — `TRANSCRIBING` (`faster-whisper` on GPU):**
   - Acquires the shared CUDA `float16` `WhisperModel` via `get_shared_whisper_model()`.
   - Transcribes the 16 kHz WAV with VAD filtering and extracts timestamped segments:
     ```json
     {
       "start": 0.0,
       "end": 4.24,
       "text": "Hi, I'm Brian Wiles, and in this video,",
       "asr_confidence": 0.94,
       "avg_logprob": -0.18,
       "no_speech_prob": 0.02
     }
     ```
3. **Stage 3 — `TRANSLATING` (Node.js Subprocess -> `translate_segments.mjs`):**
   - Passes the transcript segments JSON to `node tools/youtube_pipeline/translate_segments.mjs`.
   - Receives translated ISL segments containing `gloss`, `playable_signs`, `unavailable_concepts`, `unknown_terms`, `non_manual_markers`, `spatial_plan`, and `transformation_trace`.
   - Aggregates job-level metrics:
     - `total_segments`
     - `total_concept_occurrences`
     - `playable_concept_occurrences`
     - `unavailable_concept_occurrences`
     - `unknown_term_occurrences`
     - `playable_signs_unique`
     - `unavailable_signs_unique`
     - `translated_segments`
4. **Stage 4 — `READY` (Durable Disk Caching):**
   - Atomically writes the complete result JSON via `_atomic_write_json()` (`NamedTemporaryFile` + `os.fsync` + `os.replace`).

### 6.3 Cryptographic Cache Invalidation (`_translation_implementation_hash`)

One of the strongest engineering guarantees in `youtube_ingest.py` is that **editing any translation rule or any sign JSON automatically invalidates stale cached translations**:

`_translation_implementation_hash()` computes a SHA-256 digest over:
1. `tools/youtube_pipeline/translate_segments.mjs`
2. `tools/avatar_viewer/SemanticUnderstandingEngine.js`
3. `tools/avatar_viewer/ISLFingerspelling.js`
4. `tools/avatar_viewer/EnglishToISLTranslator.js`
5. Every `signs/*.json` file (sorted by filename).

`_translation_cache_identity(transcript_data)` then hashes `{ segments, implementation_sha256 }`.
- If you edit `signs/trip.json` or `EnglishToISLTranslator.js` and reload a video in Web Studio, the backend detects the hash mismatch, keeps the already-transcribed audio/Whisper transcript cached (saving ~20s), and **immediately re-runs only the Node.js translation step** in `< 1s`!

### 6.4 Final Result JSON Schema (`GET /youtube/result/<job_id>`)

```json
{
  "job_id": "yt_sCiG6rlk2Bc_cabf5b4f2d2a",
  "state": "READY",
  "result": {
    "status": "READY",
    "video_id": "sCiG6rlk2Bc",
    "url": "https://www.youtube.com/watch?v=sCiG6rlk2Bc",
    "metadata": {
      "video_id": "sCiG6rlk2Bc",
      "title": "Learn All English Verb Tenses (Easiest Method)",
      "duration": 532,
      "uploader": "Brian Wiles"
    },
    "audio_path": "...",
    "cache_provenance": { "..." : "..." },
    "transcript": {
      "full_text": "...",
      "segments": [ { "start": 0.0, "end": 4.24, "text": "..." } ]
    },
    "translation": {
      "cache_identity": "sha256...",
      "translation_time_s": 0.42,
      "total_segments": 101,
      "total_concept_occurrences": 812,
      "playable_concept_occurrences": 798,
      "unavailable_concept_occurrences": 14,
      "unknown_term_occurrences": 0,
      "playable_signs_unique": ["hey", "i", "video", "..."],
      "unavailable_signs_unique": ["do"],
      "translated_segments": [
        {
          "start": 0.0,
          "end": 6.64,
          "source_text": "Hi, I'm Brian Wiles, and in this video, I'm going to explain how to use all 12 tenses in English.",
          "gloss": ["HEY", "I", "FS_BRIAN", "FS_WILES", "THIS", "VIDEO", "..."],
          "playable_signs": ["hey", "i", "fs_brian", "fs_wiles", "this", "video", "..."],
          "non_manual_markers": [],
          "spatial_plan": { "yaw_deg": 0 },
          "translation_status": "SUPPORTED",
          "unavailable_concepts": [],
          "unknown_terms": []
        }
      ]
    },
    "timings": { "download_s": 1.8, "asr_s": 6.4, "translate_s": 0.42 }
  }
}
```

---

## 7. Transcript Coalescing & Segment Bridge (`tools/youtube_pipeline/translate_segments.mjs`)

`tools/youtube_pipeline/translate_segments.mjs` (143 lines) bridges raw Whisper output and the ISL translator. Whisper frequently splits a single spoken English sentence across two or three short pauses (e.g., `"Hi, I'm Brian Wiles,"` + `"and in this video"`). Translating half-sentences destroys clause order, negation scope, and WH-question structure.

### 7.1 `coalesceIncompleteSegments()` Merging Rules

`coalesceIncompleteSegments(segments, { maxDurationSec = 10.5, maxWords = 26, maxGapSec = 0.6 })` merges consecutive Whisper segments `prev` and `raw` **if and only if all** of the following hold:
1. `prev.text` does **not** end with sentence punctuation (`/[.!?]["']?$/`).
2. `text` starts with a lowercase letter (`/^[a-z]/`).
3. Inter-segment silence gap `start - prev.end` is between `-0.25s` and `0.6s`.
4. Combined duration `end - prev.start <= 10.5s`.
5. Combined word count `<= 26` words.

When merged, `asr_confidence` is recomputed as a duration-weighted average:
$$\text{conf}_{\text{merged}} = \frac{c_1 \cdot d_1 + c_2 \cdot d_2}{d_1 + d_2}$$

### 7.2 Discourse Context & Translation Loop (`processSegments`)

1. Instantiates `EnglishToISLTranslator()` and creates a video-wide `discourseContext = trans.createDiscourseContext()` so pronouns, coreference, and spatial loci carry forward across consecutive sentences.
2. Empty segments produce `translation_status: 'IDLE'` with empty arrays.
3. Non-empty segments pass `{ asrContext, discourseContext }` into `trans.translate(rawText, ...)` and emit `{ start, end, source_text, gloss, translation_status, transformation_trace, candidate_sign_ids, playable_signs, unavailable_concepts, unknown_terms, non_manual_markers, spatial_plan }`.

---

## 8. English-to-ISL Translation Engine (`tools/avatar_viewer/EnglishToISLTranslator.js`)

`tools/avatar_viewer/EnglishToISLTranslator.js` (2,920+ lines) works alongside `SemanticUnderstandingEngine.js` and `ISLFingerspelling.js` to convert English sentences into linguistically structured ISL representations without silently inventing missing signs.

### 8.1 Multi-Stage Translation Pipeline inside `translate(text, options)`

1. **Normalization & Tokenization:** Expands contractions (`I'm` → `I am`, `don't` → `do not`, `they're` → `they are`), strips punctuation while preserving sentence type (`?`, `!`), and identifies proper names/numbers.
2. **Multi-Word Phrase & Idiom Matching:** Maps fixed multi-word expressions before word-by-word lookup (e.g., `"in order to"` → `['REASON']`, `"what do you"` → `['YOU', 'WHAT']`, `"thank you"` → `['THANK_YOU']`, `"let's get started"`).
3. **Semantic Role, Tense, Negation & Question Analysis (`SemanticUnderstandingEngine.js`):**
   - **Negation:** Detects `"not"`, `"never"`, `"no"`, `"cannot"`, `"don't"` → places `NOT` in ISL clause-final position and attaches `NEGATION` (`NMM-NEG-HEADSHAKE`) to `non_manual_markers`.
   - **WH-Questions:** Detects `"what"`, `"where"`, `"when"`, `"why"`, `"who"`, `"how"` → moves WH-element toward clause-final position per ISL grammar and attaches `WH_QUESTION` (brow furrow + slight head pitch).
   - **Yes/No Questions:** Detects auxiliary inversion / trailing `?` → attaches `YES_NO_QUESTION` (raised brows).
   - **Spatial Discourse Planning (`spatial_plan`):** Tracks third-person referents across sentences in `discourseContext` and assigns left/right signing-space `yaw_deg` offsets (e.g., locus A `-14°`, locus B `+14°`) so contrasting entities occupy distinct locations in 3D space.
4. **Lexical Resolution & Morphological Lemmatization (`LEXICON`):**
   - Maps English inflections and synonyms to canonical ISL glosses (e.g., `studies`/`studying` → `STUDY`, `plane`/`planes` → `AIRPLANE`, `trip`/`trips` → `TRIP`, `asks` → `ASK`, `takes` → `TAKE`, `cause`/`causes` → `REASON`, `compared` → `COMPARE`).
   - Deletes English copulas/articles (`a`, `an`, `the`, `is`, `am`, `are`, `was`, `were`, `be`, `been`) when they carry no independent ISL lexical sign, rather than performing literal word-for-word English signing.
5. **Proper-Name & Unknown-Word Fingerspelling (`fs_<word>`):**
   - Proper nouns (e.g., `Brian`, `Wiles`, `London`, `Chicago`, `Sean`, `Sian`) and out-of-vocabulary alphanumeric tokens become `FS_<UPPER>` / `fs_<lower>`, rendered by `ISLFingerspelling.js` using the 26 two-handed ISL alphabet signs in `signs/alphabet/a.json`–`z.json`.
6. **Playability Gate (`SIGN_AVAILABILITY`):**
   - Separates resolved sign IDs into:
     - `playable_signs`: verified playable signs in `signs/` + synthesized `fs_<word>`.
     - `unavailable_concepts`: concepts explicitly marked pending/non-native (such as `do: { playable: false, reason: 'REFERENCE_MOTION_MISMATCH_PENDING' }`).
     - `unknown_terms`: tokens not found in `LEXICON` and not fingerspelled as proper names.
   - Records a step-by-step `transformation_trace` for auditability.

---

## 9. Timestamped Cue Manifest & SHA-256 Alignment (`extension/shared/youtube-cue-manifest.js`)

`extension/shared/youtube-cue-manifest.js` (446 lines, UMD module exported as `window.ISLYouTubeCueManifest` in browsers and CommonJS in Node) is the **contract gatekeeper** between raw backend translation output and the real-time avatar scheduler.

### 9.1 Why `buildYoutubeCueManifest(jobId, result)` Exists

A translated segment from Python/Node must never be blindly played at arbitrary timestamps. If a transcript segment was dropped, reordered, duplicated, or had its `source_text` modified without matching the original Whisper timestamps, the avatar would sign out of sync with the speaker. `buildYoutubeCueManifest()` guarantees:
1. Cryptographic binding (`sha256:...`) to the exact Whisper transcript array.
2. Monotonic, non-overlapping cue windows (`start < end`, `next.start >= prev.end`).
3. Explicit fallback cues whenever a translation segment fails source-text or identity alignment.

### 9.2 Validation & Alignment Algorithm

1. **Input Checks:**
   - Validates `video_id` matches `/^[A-Za-z0-9_-]{11}$/`.
   - Validates `jobId` is a non-empty string.
   - Requires both `result.transcript.segments` and `result.translation.translated_segments` to be arrays.
2. **Transcript Identity Digest:**
   - Computes `transcriptIdentity = sha256(JSON.stringify(transcriptSegments.map(s => ({ start, end, text }))))`.
   - Refuses to publish an unfingerprinted manifest if `crypto.subtle` is unavailable.
3. **Transcript Timeline Audit:**
   - Iterates `transcriptSegments`, checking for `DUPLICATE_SEGMENT_IDENTITY`, `INVALID_TIMESTAMP` (`end <= start` or non-finite), `OUT_OF_ORDER_TIMESTAMP`, and `OVERLAPPING_CUE`.
4. **Coalesced Range Alignment (`findTranscriptRange` / `findOverlappingTranscriptRange`):**
   - Because `translate_segments.mjs` merges incomplete Whisper segments (`coalesceIncompleteSegments()`), a single `translated_segment` may span `startIndex..endIndex` across multiple raw `transcriptSegments`.
   - `findTranscriptRange(segments, start, end, expectedText)` scans for a contiguous run of raw segments whose `first.start == translated.start` (within `0.001s`) and `last.end == translated.end`, joining their texts and verifying `normalizeText(sourceText) === normalizeText(expectedText)` (`NFC`-normalized whitespace-collapsed).
   - If exact match fails, `findOverlappingTranscriptRange` locates overlapping raw segments and marks the record `aligned = false` with an explicit `fallback_reason` (`SOURCE_TEXT_MISMATCH`, `TIMESTAMP_MISMATCH`, `SEGMENT_IDENTITY_MISMATCH`, `NO_TRANSCRIPT_SEGMENT`, or `INVALID_TRANSLATION_TIMESTAMP`).
5. **Cue Record Output Schema:**
   Each element of `manifest.cues[]` contains:
   ```json
   {
     "cue_id": "cue-000001",
     "segment_index": 0,
     "start": 0.0,
     "end": 6.64,
     "source_text": "Hi, I'm Brian Wiles, and in this video...",
     "tokens": ["hey", "i", "fs_brian", "fs_wiles", "this", "video"],
     "gloss": ["HEY", "I", "FS_BRIAN", "FS_WILES", "THIS", "VIDEO"],
     "non_manual_markers": ["NEGATION"],
     "spatial_plan": { "yaw_deg": 0 },
     "unavailable_concepts": [],
     "unknown_terms": [],
     "fallback": false,
     "fallback_reason": ""
   }
   ```

---

## 10. Web Studio Frontend Layout & Styling (`web/index.html`, `web/styles.css`)

The Web Studio UI is built specifically around **Deaf-first visual ergonomics**: high-contrast dark surfaces (`#070b12` background, `#f8fafc` text, `#7c3aed` violet accent, `#22c55e` green ready state), zero overlapping floating popups over the video, and simultaneous visual access to speaker lip-reading/captions, active ISL gloss pills, NMM grammar indicators, and the 3D Aether signing stage.

### 10.1 DOM Hierarchy (`web/index.html`, 110 lines)

1. **`<header class="topbar">`:**
   - `.brand`: `#gpu-dot` status LED, `Aether ISL Studio` title, `#gpu-status` live CUDA readout.
   - `<form id="video-form" class="url-bar">`: `#youtube-url` input + `#btn-load` (`Load & Translate`).
   - `<div id="video-presets" class="presets">`: Quick-switch buttons populated by `DEFAULT_VIDEOS` (`1. Verb Tenses (sCiG6rlk2Bc)`, `2. How to Vlog (y8tFSuOMAqQ)`, `3. Journey & Trip (B-zN3MbwFTg)`) plus up to 4 custom user-loaded videos persisted in `localStorage`.
2. **`<main id="workspace" class="workspace" data-stage-size="balanced">`:**
   - **Left Column (`<section class="video-pane">`):**
     - `.video-frame-wrap` → `<div id="yt-player">`: 16:9 YouTube IFrame mount point.
     - `.cue-panel`:
       - `.cue-meta`: `#job-badge` (`IDLE` / `PROCESSING` / `READY · N CUES`), `#cue-time` (`0:00.0`), `#cue-nmm` grammar badge, and navigation buttons `#btn-prev-cue` (`◀ Prev`), `#btn-replay-cue` (`↺ Replay`), `#btn-next-cue` (`Next ▶`), `#btn-toggle-timeline` (`Timeline`).
       - `#cue-english`: Current English sentence text.
       - `#cue-next`: Preview of the upcoming sentence + timestamp so Deaf viewers anticipate topic shifts.
       - `#cue-gloss`: Interactive row of `.gloss-pill` buttons (`is-active` highlights the currently articulated sign; clicking any pill previews that individual sign immediately).
       - `#cue-timeline`: Collapsible scrollable list of every timestamped cue row for instant jump-to-sentence navigation.
   - **Right Column (`<aside class="avatar-pane">`):**
     - `.avatar-header`: `#aether-dot` LED, `AETHER 3D`, `#stage-grammar-pill` (live NMM/spatial indicator above the avatar), and `.avatar-controls`:
       - `#btn-swap-sides` (`⇄` toggles `.workspace.swapped`)
       - `#btn-stage-width` (cycles `balanced` `460px` → `focus` `540px` → `compact` `380px`)
       - `#btn-view-half` (`Half` upper-body camera framing) & `#btn-view-full` (`Full` full-body camera framing)
       - `#btn-backdrop` (cycles `dark` → `slate` → `warm` stage background)
       - `#btn-pacing` (cycles `1.0x` → `1.2x` → `0.8x` user signing speed)
       - `#btn-auto-slow` (`Auto 0.6x` synchronized slowdown toggle)
     - `<div id="avatar-stage" class="avatar-stage" data-backdrop="dark">`:
       - `<canvas id="aether-canvas">`: Three.js WebGL render target.
       - `#aether-loading`: Loading spinner/status overlay until `viewerReady = true`.
       - `#fs-banner`: High-visibility fingerspelling banner (`FINGERSPELLING: B · R · I · A · N`) displayed whenever an `fs_*` sign is active.
       - `#web-hud`: Bottom pill displaying active word, language tag (`[ISL]` vs `[Adapted from ASL — not native ISL]`), playback speed, and camera mode (e.g., `Word: Trip • [ISL] • 1.10x (half)`).
       - `.cue-progress-track` / `#cue-progress-fill`: Live cue progress bar (`0%–100%`).
     - `.avatar-stats`: 4-cell live telemetry bar (`Active Sign`, `Queue`, `Video`, `Avatar`).

### 10.2 CSS Layout & Responsive Rules (`web/styles.css`, 495 lines)

- `body` uses `display: flex; flex-direction: column; height: 100%; overflow: hidden;` so the split-screen studio fits cleanly inside the viewport without outer page scrolling.
- `.workspace` uses CSS Grid (`grid-template-columns: 1fr 460px` in `balanced` mode, `1fr 540px` in `focus`, `1fr 380px` in `compact`; reversed cleanly when `.swapped` is toggled).
- `#avatar-stage[data-backdrop="dark|slate|warm"]` switches stage lighting contrast so light-toned avatar hands remain crisp against the background.

---

## 11. Web Studio Runtime Controller (`web/app.js`)

`web/app.js` (799 lines) is the client-side orchestrator tying together Three.js WebGL rendering, FBX rig loading, YouTube IFrame synchronization, cue scheduling, and Deaf-UX controls.

### 11.1 Three.js Scene, Lighting & Renderer Setup (Lines 61–96)

- **Renderer:** `THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })` with `SRGBColorSpace`, `ACESFilmicToneMapping`, `toneMappingExposure = 1.1`, and `setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))`. (`preserveDrawingBuffer: true` also enables clean frame screenshots via CDP/canvas capture.)
- **Camera & OrbitControls:** `PerspectiveCamera(45, aspect, 0.05, 50)` paired with damped `OrbitControls` (`dampingFactor = 0.08`) framed by `setAvatarCameraView(camera, controls, currentViewMode)`.
- **4-Point Lighting Rig:**
  - `AmbientLight(0xdbeafe, 1.35)`
  - `HemisphereLight(0xf0f9ff, 0x1e293b, 1.15)`
  - Key `DirectionalLight(0xffffff, 2.0)` at `(1.5, 2.4, 2.5)`
  - Fill `DirectionalLight(0x93c5fd, 0.95)` at `(-1.8, 1.4, 1.8)`
  - Rim `DirectionalLight(0xe0f2fe, 0.9)` at `(0, 2.0, -2.0)` for clean silhouette separation.

### 11.2 Rig Bone Discovery (`buildRigMaps`, Lines 98–128)

When `FBXLoader` loads `/Avatar_Boy_Gun_AetherShadow.fbx`:
1. `correctNonFiniteHelperBoneRotations(fbx)` sanitizes any non-finite helper bone rotations in the FBX.
2. Traverses every mesh (`frustumCulled = false`, `DoubleSide` materials) and every bone (`243` bones total), storing `obj.userData.initialRotation = obj.rotation.clone()` and registering `bonesMap.set(obj.name, obj)`.
3. Populates `HandRig.left` and `HandRig.right` for `thumb` (`0, 01, 02`), `index` (`1, 11, 12`), `middle` (`2, 21, 22`), `ring` (`3, 31, 32`), and `pinky` (`4, 41, 42`).

### 11.3 Preset Persistence & Dynamic Video Loading (`loadVideo`, Lines 490–565)

1. `extractVideoId(rawInput)` accepts either an 11-char ID or any `youtube.com` / `youtu.be` URL.
2. Resets `activeCueIndex = -1`, `lastVideoTime = -1`, cancels any running `signScheduler` queue, resets the avatar to neutral (`signPlayer.resetNeutral()`), and hides NMM/fingerspelling banners.
3. **Parallel Execution:** Launches `createOrLoadYtPlayer(videoId)` **in parallel** with `POST /youtube/process`:
   - If `ytPlayer` already exists, calls `ytPlayer.stopVideo?.()` (clearing stale frames from the previous video immediately) followed by `ytPlayer.cueVideoById(videoId)` (waiting for the user to press Play without premature autoplay).
   - If `window.YT.Player` is still loading from `https://www.youtube.com/iframe_api`, polls every `250 ms` until `window.YT?.Player` is ready (never timing out permanently).
4. Polls `GET /youtube/status/<currentJobId>` every `400 ms` (up to 300 iterations), updating `#job-badge` (`DOWNLOADING_AUDIO`, `TRANSCRIBING`, `TRANSLATING`, `READY`).
5. Fetches `GET /youtube/result/<currentJobId>`, builds the validated cue manifest via `window.ISLYouTubeCueManifest.buildYoutubeCueManifest(currentJobId, resData.result)`, stores `currentCues`, renders the clickable `#cue-timeline`, and updates `#job-badge` to `READY · <N> CUES`.

### 11.4 Real-Time 100 ms Synchronization Loop & `Auto 0.6x` (Lines 450–490)

Every `100 ms`, `web/app.js` executes:
1. Reads `t = ytPlayer.getCurrentTime()` and `pState = ytPlayer.getPlayerState()`.
2. Detects **seek jumps** (`Math.abs(t - lastVideoTime) > 1.1`), immediately cancelling stale queued signs (`signScheduler.cancel()`) and resetting `activeCueIndex = -1` so the destination cue triggers cleanly.
3. Finds the active cue `idx = currentCues.findIndex(c => t >= c.start && t < c.end)`.
4. When `isPlaying && idx !== -1 && idx !== activeCueIndex`, calls `enqueueCue(currentCues[idx], idx)` which:
   - Increments `cueActivationSeq += 1` so `eventId = "${currentJobId}:${cue.cue_id}:${seq}:${k}"` is globally unique across replays, backward seeks, and repeated words.
   - Cancels prior cue backlog (`signScheduler.cancel(); signScheduler.resume();`) so cues **never overlap**.
   - Updates `#cue-english`, `#cue-next`, `#cue-nmm`, `#stage-grammar-pill`, and renders clickable `.gloss-pill` elements.
5. **Synchronized `Auto 0.6x` Slowdown (when `isPlaying && autoSlowEnabled`):**
   - Checks `st.estimatedBacklogMs >= 1000 || hasFs || signScheduler.currentTempo >= 1.25`.
   - Sets `slowHoldUntilMs = now + 2200`, slowing `targetRate` to `0.6` (otherwise `1.0`).
   - Updates **both** `ytPlayer.setPlaybackRate(0.6)` **and** `signScheduler.setExternalPlaybackRate(Number((userPacing * targetRate).toFixed(2)))` in lockstep!

### 11.5 `window.AetherWeb` Diagnostic & Automation Surface (Lines 654–786)

`web/app.js` exposes `window.AetherWeb` for live inspection, automated 3D FK audits (`audit_all_767_fk.mjs`), and Chrome E2E verification (`verify_web_app.mjs`):
- `getStats()`: returns `{ viewerReady, videoId, signsLoaded, bonesCount, cuesCount, currentSign, queuedCount, playerPlaying, playerTimeMs, rArmRot, hud, fsBanner, nmmBanner, videoTime, videoRate }`.
- `evalPose(bonesSpec, fingerCurls)`: applies a pose on the live 243-bone skeleton, updates `matrixWorld`, returns exact world-space `[x, y, z]` coordinates of `head`, `chest`, `rHand`, `lHand`, `rIdxTip`, `lIdxTip`, and restores rest rotations.
- `loadVideo(rawInput)`, `setViewMode(mode)`, `jumpCue(delta)`, `seekAndPlay(sec)`.

---

## 12. 3D Sign Library & Fingerspelling Composition (`extension/viewer/engine/SignLibrary.js`)

`extension/viewer/engine/SignLibrary.js` (161 lines) manages sign fetching, schema validation, in-memory caching, and dynamic `fs_<word>` fingerspelling synthesis.

### 12.1 Fast Preloading (`preloadBundle`)

1. Pre-imports `ISLFingerspelling.js` (`composeFingerspellingMotion`).
2. Attempts `GET /signs/bundle.json` first (single HTTP request returning all 748 top-level sign definitions).
3. Validates every entry via `validateDefinition(definition, normalizedId)` and stores it in `this.cache` (`Map`).
4. If `/signs/bundle.json` is unavailable, falls back to `GET /signs/manifest.json` and fetches individual `/signs/<id>.json` files with bounded concurrency (`MAX_PRELOAD_CONCURRENCY = 8`).

### 12.2 On-Demand Loading & Fingerspelling (`loadSign(id)`)

- If `this.cache.has(normalizedId)`, returns immediately (`O(1)`).
- If `normalizedId.startsWith('fs_')`:
  - Strips `fs_` and non-alphanumeric characters (`word = normalizedId.slice(3).replace(/[^a-z0-9]/g, '')`).
  - Calls `composeFingerspellingMotion(word)` (`ISLFingerspelling.js`), which stitches together the corresponding two-handed ISL alphabet keyframes from `signs/alphabet/a.json`–`z.json` into a single playable schema `2.0.0` sign definition, validates it, and caches it.
- Otherwise fetches `${this.basePath}/${normalizedId}.json`, validates it, and caches it.

### 12.3 Strict Runtime Schema Validation (`validateDefinition`)

Rejects malformed sign files before they can corrupt WebGL skeleton playback, checking:
- `schema_version` / `motion.status === 'playable'`
- `duration_ms > 0`
- Non-empty `keyframes[]` with monotonic `time_ms` and valid numeric `{ x, y, z }` rotations.

---

## 13. Real-Time Sign Scheduler & Pacing Math (`extension/viewer/engine/SignScheduler.js`)

`extension/viewer/engine/SignScheduler.js` (328 lines) serializes sign playback, prevents overlapping animations, adapts tempo to cue duration, and emits lifecycle events for UI synchronization.

### 13.1 Queue & Deduplication Guarantees

- **Queue Bounds:** `MAX_QUEUE_SIZE = 512`, `MAX_PROCESSED_EVENTS = 5000`.
- **Event Identity (`enqueue(id, eventId, cueId, jobId, metadata)`):**
  - Computes `identity = "${normalizedId}\0${jobId}\0${cueId}\0${cueStartSeconds}\0${cueEndSeconds}"`.
  - If `eventId` was already processed with the same `identity`, returns `{ ...previous.result, duplicate: true }` without re-playing.
  - If `eventId` is reused with a different `identity`, rejects with `EVENT_ID_CONFLICT`.
  - Calls `this.library.getPlayable(normalizedId, this.bonesMap)` synchronously against preloaded definitions; invalid/unplayable signs emit `playback_rejected` without stalling subsequent signs.

### 13.2 Tempo Calculation & Synchronized Pacing Math

`calculateCueTempo(entry)` dynamically computes how fast a cue's signs must play to fit inside `(cueEndSeconds - cueStartSeconds) * 1000`:

1. Sums `duration_ms` across `entry` and all remaining queued entries sharing the same `(cueId, jobId)`.
2. Caps maximum intrinsic tempo acceleration:
   - Fingerspelling (`fs_*`): `maxTempo = 1.15`
   - Lexical signs: `maxTempo = 2.2`
3. Computes:
   $$\text{currentTempo} = \min\left(\text{maxTempo}, \max\left(1.0, \frac{\text{totalSignDurationMs}}{\text{cueWindowMs}}\right)\right)$$
4. `updatePlaybackSpeed()` multiplies `currentTempo` by `externalPlaybackRate` (clamped to `[0.5, 2.5]`):
   $$\text{player.playbackSpeed} = \text{clamp}(\text{currentTempo} \times \text{externalPlaybackRate}, 0.5, 2.5)$$

**Why `Auto 0.6x` in `web/app.js` is critical:**
When `Auto 0.6x` slows YouTube to `0.6x` and sets `externalPlaybackRate = 0.6`:
- A dense lexical cue (`currentTempo = 2.2`) runs at `2.2 * 0.6 = 1.32x` instead of `2.20x`!
- A fingerspelling cue (`currentTempo = 1.15`) runs at `1.15 * 0.6 = 0.69x`!
- Both audio and 3D signing stay synchronized while giving Deaf viewers clear, unhurried articulation.

### 13.3 Backlog Estimation (`estimateBacklogMs`) & Lifecycle Events

- `estimateBacklogMs()` sums remaining time of the active sign plus all queued signs divided by `playbackSpeed`.
- Emits lifecycle events (`accepted`, `playback_start`, `playback_end`, `playback_cancelled`, `playback_rejected`) consumed by `web/app.js` to:
  - Advance `.gloss-pill.is-active` (`advanceGlossCursor(entry.id)`).
  - Show/hide `#fs-banner` (`FINGERSPELLING: W · O · R · D`).
  - Update `#web-hud` (`Word: <Name> • [<Language>] • <Speed>x (<ViewMode>)`).
  - Apply NMM + spatial yaw (`nonManualMarkers`, `spatialYawDeg`) to `SignAnimationPlayer`.

---

## 14. 3D Skeleton, Forward Kinematics & Animation Player (`extension/viewer/engine/SignAnimationPlayer.js`)

`extension/viewer/engine/SignAnimationPlayer.js` (400+ lines) drives the 243-bone `Avatar_Boy_Gun_AetherShadow.fbx` skeleton at 60 FPS inside `requestAnimationFrame`.

### 14.1 Confirmed 3D Rig & Axis Conventions (`Avatar_Boy_Gun_AetherShadow.fbx`)

Measured directly in world space (`window.AetherWeb.evalPose()` / `probeRig()`):
- **Rest Landmarks (meters):**
  - `Bip001_Head`: `[-0.010, 1.395, 0.078]`
  - `Bip001_Spine1` (chest): `[0.000, 1.047, 0.089]`
  - `Bip001_R_Hand` (rest): `[-0.246, 0.873, 0.000]`
  - `Bip001_L_Hand` (rest): `[0.248, 0.895, 0.050]`
- **Arm Axis Conventions (CRITICAL):**
  - On **BOTH** `Bip001_R_UpperArm` and `Bip001_L_UpperArm`, **`z < 0` (`-34°..-76°`) lifts the arm FORWARD (`+Z` world)** in front of the chest (`+0.25..+0.35 m`). Positive `L_UpperArm.z > 0` throws the left hand **behind the back (`z = -0.291 m`)**!
  - `UpperArm.x >= 4°` keeps the upper arm comfortably forward; negative `UpperArm.x < 0` pulls the elbow backward.
  - On **BOTH** `Bip001_R_Forearm` and `Bip001_L_Forearm`, **`z < 0` (`-28°..-84°`) flexes the elbow upward/inward** toward chest and face.
- **Finger Curl Axis Convention:**
  - `finger_curls` (`0..100`) converts to radians via `curlRad = (curlPct / 100) * 0.75` and adds `+Z` rotation (`b.rotation.z = rest.z + curlRad`) across proximal/medial/distal finger segments (`Finger0..4`, `Finger01..42`) on **both** right and left hands!

### 14.2 Co-Articulated Pose Blending (`entryBlendMs = 200`)

Instead of snapping to rest pose between consecutive signs in a cue:
1. When `SignScheduler` transitions directly from Sign A to Sign B, `SignAnimationPlayer.play(sign, { entryFromPose, entryBlendMs: 200 })` captures Sign A's current bone Euler offsets (`entryFromPose`).
2. During the first `200 ms` of Sign B, `applyFrame()` smoothly interpolates from `entryFromPose` to Sign B's target keyframe pose using ease-in-out cubic interpolation (`easeInOutCubic`).
3. At cue end or `stop()`/`cancel()`, `resetNeutral()` restores all arm, hand, finger, `Bip001_Spine1`, and `Bip001_Head` bones back to `restRotations`.

### 14.3 Non-Manual Markers (NMM) & Spatial Locus Actuation

- **Negation (`NEGATION` / `NMM-NEG-HEADSHAKE`):** Applies sinusoidal yaw headshake (`Bip001_Head.y`) synchronized with signing.
- **WH-Questions (`WH_QUESTION`):** Applies subtle brow/head pitch (`Bip001_Head.x`) during the sign stroke.
- **Spatial Locus (`spatialYawDeg`):** Rotates `Bip001_Spine1.y` smoothly toward the assigned discourse locus (`yaw_deg`) so pronouns and verbs visually point to or agree with distinct spatial referents.

---

## 15. Sign JSON Schema 2.0.0 & 774-Sign Inventory (`signs/`)

The sign inventory currently contains **774** validated playable sign JSON files:
- **`748` top-level lexical signs** in `d:\sign interpretor\signs\*.json` (indexed in `signs/manifest.json`, Manifest Version `2.5.0`).
- **`26` two-handed ISL fingerspelling letters** in `d:\sign interpretor\signs\alphabet\a.json` through `z.json`.

### 15.1 Exact Sign JSON Schema (`schema_version: "2.0.0"`)

```json
{
  "schema_version": "2.0.0",
  "sign_id": "trip",
  "metadata": {
    "display_name": "Trip",
    "gloss": "TRIP",
    "language": "ISL",
    "lexical_type": "Travel noun",
    "validation_status": "IMPLEMENTATION_PENDING_LINGUISTIC_REVIEW",
    "source": {
      "organization": "ISLRTC",
      "portal": "Indian Sign Language Research and Training Centre",
      "url": "https://divyangjan.depwd.gov.in/islrtc/"
    },
    "notes": "ISLRTC Travel Vocabulary. Dominant bent V-hand arcs forward from chest/shoulder and returns cleanly.",
    "unit_system": "degrees",
    "provenance_tier": "islrtc_reference_parametric"
  },
  "motion": {
    "status": "playable",
    "duration_ms": 1150,
    "dominant_hand": "right",
    "return_to_neutral": true,
    "transition_hints": {
      "safe_transition": "neutral",
      "direct_blend_supported": false
    },
    "involved_bones": ["Bip001_R_UpperArm", "Bip001_R_Forearm", "Bip001_R_Hand"],
    "keyframes": [
      {
        "time_ms": 0,
        "label": "Neutral",
        "easing": "easeInOutQuad",
        "rotations": {
          "Bip001_R_UpperArm": { "x": 0, "y": 0, "z": 0 },
          "Bip001_R_Forearm": { "x": 0, "y": 0, "z": 0 },
          "Bip001_R_Hand": { "x": 0, "y": 0, "z": 0 }
        },
        "finger_curls": { "thumb": 0, "index": 0, "middle": 0, "ring": 0, "pinky": 0 }
      }
    ]
  }
}
```

For two-handed signs (`"dominant_hand": "both"`), `finger_curls` supports `{ "right": { ... }, "left": { ... } }` so each hand can form an independent handshape (e.g., `six` = left open-5 + right index-1; `seven` = left open-5 + right V-2; `phrase` = left flat-B + right curved-C).

### 15.2 Global 3D FK & Visual Distinctness Guarantees

All `774` signs have been audited and calibrated using:
- `tools/sync_and_validate_signs_manifest.mjs` (`npm.cmd run validate:signs`): `748 / 748` valid.
- `tools/test_h46_comprehension_and_spatial_audit.mjs`: `0 exact rotation-duplicate groups` across `748` signs.
- `tools/audit_all_767_fk.mjs`: evaluates every sign on the live `Avatar_Boy_Gun_AetherShadow.fbx` rig in headless Chrome — `0` behind-torso (`z < 0.08`), `0` below-waist (`y < 0.90`), and `0` inside-torso collisions across all `774` signs.
- `tools/optimize_767_3d_distinctness.mjs` & `tools/fix_remaining_bench_3d_collisions.mjs`: separates signs across `16` 3D chest/shoulder/lateral/forward zones, wrist orientations, and strokes so visually distinct words do not collapse to the same silhouette.

---

## 16. Testing, Quality Assurance, Extension Coexistence & Troubleshooting

### 16.1 Automated Test & Verification Matrix

| Suite / Tool | Scope | Verified Result |
|---|---|---|
| `npm.cmd run validate:signs` | Manifest sync & schema 2.0.0 validation | `748 / 748` valid signs (`Manifest Version: 2.5.0`) |
| `node tools/test_h46_comprehension_and_spatial_audit.mjs` | Rotation uniqueness, spatial locus, NMM 3D actuation | `5 / 5 passed` |
| `npm.cmd test` | `tools/avatar_viewer/*.test.mjs` + `extension/**/*.test.mjs` | `115 / 115` passed (`0` failed, `0` skipped) |
| `node tools/audit_all_767_fk.mjs` | Real 3D FK bounds & collision audit on `Avatar_Boy_Gun_AetherShadow.fbx` | `774` evaluated, `0` issues |
| `node tools/verify_web_app.mjs` | Real Chrome 158 split-screen E2E across `sCiG6rlk2Bc`, `y8tFSuOMAqQ`, `B-zN3MbwFTg` | `extensionOverlayPresent: false`, `consoleErrors: []` |

### 16.2 Extension Coexistence (`extension/manifest.json`)

When the Chrome extension is loaded in Chrome simultaneously with Web Studio:
- `extension/manifest.json` explicitly excludes `/web/*` in `content_scripts[0].exclude_matches` (`http://localhost/web/*`, `http://127.0.0.1/web/*`, `http://localhost/*/web/*`, `http://127.0.0.1/*/web/*`).
- As a result, `#isl-accessibility-overlay-root` is never mounted on `/web/index.html`, while YouTube tabs continue to use the extension overlay via the exact same port `8000` server.

### 16.3 Troubleshooting Quick Reference

| Symptom | Root Cause | Exact Fix |
|---|---|---|
| `Unable to bind the local viewer to 127.0.0.1:8000` | Another `run_avatar_viewer.py` process already owns port `8000` | Check `http://127.0.0.1:8000/health` or stop the existing Python process before relaunching |
| `#gpu-status` shows CUDA error / `cublas64_12.dll` missing | CTranslate2 CUDA DLLs or NVIDIA driver not active | Verify `nvidia-smi` works and `.venv` has `ctranslate2` + `faster-whisper` installed |
| `403 Request origin is not allowed` from Chrome extension | `--extension-id` omitted or mismatched with `chrome://extensions` ID | Restart `run_avatar_viewer.py` with `--extension-id <32-char-id>` |
| Edited `signs/*.json` not reflected in Web Studio | Browser cached page or old manifest | Hard-refresh (`Ctrl+F5`) `http://127.0.0.1:8000/web/index.html`; `/signs/bundle.json` uses `Cache-Control: no-store` and backend auto-invalidates via `_translation_implementation_hash()` |
| Avatar pauses on `Aether Ready` without signing | YouTube video is paused/cued (`YT.PlayerState.CUED` / `PAUSED`) | Press Play on the YouTube player; signing triggers only while `YT.PlayerState.PLAYING` |
| Human Deaf / ISL validation status | Automated 3D FK & rules verified, human Deaf review pending | Remains `PENDING_DEAF_COMMUNITY_REVIEW` until signed off by qualified Deaf / ISL linguists |

---

## Appendix A — Complete Line-by-Line Walkthrough of `web/app.js`

This appendix documents every module import, state variable, DOM binding, Three.js helper, YouTube synchronization handler, and diagnostic method inside `d:\sign interpretor\web\app.js`.

### A.1 ES Module Imports (`web/app.js` Lines 1–8)

```javascript
import * as THREE from '/extension/vendor/three/three.module.min.js';
import { OrbitControls } from '/extension/vendor/three/addons/controls/OrbitControls.js';
import { FBXLoader } from '/extension/vendor/three/addons/loaders/FBXLoader.js';
import { SignLibrary } from '/extension/viewer/engine/SignLibrary.js';
import { SignAnimationPlayer } from '/extension/viewer/engine/SignAnimationPlayer.js';
import { SignScheduler } from '/extension/viewer/engine/SignScheduler.js';
import { setAvatarCameraView } from '/extension/viewer/engine/AvatarCameraView.mjs';
import { correctNonFiniteHelperBoneRotations } from '/extension/viewer/engine/NonFiniteHelperBoneCorrection.mjs';
```

Each import serves a strict architectural role:
1. `three.module.min.js`: Provides `Scene`, `WebGLRenderer`, `PerspectiveCamera`, `AmbientLight`, `HemisphereLight`, `DirectionalLight`, `Vector3`, `MathUtils`, `SRGBColorSpace`, and `ACESFilmicToneMapping`.
2. `OrbitControls.js`: Lets users rotate, pan, or zoom the 3D avatar camera with smooth damping (`enableDamping = true`, `dampingFactor = 0.08`).
3. `FBXLoader.js`: Parses binary `/Avatar_Boy_Gun_AetherShadow.fbx` and resolves relative texture paths under `/Avatar_Boy_Gun_AetherShadow/`.
4. `SignLibrary.js`: Preloads `/signs/bundle.json` (with fallback to `/signs/manifest.json`) and synthesizes `fs_<word>` fingerspelling definitions.
5. `SignAnimationPlayer.js`: Drives per-frame Euler interpolation, finger curls, 200 ms co-articulation blending, and NMM/spatial spine+head offsets.
6. `SignScheduler.js`: Serializes queued signs per cue, computes dynamic tempo scaling, prevents duplicate `eventId` playback, and emits lifecycle events.
7. `AvatarCameraView.mjs`: Configures camera position and `OrbitControls.target` for `half` (upper-body signing focus) vs `full` (full-body avatar framing).
8. `NonFiniteHelperBoneCorrection.mjs`: Repairs any NaN or infinite rotations on FBX helper bones immediately after model load.

### A.2 DOM Element Bindings (`web/app.js` Lines 10–35)

| Variable | Element ID | Role in UI |
|---|---|---|
| `workspaceEl` | `#workspace` | Main 2-column grid container (`data-stage-size`, `.swapped`) |
| `canvas` | `#aether-canvas` | WebGL drawing surface inside `#avatar-stage` |
| `loadingEl` | `#aether-loading` | Overlay shown until `viewerReady = true` |
| `hudEl` | `#web-hud` | Bottom stage pill showing active word, language, speed, and view mode |
| `fsBannerEl` | `#fs-banner` | High-contrast fingerspelling banner (`FINGERSPELLING: W · O · R · D`) |
| `stageGrammarEl` | `#stage-grammar-pill` | Stage-top NMM/spatial pill (`Negation · Headshake`, `WH-Question`, etc.) |
| `cueProgressFill` | `#cue-progress-fill` | Horizontal progress bar (`0%..100%`) tracking position inside active cue |
| `stageEl` | `#avatar-stage` | Avatar stage container (`data-backdrop="dark\|slate\|warm"`) |
| `aetherDot` | `#aether-dot` | Green LED (`class="ok"`) once 3D rig and sign library are ready |
| `gpuDot` | `#gpu-dot` | Green LED (`class="ok"`) when `GET /health` confirms CUDA GPU |
| `gpuStatusEl` | `#gpu-status` | Displays `GPU: NVIDIA GeForce RTX 4050 Laptop GPU (float16)` |
| `jobBadge` | `#job-badge` | Displays `IDLE`, `PROCESSING`, `DOWNLOADING_AUDIO`, `TRANSCRIBING`, `TRANSLATING`, `READY · N CUES`, or `ERROR` |
| `cueTimeEl` | `#cue-time` | Live `M:SS.d` clock formatted by `formatTime()` |
| `cueNmmEl` | `#cue-nmm` | NMM badge inside `.cue-meta` |
| `cueEnglishEl` | `#cue-english` | Current spoken English sentence |
| `cueNextEl` | `#cue-next` | Upcoming cue preview (`Next (M:SS.d): ...`) |
| `cueGlossEl` | `#cue-gloss` | Container for interactive `.gloss-pill` tokens |
| `cueTimelineEl` | `#cue-timeline` | Collapsible scrollable list of all cues in the loaded video |
| `presetsEl` | `#video-presets` | Container for preset + `localStorage` saved video chips |
| `statSignEl` | `#stat-sign` | Active `sign_id` readout (`—` when idle) |
| `statQueueEl` | `#stat-queue` | Remaining `signScheduler.queue.length` |
| `statVRateEl` | `#stat-vrate` | Active YouTube playback rate (`1.00x` or `0.60x`) |
| `statARateEl` | `#stat-arate` | Effective avatar playback speed (`player.playbackSpeed.toFixed(2) + 'x'`) |
| `urlInput` | `#youtube-url` | Text input for pasting YouTube URLs or 11-char IDs |
| `btnLoad` | `#btn-load` | Submit button (`Load & Translate` / `Translating…`) |

### A.3 Runtime State Variables (`web/app.js` Lines 36–60)

- `DEFAULT_VIDEOS`:
  1. `{ id: 'sCiG6rlk2Bc', label: '1. Verb Tenses (sCiG6rlk2Bc)' }`
  2. `{ id: 'y8tFSuOMAqQ', label: '2. How to Vlog (y8tFSuOMAqQ)' }`
  3. `{ id: 'B-zN3MbwFTg', label: '3. Journey & Trip (B-zN3MbwFTg)' }`
- `currentViewMode`: `'half'` | `'full'` (default `'half'`).
- `autoSlowEnabled`: `true` | `false` (default `true`).
- `userPacing`: `0.8` | `1.0` | `1.2` (default `1.0`).
- `backdropMode`: `'dark'` | `'slate'` | `'warm'` (default `'dark'`).
- `stageSizeMode`: `'balanced'` (`460px`) | `'focus'` (`540px`) | `'compact'` (`380px`).
- `viewerReady`: becomes `true` after `Avatar_Boy_Gun_AetherShadow.fbx` and `SignLibrary.preloadBundle()` finish.
- `currentCues`: array of validated cues returned by `ISLYouTubeCueManifest.buildYoutubeCueManifest()`.
- `currentJobId`: backend job ID string (e.g., `yt_sCiG6rlk2Bc_cabf5b4f2d2a`).
- `currentVideoId`: active 11-char YouTube video ID.
- `activeCueIndex`: index into `currentCues` of the cue currently queued (`-1` when none).
- `activeCueOccCursor`: index into `.gloss-pill` elements so repeated occurrences of the same sign highlight sequentially from left to right.
- `cueActivationSeq`: monotonically incremented integer on every `enqueueCue()` call so `↺ Replay`, backward seeks, and repeated entries receive unique `eventId`s.
- `lastVideoTime`: previous `ytPlayer.getCurrentTime()` sample used to detect seeks (`Math.abs(t - lastVideoTime) > 1.1`).
- `slowHoldUntilMs`: timestamp (`Date.now()`) until which `Auto 0.6x` holds `targetRate = 0.6` to prevent rapid oscillation.

### A.4 Three.js Render Loop & Scheduler Connection (`initAether` & `animate`)

1. `initAether()` queries `GET /health`, updating `#gpu-dot` and `#gpu-status`.
2. Instantiates `SignLibrary({ basePath: '/signs' })` and `FBXLoader`.
3. Loads `/Avatar_Boy_Gun_AetherShadow.fbx`, calls `correctNonFiniteHelperBoneRotations(fbx)`, scales/centers model, calls `buildRigMaps(fbx)`, and adds `fbx` to `scene`.
4. Preloads all signs via `await signLibrary.preloadBundle('/signs/bundle.json', '/signs/manifest.json')`.
5. Instantiates `SignAnimationPlayer(fbx, bonesMap)` and `SignScheduler(signPlayer, signLibrary, bonesMap, onStateChange, onLifecycleEvent)`:
   - On `playback_start`:
     - Calls `advanceGlossCursor(entry.id)` to highlight the matching `.gloss-pill`.
     - If `entry.id.startsWith('fs_')`, displays `#fs-banner` with uppercase spaced letters (`FINGERSPELLING: B · R · I · A · N`).
     - Otherwise hides `#fs-banner`.
     - Calls `updateHud()`.
   - On `playback_end` / `playback_cancelled`:
     - Calls `updateHud()` and clears `#fs-banner` when idle.
6. `animate(now)` runs via `requestAnimationFrame`:
   - Computes `deltaMs = Math.min(100, now - lastFrameTime)`.
   - Calls `signPlayer?.update(deltaMs)`.
   - Calls `controls.update()`.
   - Calls `renderer.render(scene, camera)`.

### A.5 YouTube Player Lifecycle & Seek Synchronization

1. **`createOrLoadYtPlayer(videoId)`:**
   - If `ytPlayer` already exists: calls `ytPlayer.stopVideo?.()` then `ytPlayer.cueVideoById(videoId)` and resolves immediately.
   - If `ytPlayer` does not yet exist: mounts `new window.YT.Player('yt-player', { videoId, playerVars: { autoplay: 0, playsinline: 1, rel: 0, modestbranding: 1 }, events: { onReady, onStateChange } })`.
   - `onStateChange`: pauses `signScheduler` on `PAUSED` or `BUFFERING`, and resumes `signScheduler` on `PLAYING`.
   - If `window.YT?.Player` is not yet defined when `createOrLoadYtPlayer` runs, installs an `onYouTubeIframeAPIReady` hook AND polls every `250 ms` until `window.YT?.Player` becomes available.
2. **`jumpCue(delta)`:**
   - Computes `targetIdx = clamp((activeCueIndex < 0 ? 0 : activeCueIndex) + delta, 0, currentCues.length - 1)`.
   - Calls `ytPlayer.seekTo(currentCues[targetIdx].start + 0.05, true)` and `ytPlayer.playVideo?.()`.
3. **Keyboard Shortcuts:**
   - `R` / `r`: triggers `#btn-replay-cue` (`signScheduler.cancel(); signScheduler.resume(); enqueueCue(...)`) unless focus is in `#youtube-url`.
   - `ArrowLeft`: `jumpCue(-1)`.
   - `ArrowRight`: `jumpCue(1)`.

---

## Appendix B — Complete Backend HTTP, Pipeline & ASR Reference

### B.1 HTTP Response Status Codes (`tools/run_avatar_viewer.py`)

| Status | Endpoint(s) | Condition |
|---|---|---|
| `200 OK` | `GET /health`, `/asr/status`, `/signs/bundle.json`, `/youtube/status/<id>`, `/youtube/result/<id>`, `POST /asr/*`, `POST /save_sign`, `POST /report_diagnostics` | Request succeeded and passed local host/origin checks |
| `202 Accepted` | `POST /youtube/process` | Valid YouTube URL accepted into `YouTubeJobManager` queue |
| `204 No Content` | `OPTIONS *` | Valid CORS or Private-Network-Access preflight |
| `302 Found` | `GET /` | Redirects root browser visit to `/tools/avatar_viewer/index.html` |
| `400 Bad Request` | `POST /youtube/process`, `/asr/*`, `/save_sign`, `/report_diagnostics` | Malformed JSON, invalid URL, disallowed `CPU_TEST_ONLY`, or schema error |
| `403 Forbidden` | Any `GET`/`POST`/`OPTIONS` | Invalid `Host` header or unauthorized `Origin` (e.g., wrong `--extension-id`) |
| `404 Not Found` | `GET /youtube/status/<id>`, `/youtube/result/<id>`, `GET /*` | Unknown `job_id`, directory listing attempt, or blocked path in `BLOCKED_PATH_PARTS` |
| `409 Conflict` | `GET /youtube/result/<id>`, `POST /save_sign` | Job not yet `READY`, or sign file exists without `X-Overwrite-Sign: true` |
| `500 Internal Server Error` | `POST /youtube/process`, `GET /youtube/result/<id>`, `POST /save_sign` | Unexpected worker failure or atomic file write `OSError` |

### B.2 `POST /youtube/process` Request & Polling Sequence

**1. Submit Job:**
```http
POST /youtube/process HTTP/1.1
Host: 127.0.0.1:8000
Content-Type: application/json

{"url":"https://www.youtube.com/watch?v=B-zN3MbwFTg"}
```
Response (`202 Accepted`):
```json
{"job_id": "yt_B-zN3MbwFTg_9a1c3f8b2d4e", "state": "QUEUED"}
```

**2. Poll Status (`400 ms` loop in `web/app.js`):**
```http
GET /youtube/status/yt_B-zN3MbwFTg_9a1c3f8b2d4e HTTP/1.1
Host: 127.0.0.1:8000
```
Response (`200 OK`):
```json
{
  "job_id": "yt_B-zN3MbwFTg_9a1c3f8b2d4e",
  "video_id": "B-zN3MbwFTg",
  "url": "https://www.youtube.com/watch?v=B-zN3MbwFTg",
  "stage": "TRANSCRIBING",
  "progress": 0.55,
  "started_at": 1733900000.12,
  "finished_at": null,
  "error": null,
  "title": "Journey and Trip - English In A Minute"
}
```

**3. Fetch Completed Result:**
```http
GET /youtube/result/yt_B-zN3MbwFTg_9a1c3f8b2d4e HTTP/1.1
Host: 127.0.0.1:8000
```
Response (`200 OK`) returns `{ "job_id": "...", "state": "READY", "result": { ... } }` containing `metadata`, `transcript.segments[]`, and `translation.translated_segments[]`.

### B.3 `GET /health` Response Structure

```json
{
  "ok": true,
  "pid": 14820,
  "port": 8000,
  "uptime_seconds": 42.18,
  "asr": {
    "execution_mode": "GPU_REQUIRED",
    "device_index": 0,
    "audio_duration_ms": 0.0,
    "first_partial_latency_ms": null,
    "final_latency_ms": null,
    "last_partial": "",
    "last_final": "",
    "last_rtf": null,
    "fallback_reason": null
  },
  "gpu": {
    "available": true,
    "device_index": 0,
    "compute_type": "float16",
    "gpu_name": "NVIDIA GeForce RTX 4050 Laptop GPU"
  }
}
```

### B.4 `tools/youtube_pipeline/youtube_ingest.py` Security & Determinism Rules

1. **No Video Downloads:** `yt-dlp` extracts audio-only streams (`bestaudio`), saving bandwidth and disk space.
2. **16 kHz Mono PCM WAV:** `ffmpeg` normalizes sample rate (`16000` Hz), channel count (`1`), and sample format (`pcm_s16le`) for optimal Whisper accuracy.
3. **Structured Subprocess Invocation:** Every `yt-dlp`, `ffmpeg`, and `node` call passes explicit argument lists (`shell=False`), preventing command injection from crafted video titles or URLs.
4. **Atomic Persistence:** `_atomic_write_text()` writes to a hidden temp file in the destination directory, calls `flush()` + `os.fsync()`, and swaps via `os.replace()`, ensuring partial writes never corrupt cached transcripts or translations if the process is interrupted.
5. **Implementation-Hashed Translation Cache:** Any edit to `translate_segments.mjs`, `SemanticUnderstandingEngine.js`, `ISLFingerspelling.js`, `EnglishToISLTranslator.js`, or any `signs/*.json` changes `_translation_implementation_hash()`, forcing automatic re-translation on the next `/youtube/process` request while reusing the cached Whisper transcript when `_transcript_content_hash()` is unchanged.

---

## Appendix C — English-to-ISL Translation Engine Deep-Dive

This appendix documents how spoken English text is transformed into ISL glosses, non-manual markers, spatial plans, and sign IDs inside `tools/avatar_viewer/EnglishToISLTranslator.js`, `tools/avatar_viewer/SemanticUnderstandingEngine.js`, and `tools/avatar_viewer/ISLFingerspelling.js`.

### C.1 Why Literal Word-for-Word English Signing Fails

Indian Sign Language (ISL) is an independent natural language with its own syntax, morphology, and spatial grammar — not "English on the hands." Literal English word order creates unnatural calques and loses critical grammatical information:
- English uses auxiliaries (`is`, `am`, `are`, `will`, `have`, `do`) and articles (`a`, `an`, `the`) that do not map 1-to-1 to ISL lexical signs.
- ISL places **negation** (`NOT`, `NEVER`, `NO`) and **WH-question words** (`WHAT`, `WHERE`, `WHEN`, `WHY`, `WHO`, `HOW`) toward the **clause-final** position, accompanied by **Non-Manual Markers (NMM)** such as headshake or brow furrow.
- ISL establishes **spatial loci** in front of the signer for third-person referents and shifts/rotates the torso toward those loci for coreference and verb agreement.

### C.2 Stage-by-Stage Execution of `EnglishToISLTranslator.translate()`

1. **Input Sanitization & Contraction Expansion:**
   - Normalizes Unicode (`NFC`) and punctuation.
   - Expands English contractions (`I'm` → `I am`, `you're` → `you are`, `they've` → `they have`, `don't` → `do not`, `can't` → `cannot`, `let's` → `let us`).
2. **Clause-Type & Polarity Detection (`SemanticUnderstandingEngine.js`):**
   - Inspects trailing punctuation (`?`), WH-interrogatives, negative adverbs/auxiliaries (`not`, `never`, `no`, `nothing`, `none`, `neither`), modals (`can`, `should`, `must`, `may`, `might`), and temporal adverbs (`yesterday`, `today`, `tomorrow`, `past`, `present`, `future`, `now`, `already`).
   - Emits structured `non_manual_markers`:
     - `NEGATION` / `NMM-NEG-HEADSHAKE`
     - `WH_QUESTION`
     - `YES_NO_QUESTION`
3. **Multi-Word Idiom & Set-Phrase Substitution:**
   - Matches contiguous multi-word spans before single-token lookup so idioms are translated by meaning rather than literal word pieces (e.g., `"in order to"` → `['REASON']`, `"what do you"` → `['YOU', 'WHAT']`, `"by the way"`, `"a lot of"` → `['MANY']`, `"for example"` → `['EXAMPLE']`).
4. **Clause Reordering (Topic / Time / Subject / Object / Verb / Negation / WH):**
   - Places temporal expressions (`YESTERDAY`, `TOMORROW`, `WEEKEND`, `NOW`, `FUTURE`, `PAST`) cleanly in topic/time-anchor position.
   - Retains lexical `DO` when it is the main action (`"What do you do?"`) while removing purely dummy English `do`-support (`"Do you like..."` → `YOU LIKE [YES_NO_QUESTION]`).
   - Moves clause negation (`NOT`) and WH-words (`HOW`, `WHAT`, `WHY`, `WHEN`, `WHERE`, `WHO`) to clause-final position.
5. **Lexical Resolution & Lemmatization (`LEXICON`):**
   - Maps singular/plural/tense/participle variants to canonical sign IDs (`studies`/`studied`/`studying` → `STUDY`, `walks`/`walked` → `WALK`, `asks` → `ASK`, `takes` → `TAKE`, `plane`/`planes` → `AIRPLANE`, `trips` → `TRIP`, `holidays` → `HOLIDAY`, `buses` → `BUS`, `compared` → `COMPARE`, `phrases` → `PHRASE`).
   - Maps semantic synonyms where appropriate (`cause`/`causes` → `REASON`, `refer`/`refers` → `POINT`, `camping`/`camp` → `CAMPING`).
6. **Proper Name & Number Handling:**
   - Proper nouns (e.g., `Brian`, `Wiles`, `London`, `Chicago`, `Mexico`, `Sean`, `Sian`) map to `FS_<UPPER>` (`fs_<lower>`), triggering `ISLFingerspelling.js` + `#fs-banner` + `Auto 0.6x` slowdown.
   - Numbers map to dedicated number signs (`one`..`ten`, `twenty`, `hundred`, `million`, `crore`) or composed digits.
7. **Playability & Evidence Gate (`SIGN_AVAILABILITY`):**
   - Checks every resolved gloss against `SIGN_AVAILABILITY`.
   - Playable signs go into `playable_signs`.
   - Explicitly gated signs (e.g., `do: { playable: false, reason: 'REFERENCE_MOTION_MISMATCH_PENDING' }`, or ASL-adapted signs marked `{ playable: false, language: 'ASL', reason: 'NON_ISL_MOTION_PENDING' }` when filtered) are logged in `unavailable_concepts` so diagnostics never lie about coverage.
   - Unmapped words are logged in `unknown_terms`.

### C.3 Real Verified Translation Traces Across All 3 Preset Videos

#### Example 1 — Video 1 (`sCiG6rlk2Bc`: *Learn All English Verb Tenses*)
- **Segment (`0.00s -> 6.64s`):**
  - *English:* `"Hi, I'm Brian Wiles, and in this video, I'm going to explain how to use all 12 tenses in English."`
  - *ISL Gloss:* `HEY · I · FS_BRIAN · FS_WILES · THIS · VIDEO · I · WILL · EXPLAIN · HOW · DO · ALL · TEN · TWO · TIME · FS_ENGLISH`
  - *Behavior:* `Auto 0.6x` slows video to `0.60x` because `fs_brian`, `fs_wiles`, `fs_english` are queued; `SignScheduler` renders `fs_brian` and `fs_wiles` at `0.69x` while displaying `FINGERSPELLING: B · R · I · A · N` and `FINGERSPELLING: W · I · L · E · S`.
- **Segment (`102.0s -> 105.0s`):**
  - *English:* `"They have never been to Mexico."`
  - *ISL Gloss:* `THEY · HAVE · FS_MEXICO · NOT`
  - *NMM:* `NEGATION` (`Negation · Headshake` badge + sinusoidal `Bip001_Head.y` headshake).

#### Example 2 — Video 2 (`y8tFSuOMAqQ`: *How to Vlog as a Beginner*)
- **Segment (`20.0s -> 26.2s`):**
  - *English:* `"But the entire creative process for vlogging has definitely gotten a lot easier over the years, so today, I wanted to share some advice about that."`
  - *ISL Gloss:* `BUT · ALL · ART · STEP · VIDEO · VERY · MORE · EASY · MANY · YEAR · BECOME · FINISH · TODAY · I · SOME · ADVICE · WANT · SHARE · THAT`
  - *Behavior:* High-density sentence triggers `Auto 0.6x` (`0.60x` video, `1.32x` max avatar speed), keeping every sign readable without exceeding `1.32x`.

#### Example 3 — Video 3 (`B-zN3MbwFTg`: *Journey and Trip - English In A Minute*)
- **Segment (`13.84s -> 21.36s`):**
  - *English:* `"So, when you move from one place to another by car, plane, train, bus,"`
  - *ISL Gloss:* `WHEN · YOU · ONE · PLACE · OTHER · CAR · AIRPLANE · TRAIN · BUS · MOVE`
  - *Coverage:* `unknown_terms: 0` (after adding `bus.json` and mapping `plane` → `AIRPLANE`).
- **Segment (`25.36s -> 33.52s`):**
  - *English:* `"A trip is also a noun but usually refers to more than one journey and the time you spend in a place."`
  - *ISL Gloss:* `TRIP · ALSO · NOUN · BUT · USUALLY · POINT · MORE · ONE · JOURNEY · TIME · YOU · SPEND · PLACE`
  - *Coverage:* Uses newly authored `trip.json` and `noun.json` with `0` unknown terms.

---

## Appendix D — 3D Skeleton, Forward Kinematics & Animation Math

### D.1 Complete Arm, Spine, Head, and Finger Bone Map (`Avatar_Boy_Gun_AetherShadow.fbx`)

`Avatar_Boy_Gun_AetherShadow.fbx` contains `243` bones. The active signing hierarchy consists of:

| Anatomical Region | Right Side Bone Name | Left Side Bone Name | Primary Signing Role |
|---|---|---|---|
| Torso / Spine | `Bip001_Spine1` | *(shared)* | Spatial locus yaw (`spatialYawDeg`) |
| Neck / Head | `Bip001_Head` | *(shared)* | Negation headshake (`y`) & WH-question pitch (`x`) |
| Clavicle | `Bip001_R_Clavicle` | `Bip001_L_Clavicle` | Subtle shoulder elevation/protraction |
| Upper Arm | `Bip001_R_UpperArm` | `Bip001_L_UpperArm` | Forward lift (`z < 0`), lateral spread (`y`), pitch (`x >= 4°`) |
| Forearm | `Bip001_R_Forearm` | `Bip001_L_Forearm` | Elbow flexion (`z < 0`), pronation/supination (`y`) |
| Wrist / Hand | `Bip001_R_Hand` | `Bip001_L_Hand` | Palm orientation (`x, y, z`) |
| Thumb (3 joints) | `Bip001_R_Finger0`, `01`, `02` | `Bip001_L_Finger0`, `01`, `02` | Thumb flexion (`+Z` curl) |
| Index (3 joints) | `Bip001_R_Finger1`, `11`, `12` | `Bip001_L_Finger1`, `11`, `12` | Index flexion (`+Z` curl) |
| Middle (3 joints) | `Bip001_R_Finger2`, `21`, `22` | `Bip001_L_Finger2`, `21`, `22` | Middle flexion (`+Z` curl) |
| Ring (3 joints) | `Bip001_R_Finger3`, `31`, `32` | `Bip001_L_Finger3`, `31`, `32` | Ring flexion (`+Z` curl) |
| Pinky (3 joints) | `Bip001_R_Finger4`, `41`, `42` | `Bip001_L_Finger4`, `41`, `42` | Pinky flexion (`+Z` curl) |

### D.2 Keyframe Interpolation & Co-Articulation Equations (`SignAnimationPlayer.js`)

1. **Keyframe Selection:** Given `currentTimeMs` and `keyframes[0..N-1]`, finds `k0` and `k1` such that `k0.time_ms <= currentTimeMs <= k1.time_ms`, and normalized progress:
   $$u = \frac{\text{currentTimeMs} - k_0.\text{time\_ms}}{\max(1, k_1.\text{time\_ms} - k_0.\text{time\_ms})}$$
2. **Easing (`easeInOutQuad` / `linear`):** Applies smooth ease curve $e(u)$ to $u$.
3. **Bone Euler Offset Application:**
   For each bone in `rotations`, converts authored degree offsets `(dx, dy, dz)` to radians and adds to the FBX rest rotation `rest`:
   $$\mathbf{r}_{\text{bone}} = \mathbf{r}_{\text{rest}} + \frac{\pi}{180} \Big( \mathbf{d}_0 + e(u)(\mathbf{d}_1 - \mathbf{d}_0) \Big)$$
4. **Finger Curl Application:**
   For each finger `f` in `{thumb, index, middle, ring, pinky}` on hand `side`:
   $$c = c_0[f] + e(u)(c_1[f] - c_0[f])$$
   $$\theta_{\text{curl}} = \left(\frac{c}{100}\right) \times 0.75\text{ rad}$$
   Applied to every bone segment in `HandRig[side][f]` as `b.rotation.z = rest.z + theta_curl`.
5. **Co-Articulated Entry Blend (`entryBlendMs = 200`):**
   During `currentTimeMs < 200` when `entryFromPose` is provided:
   $$\alpha = \text{easeInOutCubic}\left(\frac{\text{currentTimeMs}}{200}\right)$$
   $$\mathbf{r}_{\text{final}} = \text{lerp}(\mathbf{r}_{\text{entryFromPose}}, \mathbf{r}_{\text{target}}, \alpha)$$
   This prevents the avatar's arms from snapping down to neutral hips between consecutive words inside the same sentence.

### D.3 `AvatarCameraView.mjs` Camera Presets

- **`half` (Upper-Body Signing Focus — Default):** Positions camera closer to chest/face (`y` centered near torso/head) so finger handshapes (`1..5`, `A..Z`, `C`, `O`, `F`, `L`, `V`) and NMM head movements fill the stage clearly.
- **`full` (Full-Body View):** Pulls camera back along `+Z` to frame the full standing Aether avatar from head to boots, useful for inspecting whole-body posture and spatial torso yaw.

### D.4 `NonFiniteHelperBoneCorrection.mjs`

Some FBX exports contain helper/IK bones with `NaN` or `Infinity` Euler components at bind time. `correctNonFiniteHelperBoneRotations(fbx)` traverses all bones once on load and resets any non-finite `.x/.y/.z` rotation component to `0`, preventing WebGL skinning matrix collapse.

---

## Appendix E — Web UI Styling (`web/styles.css`) & Engineering Tooling Reference

### E.1 CSS Design Tokens & Deaf-UX Contrast Palette (`web/styles.css`)

`web/styles.css` defines CSS custom properties on `:root` (`color-scheme: dark`) designed specifically so light-toned avatar hands (`#e8c4b0` / `#ffffff` sleeves) and animated fingers remain high-contrast against the stage:

| CSS Variable | Hex / Value | Purpose |
|---|---|---|
| `--bg` | `#070b12` | Deep navy-black viewport background |
| `--panel` | `rgba(17, 24, 39, 0.94)` | Translucent card surface for `.cue-panel` & `.avatar-pane` |
| `--panel-2` | `#161f30` | Secondary button and control bar surface |
| `--border` | `rgba(148, 163, 184, 0.17)` | Subtle structural hairline dividers |
| `--text` | `#f8fafc` | High-contrast primary English text & HUD labels |
| `--muted` | `#94a3b8` | Secondary timestamps & telemetry captions |
| `--accent` | `#7c3aed` | Active preset chip, focus ring, and `Auto 0.6x` toggle |
| `--accent-glow` | `rgba(124, 58, 237, 0.45)` | Active gloss-pill & input focus halo |
| `--green` | `#22c55e` | Connected GPU LED, Aether Ready LED, and `READY` badge |
| `--amber` | `#fde68a` | Fingerspelling banner highlight |
| `--cyan` | `#38bdf8` | NMM grammar indicator pill |

### E.2 Split-Screen Grid & Stage Width Modes

- `.workspace`:
  - `data-stage-size="balanced"` (default): `grid-template-columns: 1fr 460px`
  - `data-stage-size="focus"`: `grid-template-columns: 1fr 540px`
  - `data-stage-size="compact"`: `grid-template-columns: 1fr 380px`
- `.workspace.swapped` (`⇄` button): flips column order so Deaf users who prefer the 3D signer on the left and video on the right can swap sides instantly without reloading the video or losing playback position, calling `resizeRenderer()` to update `camera.aspect` and `renderer.setSize()`.
- `#avatar-stage[data-backdrop="dark|slate|warm"]`: cycles stage contrast backdrop between deep navy (`dark`), cool slate (`slate`), and warm charcoal (`warm`).

### E.3 Interactive Gloss Strip & Timeline Drawer

- `.gloss-pill`: renders each ISL token in the active cue as an individual clickable button.
  - `.gloss-pill.is-active`: lit with `--accent` border and `--accent-glow` as `SignScheduler` emits `playback_start`.
  - `.gloss-pill.is-past`: dimmed once `advanceGlossCursor()` moves past that token occurrence.
  - Clicking any `.gloss-pill` cancels the current cue queue and plays that single sign at `1.0x` so Deaf viewers or reviewers can inspect any word on demand.
- `#cue-timeline`: toggled by `#btn-toggle-timeline`, lists every timestamped cue (`M:SS` + English text + gloss summary), highlighting the active row and jumping/playing on click.

### E.4 Complete Repository Engineering & Verification Tooling

| Script Path | Purpose | How It Works |
|---|---|---|
| `tools/run_avatar_viewer.py` | Local HTTP + GPU ASR + YouTube backend | Loopback server on `127.0.0.1:8000` serving static assets and APIs |
| `tools/youtube_pipeline/youtube_ingest.py` | YouTube audio ingest & caching | `yt-dlp` audio -> `ffmpeg` 16 kHz WAV -> GPU Whisper -> Node translation -> atomic JSON cache |
| `tools/youtube_pipeline/translate_segments.mjs` | Segment coalescing & translation bridge | Merges split phrases (`coalesceIncompleteSegments`) and calls `EnglishToISLTranslator` |
| `tools/sync_and_validate_signs_manifest.mjs` | Sign library validator | Checks schema `2.0.0` across `signs/*.json` and rewrites `signs/manifest.json` |
| `tools/test_h46_comprehension_and_spatial_audit.mjs` | Linguistic & uniqueness audit | Verifies `0` rotation duplicates, spatial locus planning, NMM transport, and 3D spine/head actuation |
| `tools/audit_all_767_fk.mjs` | Full 3D FK world-space audit | Launches Chrome 158, calls `window.AetherWeb.evalPose()` on all `774` signs, checks `rHand`/`lHand` bounds |
| `tools/optimize_767_3d_distinctness.mjs` | 3D signing-space optimizer | Distributes colliding signs across 16 3D chest/shoulder/lateral/forward zones and wrist orientations |
| `tools/fix_remaining_bench_3d_collisions.mjs` | Benchmark collision eliminator | Ensures `0` `< 4.2 cm` same-orientation collisions across all `383` active benchmark signs |
| `tools/create_bzn3_isl_signs.mjs` | Video 3 sign generator | Authors `trip`, `holiday`, `bus`, `camping`, `noun`, `phrase`, `compare` (`schema_version: 2.0.0`) |
| `tools/verify_web_app.mjs` | Live Chrome 158 E2E suite | Tests `sCiG6rlk2Bc`, `y8tFSuOMAqQ`, `B-zN3MbwFTg` live, asserts `0` console errors & `0` extension overlay interference |
| `tools/record_and_verify_signs.mjs` | Live frame recorder | Captures sequential Chrome 158 frames and compiles `artifacts/h56/live_verified_demo.mp4` + contact sheets |

---

## Appendix F — Complete 774-Sign Inventory, 3D FK Coordinates & Benchmark Cue Catalog

The tables below are generated directly from the verified repository files (`signs/*.json`, `signs/alphabet/*.json`, `artifacts/h56/fk_767_full.json`, `artifacts/h56/new_video_B-zN3MbwFTg.json`) so every sign ID, duration, dominant hand, and 3D world-space peak hand coordinate (`rHand`, `lHand` in meters on `Avatar_Boy_Gun_AetherShadow.fbx`) is 100% factual and auditable.

### F.1 Verified 774-Sign 3D Forward-Kinematics & Metadata Table

| # | Sign ID | File Path | Gloss | Hand | Duration (ms) | Keyframes | Peak R_Hand (x, y, z) | Peak L_Hand (x, y, z) |
|---|---|---|---|---|---:|---:|---|---|
| 1 | ability | signs/ability.json | ABILITY | both | 1250 | 5 | [-0.171,1.318,0.34] | [-0.045,1.119,0.311] |
| 2 | able | signs/able.json | ABLE | both | 1200 | 5 | [-0.172,1.279,0.286] | [0.033,1.191,0.302] |
| 3 | absolute | signs/absolute.json | ABSOLUTE | both | 1250 | 5 | [-0.168,1.22,0.326] | [0.003,1.074,0.275] |
| 4 | accomplish | signs/accomplish.json | ACCOMPLISH | both | 1250 | 5 | [-0.179,1.209,0.308] | [0.005,1.091,0.269] |
| 5 | act | signs/act.json | ACT | both | 1050 | 4 | [-0.177,1.439,0.211] | [0.003,1.14,0.293] |
| 6 | action | signs/action.json | ACTION | both | 1250 | 5 | [-0.136,1.189,0.331] | [-0.022,1.066,0.263] |
| 7 | ad | signs/ad.json | AD | both | 1000 | 4 | [-0.164,1.326,0.293] | [0.005,1.136,0.294] |
| 8 | add | signs/add.json | ADD | both | 1250 | 5 | [-0.149,1.189,0.322] | [-0.009,1.11,0.29] |
| 9 | address | signs/address.json | ADDRESS | right | 1000 | 4 | [-0.142,1.353,0.292] | — |
| 10 | advice | signs/advice.json | ADVICE | right | 1200 | 5 | [-0.154,1.336,0.289] | — |
| 11 | afraid | signs/afraid.json | AFRAID | both | 1250 | 5 | [-0.181,1.463,0.162] | [0.042,1.293,0.302] |
| 12 | africa | signs/africa.json | AFRICA | right | 1160 | 5 | [-0.211,1.306,0.302] | — |
| 13 | african | signs/african.json | AFRICAN | right | 1180 | 5 | [-0.193,1.345,0.273] | — |
| 14 | after | signs/after.json | AFTER | both | 1250 | 5 | [-0.172,1.342,0.283] | [-0.007,1.136,0.304] |
| 15 | afternoon | signs/afternoon.json | AFTERNOON | both | 1150 | 4 | [-0.129,1.191,0.32] | [0,1.133,0.303] |
| 16 | again | signs/again.json | AGAIN | both | 1060 | 4 | [-0.146,1.222,0.292] | [0.011,1.126,0.282] |
| 17 | ago | signs/ago.json | AGO | right | 1200 | 5 | [-0.196,1.226,0.353] | — |
| 18 | air | signs/air.json | AIR | both | 1250 | 5 | [-0.176,1.213,0.332] | [0.004,1.095,0.3] |
| 19 | airplane | signs/airplane.json | AIRPLANE | right | 1000 | 4 | [-0.153,1.389,0.222] | — |
| 20 | all | signs/all.json | ALL | both | 1300 | 4 | [-0.108,1.154,0.351] | [0.005,1.14,0.334] |
| 21 | allow | signs/allow.json | ALLOW | both | 1250 | 5 | [-0.145,1.388,0.264] | [-0.021,1.252,0.305] |
| 22 | along | signs/along.json | ALONG | both | 1200 | 5 | [-0.169,1.397,0.227] | [-0.004,1.239,0.29] |
| 23 | already | signs/already.json | ALREADY | both | 950 | 5 | [-0.157,1.236,0.313] | [0.023,1.159,0.313] |
| 24 | also | signs/also.json | ALSO | both | 980 | 5 | [-0.163,1.255,0.298] | [0.009,1.151,0.289] |
| 25 | always | signs/always.json | ALWAYS | right | 1120 | 4 | [-0.17,1.313,0.288] | — |
| 26 | amount | signs/amount.json | AMOUNT | both | 1250 | 5 | [-0.168,1.377,0.269] | [-0.001,1.238,0.316] |
| 27 | analyze | signs/analyze.json | ANALYZE | both | 1300 | 5 | [-0.171,1.393,0.224] | [0.01,1.254,0.292] |
| 28 | angel | signs/angel.json | ANGEL | both | 1300 | 5 | [-0.161,1.24,0.314] | [-0.001,1.144,0.299] |
| 29 | angle | signs/angle.json | ANGLE | both | 1200 | 5 | [-0.168,1.336,0.292] | [-0.01,1.157,0.311] |
| 30 | animal | signs/animal.json | ANIMAL | both | 1250 | 5 | [-0.163,1.258,0.299] | [-0.015,1.135,0.27] |
| 31 | answer | signs/answer.json | ANSWER | right | 1321 | 5 | [-0.188,1.247,0.314] | — |
| 32 | anticipation | signs/anticipation.json | ANTICIPATION | both | 1350 | 5 | [-0.17,1.34,0.287] | [-0.015,1.174,0.3] |
| 33 | anyone | signs/anyone.json | ANYONE | right | 1200 | 5 | [-0.173,1.25,0.335] | — |
| 34 | anything | signs/anything.json | ANYTHING | right | 1200 | 5 | [-0.177,1.255,0.336] | — |
| 35 | apartment | signs/apartment.json | APARTMENT | both | 1100 | 4 | [-0.165,1.271,0.314] | [-0.001,1.159,0.308] |
| 36 | apple | signs/apple.json | APPLE | right | 1200 | 5 | [-0.158,1.341,0.283] | — |
| 37 | arena | signs/arena.json | ARENA | both | 1300 | 5 | [-0.147,1.306,0.281] | [-0.023,1.187,0.273] |
| 38 | around | signs/around.json | AROUND | both | 1120 | 4 | [-0.191,1.249,0.309] | [0.003,1.113,0.287] |
| 39 | art | signs/art.json | ART | both | 1300 | 5 | [-0.163,1.34,0.286] | [-0.004,1.169,0.309] |
| 40 | ask | signs/ask.json | ASK | right | 1150 | 5 | [-0.154,1.181,0.32] | — |
| 41 | attention | signs/attention.json | ATTENTION | both | 1191 | 5 | [-0.19,1.248,0.314] | [-0.009,1.069,0.271] |
| 42 | attract | signs/attract.json | ATTRACT | both | 1250 | 5 | [-0.174,1.451,0.201] | [-0.011,1.254,0.306] |
| 43 | audience | signs/audience.json | AUDIENCE | both | 1400 | 5 | [-0.189,1.304,0.316] | [-0.014,1.099,0.29] |
| 44 | audio | signs/audio.json | AUDIO | right | 1200 | 5 | [-0.192,1.461,0.146] | — |
| 45 | average | signs/average.json | AVERAGE | both | 1200 | 5 | [-0.186,1.288,0.347] | [-0.036,1.102,0.311] |
| 46 | avoid | signs/avoid.json | AVOID | both | 1250 | 5 | [-0.165,1.4,0.252] | [-0.005,1.239,0.313] |
| 47 | aware | signs/aware.json | AWARE | right | 950 | 4 | [-0.158,1.392,0.239] | — |
| 48 | awesome | signs/awesome.json | AWESOME | both | 1300 | 5 | [-0.158,1.284,0.281] | [0.021,1.211,0.294] |
| 49 | back | signs/back.json | BACK | right | 1020 | 5 | [-0.171,1.364,0.312] | — |
| 50 | background | signs/background.json | BACKGROUND | right | 1150 | 4 | [-0.179,1.384,0.242] | — |
| 51 | bad | signs/bad.json | BAD | right | 1020 | 5 | [-0.173,1.349,0.268] | — |
| 52 | ball | signs/ball.json | BALL | both | 1100 | 4 | [-0.186,1.322,0.258] | [-0.002,1.095,0.275] |
| 53 | base | signs/base.json | BASE | both | 1200 | 4 | [-0.157,1.202,0.334] | [-0.024,1.104,0.293] |
| 54 | based | signs/based.json | BASED | both | 1250 | 5 | [-0.174,1.376,0.274] | [-0.005,1.23,0.316] |
| 55 | basis | signs/basis.json | BASIS | both | 1200 | 5 | [-0.141,1.393,0.237] | [-0.034,1.241,0.271] |
| 56 | basketball | signs/basketball.json | BASKETBALL | both | 1250 | 5 | [-0.178,1.283,0.329] | [-0.028,1.093,0.282] |
| 57 | beautiful | signs/beautiful.json | BEAUTIFUL | right | 1150 | 5 | [-0.175,1.288,0.346] | — |
| 58 | because | signs/because.json | BECAUSE | right | 1100 | 5 | [-0.175,1.462,0.206] | — |
| 59 | become | signs/become.json | BECOME | both | 1100 | 4 | [-0.178,1.273,0.279] | [0.064,1.217,0.308] |
| 60 | before | signs/before.json | BEFORE | right | 1200 | 4 | [-0.321,1.28,0.18] | — |
| 61 | behavior | signs/behavior.json | BEHAVIOR | both | 1300 | 5 | [-0.167,1.373,0.306] | [-0.06,1.165,0.302] |
| 62 | belief | signs/belief.json | BELIEF | both | 1300 | 5 | [-0.169,1.397,0.227] | [0.002,1.244,0.299] |
| 63 | believe | signs/believe.json | BELIEVE | both | 1350 | 5 | [-0.171,1.399,0.226] | [0.008,1.265,0.307] |
| 64 | better | signs/better.json | BETTER | right | 1200 | 3 | [-0.153,1.03,0.294] | — |
| 65 | between | signs/between.json | BETWEEN | both | 1250 | 5 | [-0.175,1.3,0.3] | [0.005,1.253,0.307] |
| 66 | big | signs/big.json | BIG | both | 1300 | 5 | [-0.165,1.243,0.349] | [-0.003,1.117,0.328] |
| 67 | billion | signs/billion.json | BILLION | both | 1200 | 4 | [-0.189,1.334,0.277] | [0.004,1.109,0.294] |
| 68 | bit | signs/bit.json | BIT | right | 1150 | 5 | [-0.176,1.312,0.298] | — |
| 69 | blood | signs/blood.json | BLOOD | both | 950 | 4 | [-0.189,1.368,0.247] | [0.001,1.123,0.288] |
| 70 | board | signs/board.json | BOARD | both | 1100 | 5 | [-0.148,1.345,0.257] | [0,1.247,0.282] |
| 71 | body | signs/body.json | BODY | both | 1170 | 5 | [-0.127,1.45,0.214] | [-0.039,1.251,0.305] |
| 72 | bond | signs/bond.json | BOND | right | 1195 | 5 | [-0.196,1.306,0.291] | — |
| 73 | book | signs/book.json | BOOK | both | 1250 | 5 | [-0.207,1.365,0.269] | [0.052,1.235,0.334] |
| 74 | boom | signs/boom.json | BOOM | both | 1200 | 5 | [-0.152,1.154,0.324] | [-0.006,1.025,0.225] |
| 75 | boring | signs/boring.json | BORING | right | 1150 | 4 | [-0.198,1.328,0.273] | — |
| 76 | born | signs/born.json | BORN | both | 1250 | 5 | [-0.171,1.274,0.313] | [-0.016,1.127,0.286] |
| 77 | both | signs/both.json | BOTH | both | 1150 | 4 | [-0.185,1.392,0.23] | [0.025,1.249,0.301] |
| 78 | brain | signs/brain.json | BRAIN | right | 1080 | 5 | [-0.162,1.449,0.152] | — |
| 79 | brand | signs/brand.json | BRAND | both | 1100 | 4 | [-0.211,1.405,0.198] | [0.002,1.116,0.285] |
| 80 | break | signs/break.json | BREAK | both | 1200 | 5 | [-0.171,1.392,0.231] | [0.007,1.25,0.295] |
| 81 | breathe | signs/breathe.json | BREATHE | both | 1300 | 3 | [-0.256,1.319,0.291] | [-0.009,1.274,0.323] |
| 82 | bridge | signs/bridge.json | BRIDGE | both | 1300 | 5 | [-0.17,1.388,0.248] | [0.001,1.219,0.303] |
| 83 | brilliant | signs/brilliant.json | BRILLIANT | both | 1350 | 5 | [-0.147,1.093,0.313] | [-0.001,1.008,0.233] |
| 84 | bring | signs/bring.json | BRING | both | 1250 | 5 | [-0.216,1.338,0.297] | [0.064,1.214,0.351] |
| 85 | build | signs/build.json | BUILD | right | 1226 | 5 | [-0.209,1.327,0.273] | — |
| 86 | burden | signs/burden.json | BURDEN | both | 1300 | 5 | [-0.177,1.305,0.298] | [-0.004,1.246,0.285] |
| 87 | bus | signs/bus.json | BUS | both | 1200 | 5 | [-0.167,1.24,0.345] | [0.004,1.095,0.297] |
| 88 | business | signs/business.json | BUSINESS | both | 1300 | 5 | [-0.168,1.334,0.284] | [0.003,1.255,0.317] |
| 89 | but | signs/but.json | BUT | both | 980 | 5 | [-0.15,1.247,0.314] | [-0.017,1.14,0.288] |
| 90 | buy | signs/buy.json | BUY | both | 1250 | 5 | [-0.182,1.439,0.22] | [0.002,1.236,0.305] |
| 91 | call | signs/call.json | CALL | both | 1320 | 5 | [-0.161,1.457,0.14] | [0.01,1.291,0.291] |
| 92 | camera | signs/camera.json | CAMERA | both | 1140 | 5 | [-0.178,1.452,0.146] | [0.018,1.282,0.308] |
| 93 | camping | signs/camping.json | CAMPING | both | 1180 | 5 | [-0.154,1.324,0.294] | [-0.026,1.185,0.292] |
| 94 | can | signs/can.json | CAN | right | 1100 | 5 | [-0.143,1.221,0.295] | — |
| 95 | cannot | signs/cannot.json | CANNOT | both | 1250 | 5 | [-0.165,1.155,0.309] | [0.01,1.065,0.262] |
| 96 | car | signs/car.json | CAR | both | 1250 | 5 | [-0.168,1.336,0.292] | [-0.001,1.253,0.316] |
| 97 | care | signs/care.json | CARE | both | 1300 | 5 | [-0.185,1.374,0.299] | [-0.017,1.181,0.328] |
| 98 | career | signs/career.json | CAREER | right | 1250 | 5 | [-0.193,1.23,0.357] | — |
| 99 | case | signs/case.json | CASE | both | 1246 | 5 | [-0.172,1.344,0.278] | [0,1.199,0.316] |
| 100 | casual | signs/casual.json | CASUAL | both | 1100 | 4 | [-0.144,1.409,0.264] | [0.009,1.152,0.298] |
| 101 | catch | signs/catch.json | CATCH | right | 1150 | 5 | [-0.153,1.181,0.32] | — |
| 102 | center | signs/center.json | CENTER | both | 1250 | 5 | [-0.178,1.318,0.299] | [-0.005,1.254,0.313] |
| 103 | certain | signs/certain.json | CERTAIN | right | 1250 | 5 | [-0.185,1.337,0.254] | — |
| 104 | challenge | signs/challenge.json | CHALLENGE | both | 1283 | 5 | [-0.167,1.345,0.277] | [-0.016,1.146,0.29] |
| 105 | change | signs/change.json | CHANGE | right | 1319 | 5 | [-0.165,1.321,0.302] | — |
| 106 | channel | signs/channel.json | CHANNEL | both | 950 | 4 | [-0.204,1.296,0.29] | [0.043,1.148,0.307] |
| 107 | chart | signs/chart.json | CHART | both | 1300 | 5 | [-0.172,1.164,0.313] | [-0.006,1.033,0.223] |
| 108 | chat | signs/chat.json | CHAT | both | 1250 | 5 | [-0.172,1.318,0.303] | [-0.022,1.143,0.294] |
| 109 | chest | signs/chest.json | CHEST | right | 1200 | 5 | [-0.183,1.286,0.32] | — |
| 110 | child | signs/child.json | CHILD | right | 1000 | 4 | [-0.155,1.119,0.336] | — |
| 111 | clarity | signs/clarity.json | CLARITY | both | 1300 | 5 | [-0.167,1.222,0.31] | [-0.018,1.083,0.249] |
| 112 | class | signs/class.json | CLASS | both | 1337 | 5 | [-0.149,1.279,0.329] | [-0.032,1.092,0.289] |
| 113 | clean | signs/clean.json | CLEAN | right | 1034 | 5 | [-0.177,1.455,0.216] | — |
| 114 | clear | signs/clear.json | CLEAR | both | 1100 | 5 | [-0.182,1.276,0.299] | [-0.007,1.09,0.266] |
| 115 | click | signs/click.json | CLICK | right | 1000 | 4 | [-0.201,1.386,0.229] | — |
| 116 | client | signs/client.json | CLIENT | both | 1300 | 5 | [-0.168,1.228,0.32] | [-0.009,1.096,0.277] |
| 117 | cloak | signs/cloak.json | CLOAK | both | 1250 | 5 | [-0.161,1.194,0.31] | [0.013,1.099,0.279] |
| 118 | close | signs/close.json | CLOSE | both | 1200 | 5 | [-0.173,1.309,0.308] | [-0.016,1.231,0.303] |
| 119 | coaching | signs/coaching.json | COACHING | both | 1300 | 5 | [-0.188,1.298,0.326] | [-0.015,1.115,0.306] |
| 120 | college | signs/college.json | COLLEGE | both | 1300 | 5 | [-0.173,1.345,0.289] | [-0.039,1.148,0.277] |
| 121 | color | signs/color.json | COLOR | right | 1200 | 5 | [-0.163,1.34,0.286] | — |
| 122 | combination | signs/combination.json | COMBINATION | right | 1240 | 5 | [-0.198,1.315,0.27] | — |
| 123 | come | signs/come.json | COME | right | 1150 | 5 | [-0.147,1.17,0.301] | — |
| 124 | comfortable | signs/comfortable.json | COMFORTABLE | both | 1300 | 5 | [-0.178,1.3,0.3] | [0.003,1.253,0.294] |
| 125 | comment | signs/comment.json | COMMENT | right | 1100 | 4 | [-0.158,1.377,0.279] | — |
| 126 | communication | signs/communication.json | COMMUNICATION | both | 1200 | 5 | [-0.123,1.374,0.204] | [-0.051,1.138,0.233] |
| 127 | company | signs/company.json | COMPANY | both | 1300 | 5 | [-0.159,1.292,0.303] | [-0.019,1.152,0.29] |
| 128 | compare | signs/compare.json | COMPARE | both | 1200 | 5 | [-0.165,1.209,0.354] | [0.008,1.12,0.293] |
| 129 | complain | signs/complain.json | COMPLAIN | right | 1200 | 3 | [-0.181,1.385,0.267] | — |
| 130 | complex | signs/complex.json | COMPLEX | both | 1300 | 5 | [-0.207,1.356,0.281] | [0.001,1.154,0.31] |
| 131 | computer | signs/computer.json | COMPUTER | both | 1160 | 5 | [-0.168,1.276,0.309] | [-0.02,1.128,0.279] |
| 132 | concept | signs/concept.json | CONCEPT | right | 1300 | 5 | [-0.163,1.34,0.286] | — |
| 133 | conductor | signs/conductor.json | CONDUCTOR | both | 1300 | 5 | [-0.171,1.28,0.295] | [0.011,1.152,0.285] |
| 134 | conference | signs/conference.json | CONFERENCE | both | 1300 | 5 | [-0.153,1.28,0.298] | [-0.015,1.168,0.286] |
| 135 | confident | signs/confident.json | CONFIDENT | right | 1276 | 5 | [-0.189,1.254,0.301] | — |
| 136 | confused | signs/confused.json | CONFUSED | both | 1300 | 5 | [-0.17,1.273,0.31] | [0.009,1.142,0.303] |
| 137 | congratulations | signs/congratulations.json | CONGRATULATIONS | both | 950 | 4 | [-0.166,1.43,0.24] | [-0.001,1.094,0.283] |
| 138 | connect | signs/connect.json | CONNECT | both | 1250 | 5 | [-0.176,1.416,0.204] | [0.003,1.246,0.288] |
| 139 | connected | signs/connected.json | CONNECTED | both | 1250 | 5 | [-0.17,1.341,0.322] | [-0.067,1.127,0.285] |
| 140 | content | signs/content.json | CONTENT | both | 1250 | 5 | [-0.148,1.202,0.324] | [-0.017,1.084,0.27] |
| 141 | continue | signs/continue.json | CONTINUE | both | 1120 | 4 | [-0.152,1.248,0.288] | [-0.002,1.143,0.264] |
| 142 | continuous | signs/continuous.json | CONTINUOUS | both | 1300 | 5 | [-0.173,1.333,0.291] | [-0.016,1.161,0.296] |
| 143 | control | signs/control.json | CONTROL | both | 1300 | 3 | [-0.193,1.114,0.312] | [0.02,1.006,0.236] |
| 144 | cool | signs/cool.json | COOL | both | 1250 | 5 | [-0.173,1.292,0.313] | [-0.019,1.127,0.292] |
| 145 | core | signs/core.json | CORE | both | 1200 | 5 | [-0.168,1.336,0.292] | [-0.007,1.136,0.304] |
| 146 | corner | signs/corner.json | CORNER | right | 1200 | 5 | [-0.172,1.249,0.316] | — |
| 147 | cost | signs/cost.json | COST | both | 1200 | 5 | [-0.168,1.385,0.244] | [-0.004,1.222,0.301] |
| 148 | country | signs/country.json | COUNTRY | both | 1300 | 5 | [-0.179,1.267,0.299] | [-0.008,1.105,0.261] |
| 149 | couple | signs/couple.json | COUPLE | right | 1200 | 5 | [-0.161,1.295,0.299] | — |
| 150 | course | signs/course.json | COURSE | both | 1250 | 5 | [-0.204,1.248,0.33] | [0.005,1.168,0.317] |
| 151 | cover | signs/cover.json | COVER | both | 1250 | 5 | [-0.136,1.119,0.346] | [-0.019,1.023,0.272] |
| 152 | crazy | signs/crazy.json | CRAZY | right | 1250 | 5 | [-0.181,1.462,0.149] | — |
| 153 | cream | signs/cream.json | CREAM | both | 1200 | 5 | [-0.167,1.374,0.24] | [-0.021,1.137,0.294] |
| 154 | critical | signs/critical.json | CRITICAL | both | 1250 | 5 | [-0.205,1.257,0.329] | [-0.003,1.168,0.324] |
| 155 | crore | signs/crore.json | CRORE | both | 1150 | 4 | [-0.185,1.265,0.337] | [0.011,1.106,0.319] |
| 156 | culture | signs/culture.json | CULTURE | both | 1300 | 5 | [-0.181,1.316,0.277] | [-0.003,1.154,0.278] |
| 157 | dancing | signs/dancing.json | DANCING | both | 1300 | 5 | [-0.191,1.303,0.345] | [-0.037,1.07,0.29] |
| 158 | danger | signs/danger.json | DANGER | right | 1250 | 5 | [-0.17,1.405,0.221] | — |
| 159 | dark | signs/dark.json | DARK | both | 1052 | 5 | [-0.207,1.322,0.275] | [-0.003,1.1,0.277] |
| 160 | data | signs/data.json | DATA | both | 1250 | 5 | [-0.167,1.374,0.24] | [-0.021,1.137,0.294] |
| 161 | day | signs/day.json | DAY | right | 1200 | 4 | [-0.109,1.174,0.309] | — |
| 162 | dead | signs/dead.json | DEAD | both | 1218 | 5 | [-0.17,1.344,0.278] | [0,1.199,0.316] |
| 163 | decade | signs/decade.json | DECADE | both | 1100 | 4 | [-0.175,1.355,0.27] | [-0.002,1.143,0.289] |
| 164 | decide | signs/decide.json | DECIDE | both | 1300 | 5 | [-0.146,1.148,0.308] | [0.011,1.077,0.271] |
| 165 | decision | signs/decision.json | DECISION | both | 1300 | 5 | [-0.19,1.285,0.28] | [0.041,1.169,0.297] |
| 166 | deep | signs/deep.json | DEEP | both | 1250 | 5 | [-0.175,1.222,0.359] | [-0.021,1.058,0.297] |
| 167 | definition | signs/definition.json | DEFINITION | both | 1300 | 5 | [-0.218,1.384,0.261] | [0.028,1.188,0.326] |
| 168 | diet | signs/diet.json | DIET | both | 1000 | 4 | [-0.122,1.115,0.329] | [-0.009,1.039,0.27] |
| 169 | different | signs/different.json | DIFFERENT | both | 1060 | 5 | [-0.185,1.281,0.297] | [-0.007,1.09,0.266] |
| 170 | digit | signs/digit.json | DIGIT | right | 1000 | 5 | [-0.192,1.415,0.216] | — |
| 171 | direct | signs/direct.json | DIRECT | right | 980 | 4 | [-0.2,1.25,0.29] | — |
| 172 | direction | signs/direction.json | DIRECTION | right | 1250 | 5 | [-0.208,1.379,0.277] | — |
| 173 | do | signs/do.json | DO | both | 1300 | 5 | [-0.226,1.353,0.293] | [0.036,1.159,0.338] |
| 174 | doctor | signs/doctor.json | DOCTOR | both | 1092 | 5 | [-0.166,1.345,0.276] | [-0.005,1.18,0.304] |
| 175 | dollar | signs/dollar.json | DOLLAR | both | 1250 | 5 | [-0.203,1.253,0.334] | [0.006,1.151,0.311] |
| 176 | dominant | signs/dominant.json | DOMINANT | both | 1250 | 5 | [-0.199,1.401,0.286] | [-0.038,1.142,0.309] |
| 177 | door | signs/door.json | DOOR | both | 1250 | 5 | [-0.179,1.32,0.301] | [0.003,1.253,0.294] |
| 178 | draw | signs/draw.json | DRAW | right | 1250 | 5 | [-0.17,1.34,0.287] | [0.132,0.988,0.187] |
| 179 | dream | signs/dream.json | DREAM | right | 1300 | 5 | [-0.173,1.459,0.155] | — |
| 180 | drink | signs/drink.json | DRINK | right | 1200 | 5 | [-0.096,1.314,0.254] | — |
| 181 | drive | signs/drive.json | DRIVE | both | 950 | 4 | [-0.185,1.39,0.256] | [0.006,1.125,0.292] |
| 182 | dry | signs/dry.json | DRY | right | 1200 | 5 | [-0.2,1.352,0.243] | — |
| 183 | duration | signs/duration.json | DURATION | both | 950 | 4 | [-0.155,1.249,0.34] | [-0.039,1.096,0.285] |
| 184 | during | signs/during.json | DURING | both | 1200 | 5 | [-0.145,1.388,0.264] | [-0.021,1.252,0.305] |
| 185 | dynamic | signs/dynamic.json | DYNAMIC | both | 1300 | 5 | [-0.149,1.305,0.31] | [-0.018,1.171,0.301] |
| 186 | each | signs/each.json | EACH | both | 1200 | 5 | [-0.176,1.295,0.309] | [-0.005,1.239,0.313] |
| 187 | earth | signs/earth.json | EARTH | both | 1300 | 5 | [-0.215,1.311,0.289] | [0.019,1.101,0.281] |
| 188 | easy | signs/easy.json | EASY | both | 1120 | 5 | [-0.208,1.211,0.326] | [0.02,1.032,0.275] |
| 189 | eat | signs/eat.json | EAT | right | 1000 | 5 | [-0.104,1.401,0.128] | — |
| 190 | effect | signs/effect.json | EFFECT | both | 1250 | 5 | [-0.156,1.308,0.344] | [-0.04,1.15,0.327] |
| 191 | eight | signs/eight.json | EIGHT | both | 1020 | 5 | [-0.161,1.444,0.234] | [-0.04,1.178,0.308] |
| 192 | emotion | signs/emotion.json | EMOTION | both | 1350 | 5 | [-0.192,1.287,0.302] | [-0.02,1.097,0.271] |
| 193 | emotional | signs/emotional.json | EMOTIONAL | both | 1300 | 5 | [-0.131,1.132,0.347] | [-0.015,1.054,0.297] |
| 194 | emphasize | signs/emphasize.json | EMPHASIZE | both | 1150 | 4 | [-0.157,1.222,0.32] | [-0.002,1.109,0.288] |
| 195 | empowering | signs/empowering.json | EMPOWERING | both | 1300 | 5 | [-0.142,1.16,0.307] | [0.016,1.106,0.288] |
| 196 | energy | signs/energy.json | ENERGY | right | 1300 | 5 | [-0.148,1.343,0.302] | — |
| 197 | engage | signs/engage.json | ENGAGE | both | 1050 | 4 | [-0.165,1.351,0.28] | [-0.003,1.087,0.287] |
| 198 | enjoy | signs/enjoy.json | ENJOY | both | 1250 | 5 | [-0.172,1.234,0.355] | [-0.012,1.09,0.319] |
| 199 | enough | signs/enough.json | ENOUGH | both | 1100 | 4 | [-0.189,1.25,0.36] | [-0.021,1.061,0.304] |
| 200 | enter | signs/enter.json | ENTER | both | 1100 | 4 | [-0.173,1.342,0.273] | [-0.003,1.094,0.274] |
| 201 | errand | signs/errand.json | ERRAND | both | 1000 | 4 | [-0.172,1.267,0.294] | [0.017,1.159,0.293] |
| 202 | essay | signs/essay.json | ESSAY | both | 1050 | 4 | [-0.161,1.33,0.298] | [-0.046,1.154,0.276] |
| 203 | evening | signs/evening.json | EVENING | both | 1200 | 5 | [-0.179,1.372,0.256] | [-0.019,1.12,0.276] |
| 204 | everyday | signs/everyday.json | EVERYDAY | right | 1250 | 5 | [-0.121,1.127,0.329] | — |
| 205 | everyone | signs/everyone.json | EVERYONE | both | 1180 | 4 | [-0.163,1.251,0.316] | [0.002,1.116,0.278] |
| 206 | everything | signs/everything.json | EVERYTHING | both | 1300 | 5 | [-0.182,1.281,0.331] | [-0.02,1.065,0.268] |
| 207 | example | signs/example.json | EXAMPLE | both | 1350 | 5 | [-0.169,1.339,0.288] | [-0.01,1.157,0.311] |
| 208 | excellent | signs/excellent.json | EXCELLENT | right | 1300 | 5 | [-0.175,1.288,0.315] | — |
| 209 | excuse | signs/excuse.json | EXCUSE | both | 1250 | 3 | [-0.149,1.261,0.336] | [-0.032,1.127,0.302] |
| 210 | exercise | signs/exercise.json | EXERCISE | both | 1300 | 5 | [-0.155,1.232,0.316] | [0.008,1.139,0.302] |
| 211 | expectation | signs/expectation.json | EXPECTATION | both | 1300 | 5 | [-0.189,1.378,0.269] | [-0.003,1.197,0.311] |
| 212 | expensive | signs/expensive.json | EXPENSIVE | right | 950 | 4 | [-0.196,1.367,0.226] | — |
| 213 | experience | signs/experience.json | EXPERIENCE | right | 1300 | 5 | [-0.163,1.27,0.31] | — |
| 214 | explain | signs/explain.json | EXPLAIN | both | 1300 | 5 | [-0.17,1.39,0.24] | [-0.007,1.205,0.309] |
| 215 | extension | signs/extension.json | EXTENSION | both | 1300 | 5 | [-0.128,1.355,0.304] | [-0.055,1.216,0.295] |
| 216 | extent | signs/extent.json | EXTENT | both | 1250 | 5 | [-0.186,1.262,0.356] | [-0.012,1.094,0.326] |
| 217 | eye | signs/eye.json | EYE | right | 980 | 5 | [-0.169,1.276,0.288] | — |
| 218 | face | signs/face.json | FACE | right | 1200 | 5 | [-0.158,1.299,0.311] | — |
| 219 | fail | signs/fail.json | FAIL | both | 1200 | 5 | [-0.169,1.337,0.257] | [-0.005,1.239,0.313] |
| 220 | failure | signs/failure.json | FAILURE | both | 1250 | 5 | [-0.185,1.384,0.26] | [0.01,1.228,0.315] |
| 221 | fair | signs/fair.json | FAIR | both | 1250 | 5 | [-0.159,1.279,0.304] | [0.001,1.171,0.302] |
| 222 | fall | signs/fall.json | FALL | both | 1250 | 5 | [-0.166,1.346,0.285] | [-0.003,1.229,0.308] |
| 223 | familiar | signs/familiar.json | FAMILIAR | right | 1000 | 4 | [-0.158,1.392,0.239] | — |
| 224 | famous | signs/famous.json | FAMOUS | both | 1200 | 4 | [-0.159,1.237,0.303] | [0.005,1.149,0.29] |
| 225 | fan | signs/fan.json | FAN | right | 1250 | 5 | [-0.147,1.283,0.293] | — |
| 226 | far | signs/far.json | FAR | right | 1250 | 5 | [-0.164,1.267,0.295] | — |
| 227 | fast | signs/fast.json | FAST | right | 1163 | 5 | [-0.145,1.273,0.33] | — |
| 228 | favorite | signs/favorite.json | FAVORITE | right | 1250 | 5 | [-0.157,1.335,0.291] | — |
| 229 | fear | signs/fear.json | FEAR | both | 1200 | 5 | [-0.176,1.451,0.22] | [-0.006,1.234,0.316] |
| 230 | feature | signs/feature.json | FEATURE | right | 1120 | 5 | [-0.171,1.284,0.324] | — |
| 231 | february | signs/february.json | FEBRUARY | right | 1050 | 4 | [-0.173,1.341,0.247] | — |
| 232 | feedback | signs/feedback.json | FEEDBACK | both | 1300 | 5 | [-0.198,1.356,0.297] | [-0.018,1.085,0.283] |
| 233 | feel | signs/feel.json | FEEL | right | 1091 | 5 | [-0.175,1.347,0.273] | — |
| 234 | few | signs/few.json | FEW | right | 1200 | 5 | [-0.176,1.313,0.296] | — |
| 235 | fifth | signs/fifth.json | FIFTH | right | 1200 | 5 | [-0.177,1.255,0.297] | — |
| 236 | figure | signs/figure.json | FIGURE | right | 1000 | 4 | [-0.152,1.274,0.299] | — |
| 237 | fill | signs/fill.json | FILL | both | 1250 | 5 | [-0.209,1.353,0.288] | [0.004,1.136,0.304] |
| 238 | filled | signs/filled.json | FILLED | both | 1250 | 5 | [-0.158,1.345,0.316] | [-0.046,1.175,0.311] |
| 239 | film | signs/film.json | FILM | both | 1150 | 5 | [-0.181,1.245,0.302] | [0.007,1.106,0.272] |
| 240 | final | signs/final.json | FINAL | both | 1250 | 5 | [-0.167,1.374,0.24] | [-0.021,1.137,0.294] |
| 241 | find | signs/find.json | FIND | right | 1080 | 5 | [-0.168,1.135,0.343] | — |
| 242 | fine | signs/fine.json | FINE | right | 1329 | 5 | [-0.195,1.35,0.262] | — |
| 243 | finish | signs/finish.json | FINISH | both | 1020 | 5 | [-0.193,1.221,0.322] | [-0.003,1.015,0.233] |
| 244 | fire | signs/fire.json | FIRE | right | 1165 | 5 | [-0.138,1.15,0.321] | — |
| 245 | first | signs/first.json | FIRST | right | 950 | 5 | [-0.119,1.404,0.146] | — |
| 246 | fit | signs/fit.json | FIT | both | 1100 | 4 | [-0.167,1.335,0.323] | [-0.053,1.141,0.3] |
| 247 | five | signs/five.json | FIVE | right | 1100 | 4 | [-0.151,1.153,0.304] | — |
| 248 | fix | signs/fix.json | FIX | both | 1250 | 5 | [-0.154,1.172,0.338] | [-0.004,1.057,0.28] |
| 249 | flow | signs/flow.json | FLOW | both | 1250 | 5 | [-0.206,1.394,0.269] | [-0.005,1.177,0.322] |
| 250 | flower | signs/flower.json | FLOWER | right | 1041 | 5 | [-0.177,1.342,0.282] | — |
| 251 | fly | signs/fly.json | FLY | right | 1050 | 4 | [-0.148,1.184,0.324] | — |
| 252 | focus | signs/focus.json | FOCUS | both | 1250 | 5 | [-0.168,1.461,0.151] | [0.004,1.278,0.289] |
| 253 | follow | signs/follow.json | FOLLOW | both | 1250 | 5 | [-0.155,1.2,0.322] | [0.003,1.104,0.292] |
| 254 | food | signs/food.json | FOOD | right | 1200 | 6 | [-0.288,1.282,0.293] | — |
| 255 | football | signs/football.json | FOOTBALL | both | 1250 | 5 | [-0.165,1.221,0.308] | [-0.006,1.1,0.265] |
| 256 | four | signs/four.json | FOUR | right | 850 | 4 | [-0.17,1.277,0.287] | — |
| 257 | fourth | signs/fourth.json | FOURTH | right | 900 | 5 | [-0.129,1.391,0.173] | — |
| 258 | frame | signs/frame.json | FRAME | both | 950 | 4 | [-0.169,1.207,0.336] | [-0.004,1.068,0.283] |
| 259 | friday | signs/friday.json | FRIDAY | right | 1250 | 5 | [-0.178,1.326,0.292] | — |
| 260 | friend | signs/friend.json | FRIEND | both | 1300 | 5 | [-0.166,1.234,0.318] | [0.002,1.116,0.292] |
| 261 | front | signs/front.json | FRONT | right | 1200 | 5 | [-0.176,1.433,0.235] | — |
| 262 | full | signs/full.json | FULL | both | 1250 | 5 | [-0.173,1.253,0.302] | [-0.009,1.111,0.265] |
| 263 | fun | signs/fun.json | FUN | both | 1200 | 5 | [-0.162,1.214,0.347] | [0.009,1.104,0.324] |
| 264 | functional | signs/functional.json | FUNCTIONAL | both | 1066 | 5 | [-0.195,1.31,0.273] | [0.014,1.121,0.277] |
| 265 | future | signs/future.json | FUTURE | right | 1250 | 5 | [-0.168,1.379,0.255] | — |
| 266 | game | signs/game.json | GAME | both | 1300 | 5 | [-0.168,1.293,0.301] | [-0.004,1.266,0.287] |
| 267 | gap | signs/gap.json | GAP | both | 1000 | 4 | [-0.178,1.249,0.34] | [0.011,1.115,0.324] |
| 268 | general | signs/general.json | GENERAL | both | 1300 | 5 | [-0.168,1.304,0.284] | [-0.01,1.162,0.278] |
| 269 | gesture | signs/gesture.json | GESTURE | right | 1294 | 5 | [-0.161,1.275,0.295] | — |
| 270 | get | signs/get.json | GET | both | 1080 | 5 | [-0.184,1.24,0.342] | [0.001,1.065,0.287] |
| 271 | give | signs/give.json | GIVE | right | 1200 | 5 | [-0.188,1.284,0.35] | — |
| 272 | go | signs/go.json | GO | right | 1200 | 5 | [-0.221,1.264,0.339] | — |
| 273 | goal | signs/goal.json | GOAL | both | 1250 | 5 | [-0.176,1.247,0.359] | [-0.034,1.063,0.294] |
| 274 | golf | signs/golf.json | GOLF | both | 1250 | 5 | [-0.174,1.241,0.294] | [0.028,1.175,0.3] |
| 275 | good | signs/good.json | GOOD | right | 1700 | 7 | [-0.159,1.28,0.288] | — |
| 276 | goosebumps | signs/goosebumps.json | GOOSEBUMPS | both | 1300 | 5 | [-0.193,1.348,0.294] | [0.013,1.191,0.328] |
| 277 | gossip | signs/gossip.json | GOSSIP | both | 1150 | 3 | [-0.183,1.2,0.363] | [-0.023,1.038,0.289] |
| 278 | grab | signs/grab.json | GRAB | right | 1200 | 5 | [-0.2,1.312,0.321] | — |
| 279 | gray | signs/gray.json | GRAY | both | 1200 | 5 | [-0.179,1.369,0.314] | [-0.047,1.151,0.314] |
| 280 | great | signs/great.json | GREAT | both | 1180 | 5 | [-0.186,1.388,0.317] | [-0.029,1.145,0.322] |
| 281 | group | signs/group.json | GROUP | both | 1300 | 5 | [-0.177,1.323,0.262] | [0.031,1.22,0.295] |
| 282 | grow | signs/grow.json | GROW | both | 1300 | 5 | [-0.193,1.269,0.31] | [0.012,1.102,0.286] |
| 283 | guess | signs/guess.json | GUESS | right | 1250 | 5 | [-0.172,1.462,0.152] | — |
| 284 | guide | signs/guide.json | GUIDE | both | 1300 | 5 | [-0.139,1.253,0.358] | [-0.039,1.142,0.331] |
| 285 | guy | signs/guy.json | GUY | right | 1250 | 5 | [-0.141,1.151,0.336] | — |
| 286 | gym | signs/gym.json | GYM | both | 1250 | 5 | [-0.163,1.238,0.324] | [-0.015,1.091,0.275] |
| 287 | habit | signs/habit.json | HABIT | both | 950 | 4 | [-0.191,1.375,0.235] | [0.004,1.103,0.291] |
| 288 | hand | signs/hand.json | HAND | both | 1200 | 4 | [-0.201,1.376,0.273] | [0.015,1.202,0.325] |
| 289 | happen | signs/happen.json | HAPPEN | both | 1250 | 5 | [-0.172,1.406,0.23] | [-0.012,1.227,0.289] |
| 290 | happy | signs/happy.json | HAPPY | both | 1160 | 5 | [-0.221,1.346,0.242] | [0.014,1.136,0.286] |
| 291 | hard | signs/hard.json | HARD | both | 1160 | 5 | [-0.196,1.263,0.309] | [0.004,1.019,0.244] |
| 292 | harness | signs/harness.json | HARNESS | both | 1250 | 5 | [-0.141,1.19,0.354] | [-0.028,1.064,0.29] |
| 293 | have | signs/have.json | HAVE | both | 1400 | 5 | [-0.161,1.245,0.302] | [0.002,1.125,0.277] |
| 294 | he | signs/he.json | HE | right | 940 | 5 | [-0.212,1.343,0.303] | — |
| 295 | head | signs/head.json | HEAD | right | 1150 | 4 | [-0.157,1.206,0.308] | — |
| 296 | hear | signs/hear.json | HEAR | right | 1020 | 5 | [-0.158,1.438,0.146] | — |
| 297 | heart | signs/heart.json | HEART | both | 1027 | 5 | [-0.165,1.442,0.241] | [-0.019,1.273,0.316] |
| 298 | heavy | signs/heavy.json | HEAVY | both | 1250 | 5 | [-0.185,1.288,0.347] | [-0.009,1.094,0.314] |
| 299 | hello | signs/hello.json | HELLO | right | 2000 | 7 | [-0.149,1.433,0.163] | — |
| 300 | help | signs/help.json | HELP | both | 1250 | 5 | [-0.186,1.387,0.299] | [-0.047,1.151,0.309] |
| 301 | here | signs/here.json | HERE | both | 1100 | 4 | [-0.164,1.071,0.274] | [0.006,1.118,0.3] |
| 302 | hey | signs/hey.json | HEY | right | 1150 | 5 | [-0.184,1.448,0.164] | — |
| 303 | high | signs/high.json | HIGH | both | 1202 | 5 | [-0.198,1.347,0.247] | [0.015,1.137,0.292] |
| 304 | hold | signs/hold.json | HOLD | both | 1100 | 5 | [-0.215,1.325,0.24] | [-0.032,1.104,0.205] |
| 305 | holiday | signs/holiday.json | HOLIDAY | both | 1200 | 5 | [-0.169,1.307,0.289] | [0.005,1.185,0.299] |
| 306 | homework | signs/homework.json | HOMEWORK | both | 1000 | 4 | [-0.208,1.351,0.274] | [0.001,1.022,0.248] |
| 307 | honesty | signs/honesty.json | HONESTY | both | 1200 | 3 | [-0.179,1.109,0.348] | [-0.009,0.956,0.204] |
| 308 | hope | signs/hope.json | HOPE | right | 1047 | 5 | [-0.181,1.38,0.254] | — |
| 309 | hotel | signs/hotel.json | HOTEL | both | 1050 | 4 | [-0.181,1.215,0.324] | [-0.005,1.044,0.247] |
| 310 | hour | signs/hour.json | HOUR | both | 1350 | 5 | [-0.159,1.315,0.295] | [-0.021,1.137,0.294] |
| 311 | house | signs/house.json | HOUSE | both | 1300 | 5 | [-0.206,1.299,0.296] | [0.015,1.112,0.286] |
| 312 | how | signs/how.json | HOW | both | 1400 | 5 | [-0.147,1.29,0.35] | [-0.044,1.155,0.329] |
| 313 | human | signs/human.json | HUMAN | right | 1250 | 5 | [-0.206,1.312,0.304] | — |
| 314 | hundred | signs/hundred.json | HUNDRED | right | 1150 | 4 | [-0.163,1.209,0.304] | — |
| 315 | hungry | signs/hungry.json | HUNGRY | right | 1250 | 5 | [-0.17,1.249,0.298] | — |
| 316 | i | signs/i.json | I | right | 1200 | 5 | [-0.194,1.231,0.275] | — |
| 317 | ice | signs/ice.json | ICE | both | 1250 | 5 | [-0.135,1.181,0.337] | [-0.01,1.077,0.287] |
| 318 | idea | signs/idea.json | IDEA | right | 1150 | 5 | [-0.079,1.368,0.203] | — |
| 319 | if | signs/if.json | IF | both | 1050 | 5 | [-0.128,1.319,0.323] | [-0.094,1.118,0.244] |
| 320 | ignore | signs/ignore.json | IGNORE | right | 1200 | 5 | [-0.199,1.33,0.292] | — |
| 321 | imagine | signs/imagine.json | IMAGINE | right | 1160 | 5 | [-0.168,1.312,0.319] | — |
| 322 | important | signs/important.json | IMPORTANT | both | 1200 | 5 | [-0.219,1.268,0.305] | [-0.004,1.021,0.234] |
| 323 | increase | signs/increase.json | INCREASE | right | 1300 | 5 | [-0.177,1.277,0.303] | — |
| 324 | information | signs/information.json | INFORMATION | both | 1050 | 4 | [-0.143,1.178,0.355] | [-0.036,1.035,0.264] |
| 325 | inhale | signs/inhale.json | INHALE | both | 1300 | 5 | [-0.219,1.298,0.295] | [-0.038,1.089,0.277] |
| 326 | insane | signs/insane.json | INSANE | right | 1250 | 5 | [-0.206,1.315,0.338] | — |
| 327 | instance | signs/instance.json | INSTANCE | both | 1250 | 5 | [-0.194,1.294,0.321] | [-0.002,1.049,0.275] |
| 328 | instead | signs/instead.json | INSTEAD | both | 1250 | 5 | [-0.204,1.248,0.33] | [0.008,1.167,0.318] |
| 329 | integrity | signs/integrity.json | INTEGRITY | right | 1150 | 3 | [-0.193,1.313,0.268] | — |
| 330 | intention | signs/intention.json | INTENTION | both | 1300 | 5 | [-0.118,1.347,0.304] | [-0.069,1.215,0.294] |
| 331 | interesting | signs/interesting.json | INTERESTING | right | 1300 | 5 | [-0.159,1.196,0.311] | — |
| 332 | introduction | signs/introduction.json | INTRODUCTION | both | 1150 | 4 | [-0.178,1.378,0.254] | [0.008,1.12,0.293] |
| 333 | job | signs/job.json | JOB | both | 1250 | 5 | [-0.157,1.308,0.306] | [-0.008,1.256,0.31] |
| 334 | join | signs/join.json | JOIN | both | 1250 | 5 | [-0.202,1.329,0.299] | [0.004,1.144,0.313] |
| 335 | journey | signs/journey.json | JOURNEY | right | 950 | 4 | [-0.191,1.278,0.349] | — |
| 336 | judge | signs/judge.json | JUDGE | both | 1250 | 3 | [-0.202,1.341,0.32] | [0,1.146,0.336] |
| 337 | jump | signs/jump.json | JUMP | both | 1150 | 4 | [-0.182,1.376,0.224] | [0.007,1.121,0.292] |
| 338 | keep | signs/keep.json | KEEP | both | 1050 | 5 | [-0.134,1.17,0.339] | [-0.021,1.049,0.264] |
| 339 | kid | signs/kid.json | KID | right | 1200 | 5 | [-0.181,1.301,0.299] | — |
| 340 | know | signs/know.json | KNOW | right | 1250 | 6 | [-0.076,1.363,0.206] | — |
| 341 | lack | signs/lack.json | LACK | both | 950 | 4 | [-0.2,1.322,0.3] | [0.009,1.14,0.309] |
| 342 | lakh | signs/lakh.json | LAKH | both | 1100 | 4 | [-0.178,1.281,0.311] | [0.006,1.115,0.294] |
| 343 | last | signs/last.json | LAST | both | 1050 | 4 | [-0.183,1.348,0.236] | [0.007,1.14,0.295] |
| 344 | late | signs/late.json | LATE | right | 1000 | 4 | [-0.198,1.31,0.271] | — |
| 345 | later | signs/later.json | LATER | both | 1267 | 5 | [-0.211,1.404,0.229] | [0.027,1.212,0.312] |
| 346 | laugh | signs/laugh.json | LAUGH | both | 1300 | 5 | [-0.144,1.397,0.256] | [-0.057,1.22,0.289] |
| 347 | launch | signs/launch.json | LAUNCH | both | 1300 | 5 | [-0.187,1.302,0.313] | [-0.052,1.105,0.278] |
| 348 | layer | signs/layer.json | LAYER | both | 1180 | 5 | [-0.183,1.321,0.284] | [0.01,1.172,0.299] |
| 349 | lead | signs/lead.json | LEAD | both | 1300 | 5 | [-0.188,1.272,0.342] | [-0.009,1.081,0.303] |
| 350 | learn | signs/learn.json | LEARN | both | 1200 | 5 | [-0.175,1.462,0.206] | [-0.009,1.294,0.31] |
| 351 | leave | signs/leave.json | LEAVE | right | 1200 | 5 | [-0.169,1.269,0.315] | — |
| 352 | left | signs/left.json | LEFT | right | 950 | 5 | [-0.087,1.336,0.258] | — |
| 353 | less | signs/less.json | LESS | both | 1200 | 5 | [-0.206,1.305,0.344] | [-0.024,1.066,0.3] |
| 354 | lesson | signs/lesson.json | LESSON | both | 1120 | 5 | [-0.168,1.345,0.276] | [-0.005,1.18,0.304] |
| 355 | let | signs/let.json | LET | both | 1200 | 5 | [-0.194,1.306,0.276] | [0.025,1.158,0.29] |
| 356 | level | signs/level.json | LEVEL | right | 1138 | 5 | [-0.173,1.322,0.274] | — |
| 357 | lie | signs/lie.json | LIE | right | 1200 | 5 | [-0.197,1.295,0.28] | — |
| 358 | life | signs/life.json | LIFE | right | 1150 | 5 | [-0.179,1.355,0.212] | [0.027,1.234,0.277] |
| 359 | light | signs/light.json | LIGHT | both | 1175 | 5 | [-0.176,1.226,0.317] | [-0.009,1.069,0.271] |
| 360 | like | signs/like.json | LIKE | right | 1200 | 5 | [-0.172,1.241,0.3] | — |
| 361 | limit | signs/limit.json | LIMIT | both | 1200 | 5 | [-0.178,1.388,0.287] | [-0.037,1.178,0.31] |
| 362 | line | signs/line.json | LINE | both | 1250 | 5 | [-0.168,1.144,0.322] | [-0.005,1.032,0.247] |
| 363 | list | signs/list.json | LIST | both | 1250 | 5 | [-0.161,1.136,0.313] | [0.002,1.031,0.237] |
| 364 | little | signs/little.json | LITTLE | right | 1150 | 5 | [-0.142,1.414,0.248] | — |
| 365 | live | signs/live.json | LIVE | both | 1300 | 5 | [-0.182,1.339,0.27] | [-0.041,1.178,0.29] |
| 366 | long | signs/long.json | LONG | both | 1150 | 5 | [-0.143,1.38,0.195] | [-0.032,1.117,0.227] |
| 367 | longer | signs/longer.json | LONGER | both | 1300 | 5 | [-0.209,1.356,0.281] | [0.006,1.151,0.311] |
| 368 | look | signs/look.json | LOOK | right | 1300 | 5 | [-0.139,1.377,0.28] | — |
| 369 | loop | signs/loop.json | LOOP | right | 1250 | 5 | [-0.176,1.196,0.325] | — |
| 370 | lose | signs/lose.json | LOSE | right | 1239 | 5 | [-0.138,1.348,0.305] | — |
| 371 | love | signs/love.json | LOVE | both | 1300 | 3 | [-0.27,1.139,0.295] | [-0.035,1.16,0.293] |
| 372 | lovely | signs/lovely.json | LOVELY | right | 1300 | 5 | [-0.185,1.218,0.31] | — |
| 373 | low | signs/low.json | LOW | right | 1200 | 5 | [-0.185,1.255,0.332] | — |
| 374 | luxury | signs/luxury.json | LUXURY | both | 1300 | 5 | [-0.129,1.338,0.313] | [-0.069,1.151,0.276] |
| 375 | make | signs/make.json | MAKE | both | 1200 | 4 | [-0.125,1.142,0.3] | [-0.002,1.058,0.282] |
| 376 | many | signs/many.json | MANY | both | 1080 | 4 | [-0.167,1.236,0.308] | [0,1.131,0.286] |
| 377 | mark | signs/mark.json | MARK | both | 1200 | 5 | [-0.172,1.272,0.299] | [-0.025,1.112,0.254] |
| 378 | market | signs/market.json | MARKET | both | 1300 | 5 | [-0.208,1.393,0.205] | [0.043,1.231,0.296] |
| 379 | massive | signs/massive.json | MASSIVE | both | 1300 | 5 | [-0.165,1.198,0.327] | [-0.016,1.051,0.247] |
| 380 | match | signs/match.json | MATCH | both | 1200 | 5 | [-0.175,1.246,0.3] | [0.011,1.131,0.283] |
| 381 | math | signs/math.json | MATH | both | 1250 | 5 | [-0.169,1.415,0.207] | [-0.005,1.246,0.284] |
| 382 | maths | signs/maths.json | MATHS | both | 1250 | 5 | [-0.195,1.349,0.3] | [-0.018,1.149,0.308] |
| 383 | matter | signs/matter.json | MATTER | both | 1122 | 5 | [-0.115,1.44,0.224] | [-0.039,1.251,0.305] |
| 384 | may | signs/may.json | MAY | right | 1200 | 5 | [-0.198,1.332,0.331] | — |
| 385 | maybe | signs/maybe.json | MAYBE | both | 1120 | 5 | [-0.212,1.241,0.28] | [0.026,1.088,0.224] |
| 386 | meal | signs/meal.json | MEAL | right | 1250 | 5 | [-0.205,1.262,0.322] | — |
| 387 | mean | signs/mean.json | MEAN | right | 1193 | 5 | [-0.212,1.41,0.232] | — |
| 388 | meet | signs/meet.json | MEET | both | 1230 | 5 | [-0.193,1.334,0.254] | [0.015,1.137,0.292] |
| 389 | meeting | signs/meeting.json | MEETING | both | 1250 | 5 | [-0.169,1.307,0.309] | [-0.02,1.14,0.296] |
| 390 | member | signs/member.json | MEMBER | right | 1150 | 4 | [-0.184,1.314,0.291] | — |
| 391 | memory | signs/memory.json | MEMORY | right | 1300 | 5 | [-0.166,1.385,0.26] | — |
| 392 | mention | signs/mention.json | MENTION | right | 1200 | 5 | [-0.195,1.362,0.287] | — |
| 393 | mess | signs/mess.json | MESS | both | 1050 | 4 | [-0.12,1.296,0.326] | [-0.112,1.105,0.205] |
| 394 | message | signs/message.json | MESSAGE | both | 1250 | 5 | [-0.189,1.365,0.32] | [-0.07,1.105,0.283] |
| 395 | metaphor | signs/metaphor.json | METAPHOR | both | 1300 | 5 | [-0.176,1.324,0.268] | [0.001,1.183,0.28] |
| 396 | middle | signs/middle.json | MIDDLE | both | 1200 | 5 | [-0.178,1.305,0.307] | [-0.005,1.254,0.313] |
| 397 | million | signs/million.json | MILLION | both | 1200 | 4 | [-0.175,1.285,0.288] | [0.004,1.109,0.294] |
| 398 | mind | signs/mind.json | MIND | right | 1020 | 5 | [-0.18,1.45,0.13] | — |
| 399 | mindset | signs/mindset.json | MINDSET | both | 1333 | 5 | [-0.185,1.366,0.309] | [-0.022,1.156,0.318] |
| 400 | mine | signs/mine.json | MINE | right | 1285 | 5 | [-0.173,1.226,0.317] | — |
| 401 | minute | signs/minute.json | MINUTE | both | 950 | 5 | [-0.145,1.331,0.23] | [-0.011,1.156,0.306] |
| 402 | mirror | signs/mirror.json | MIRROR | right | 1250 | 5 | [-0.163,1.253,0.309] | — |
| 403 | misunderstand | signs/misunderstand.json | MISUNDERSTAND | right | 1300 | 5 | [-0.177,1.33,0.292] | — |
| 404 | mobile | signs/mobile.json | MOBILE | right | 1250 | 5 | [-0.181,1.331,0.291] | — |
| 405 | momentum | signs/momentum.json | MOMENTUM | both | 1300 | 5 | [-0.12,1.351,0.304] | [-0.061,1.21,0.3] |
| 406 | money | signs/money.json | MONEY | right | 1200 | 5 | [-0.171,1.294,0.303] | — |
| 407 | month | signs/month.json | MONTH | both | 1000 | 4 | [-0.175,1.315,0.281] | [0.009,1.182,0.295] |
| 408 | more | signs/more.json | MORE | both | 1300 | 6 | [-0.199,1.288,0.287] | [0.011,1.108,0.267] |
| 409 | morning | signs/morning.json | MORNING | right | 1800 | 6 | [-0.191,1.223,0.311] | — |
| 410 | most | signs/most.json | MOST | both | 1250 | 5 | [-0.172,1.342,0.285] | [-0.017,1.159,0.303] |
| 411 | motivated | signs/motivated.json | MOTIVATED | both | 1300 | 5 | [-0.144,1.318,0.32] | [-0.064,1.135,0.28] |
| 412 | mountain | signs/mountain.json | MOUNTAIN | both | 1350 | 5 | [-0.181,1.455,0.156] | [0.017,1.275,0.295] |
| 413 | move | signs/move.json | MOVE | right | 1267 | 5 | [-0.172,1.207,0.357] | — |
| 414 | movie | signs/movie.json | MOVIE | both | 1300 | 5 | [-0.183,1.382,0.294] | [-0.047,1.148,0.299] |
| 415 | music | signs/music.json | MUSIC | both | 1323 | 5 | [-0.162,1.443,0.171] | [0.022,1.266,0.303] |
| 416 | my | signs/my.json | MY | right | 1200 | 5 | [-0.168,1.251,0.291] | — |
| 417 | myself | signs/myself.json | MYSELF | right | 950 | 5 | [-0.179,1.329,0.215] | — |
| 418 | name | signs/name.json | NAME | both | 1200 | 5 | [-0.18,1.233,0.328] | [-0.027,1.051,0.241] |
| 419 | nature | signs/nature.json | NATURE | both | 1300 | 5 | [-0.179,1.322,0.293] | [-0.007,1.205,0.309] |
| 420 | need | signs/need.json | NEED | right | 1150 | 5 | [-0.141,1.134,0.318] | — |
| 421 | negative | signs/negative.json | NEGATIVE | both | 1150 | 3 | [-0.154,1.174,0.35] | [-0.01,1.092,0.318] |
| 422 | nervous | signs/nervous.json | NERVOUS | both | 1300 | 5 | [-0.167,1.326,0.303] | [-0.022,1.165,0.304] |
| 423 | network | signs/network.json | NETWORK | both | 1260 | 5 | [-0.15,1.199,0.304] | [0.012,1.144,0.294] |
| 424 | neuron | signs/neuron.json | NEURON | both | 1200 | 5 | [-0.181,1.277,0.344] | [-0.015,1.133,0.33] |
| 425 | new | signs/new.json | NEW | both | 1000 | 5 | [-0.157,1.155,0.335] | [0.006,1.062,0.29] |
| 426 | next | signs/next.json | NEXT | both | 950 | 5 | [-0.162,1.401,0.248] | [-0.011,1.156,0.306] |
| 427 | nine | signs/nine.json | NINE | both | 1040 | 5 | [-0.156,1.443,0.236] | [-0.045,1.178,0.305] |
| 428 | no | signs/no.json | NO | right | 1150 | 5 | [-0.152,1.185,0.322] | — |
| 429 | none | signs/none.json | NONE | both | 1000 | 4 | [-0.154,1.344,0.256] | [-0.039,1.178,0.247] |
| 430 | normal | signs/normal.json | NORMAL | both | 1250 | 5 | [-0.163,1.373,0.245] | [-0.021,1.137,0.294] |
| 431 | nose | signs/nose.json | NOSE | right | 1200 | 5 | [-0.173,1.426,0.195] | — |
| 432 | not | signs/not.json | NOT | right | 1400 | 5 | [-0.128,1.286,0.325] | — |
| 433 | note | signs/note.json | NOTE | both | 1250 | 5 | [-0.136,1.115,0.312] | [-0.012,1.024,0.228] |
| 434 | nothing | signs/nothing.json | NOTHING | both | 1250 | 5 | [-0.164,1.324,0.297] | [0,1.214,0.316] |
| 435 | notice | signs/notice.json | NOTICE | right | 1250 | 5 | [-0.163,1.396,0.229] | — |
| 436 | noun | signs/noun.json | NOUN | both | 1100 | 5 | [-0.155,1.29,0.298] | [-0.018,1.14,0.287] |
| 437 | now | signs/now.json | NOW | both | 1200 | 5 | [-0.159,1.159,0.333] | [-0.004,1.067,0.286] |
| 438 | nowhere | signs/nowhere.json | NOWHERE | both | 1250 | 5 | [-0.145,1.296,0.325] | [-0.042,1.164,0.302] |
| 439 | number | signs/number.json | NUMBER | right | 1039 | 5 | [-0.179,1.345,0.302] | — |
| 440 | observant | signs/observant.json | OBSERVANT | both | 1300 | 5 | [-0.155,1.269,0.304] | [0.001,1.178,0.302] |
| 441 | ocean | signs/ocean.json | OCEAN | both | 1350 | 5 | [-0.155,1.234,0.332] | [-0.042,1.065,0.25] |
| 442 | off | signs/off.json | OFF | both | 900 | 5 | [-0.167,1.295,0.266] | [-0.011,1.156,0.306] |
| 443 | ok | signs/ok.json | OK | right | 1100 | 3 | [-0.165,1.008,0.274] | — |
| 444 | old | signs/old.json | OLD | right | 1250 | 5 | [-0.192,1.305,0.341] | — |
| 445 | once | signs/once.json | ONCE | right | 1200 | 5 | [-0.157,1.197,0.34] | — |
| 446 | one | signs/one.json | ONE | right | 1100 | 5 | [-0.136,1.32,0.296] | — |
| 447 | ongoing | signs/ongoing.json | ONGOING | both | 1100 | 4 | [-0.15,1.261,0.298] | [-0.013,1.158,0.28] |
| 448 | only | signs/only.json | ONLY | right | 980 | 4 | [-0.136,1.141,0.322] | — |
| 449 | open | signs/open.json | OPEN | both | 1100 | 5 | [-0.15,1.229,0.315] | [-0.007,1.138,0.294] |
| 450 | opposite | signs/opposite.json | OPPOSITE | both | 1250 | 5 | [-0.153,1.31,0.271] | [0.011,1.228,0.288] |
| 451 | or | signs/or.json | OR | right | 960 | 5 | [-0.129,1.384,0.236] | — |
| 452 | other | signs/other.json | OTHER | right | 950 | 5 | [-0.177,1.336,0.303] | — |
| 453 | our | signs/our.json | OUR | right | 1080 | 4 | [-0.161,1.266,0.323] | — |
| 454 | outline | signs/outline.json | OUTLINE | both | 1100 | 4 | [-0.149,1.373,0.263] | [-0.028,1.227,0.287] |
| 455 | outside | signs/outside.json | OUTSIDE | both | 1200 | 5 | [-0.16,1.388,0.249] | [-0.011,1.244,0.294] |
| 456 | overcome | signs/overcome.json | OVERCOME | both | 1250 | 4 | [-0.147,1.312,0.288] | [-0.013,1.208,0.293] |
| 457 | pace | signs/pace.json | PACE | both | 1038 | 5 | [-0.195,1.346,0.271] | [-0.015,1.158,0.3] |
| 458 | pack | signs/pack.json | PACK | both | 1250 | 5 | [-0.153,1.198,0.311] | [0.009,1.111,0.284] |
| 459 | package | signs/package.json | PACKAGE | both | 1300 | 5 | [-0.129,1.313,0.277] | [-0.009,1.245,0.286] |
| 460 | paid | signs/paid.json | PAID | both | 1200 | 5 | [-0.17,1.292,0.282] | [0.006,1.176,0.284] |
| 461 | paper | signs/paper.json | PAPER | right | 1140 | 5 | [-0.193,1.351,0.255] | — |
| 462 | parent | signs/parent.json | PARENT | right | 1350 | 5 | [-0.14,1.358,0.304] | — |
| 463 | park | signs/park.json | PARK | both | 1150 | 4 | [-0.176,1.311,0.315] | [-0.02,1.143,0.304] |
| 464 | part | signs/part.json | PART | both | 1250 | 5 | [-0.167,1.352,0.324] | [-0.054,1.158,0.314] |
| 465 | party | signs/party.json | PARTY | both | 950 | 4 | [-0.158,1.313,0.268] | [0.018,1.231,0.291] |
| 466 | passion | signs/passion.json | PASSION | right | 1300 | 5 | [-0.117,1.101,0.342] | — |
| 467 | past | signs/past.json | PAST | right | 1200 | 5 | [-0.191,1.392,0.22] | — |
| 468 | pattern | signs/pattern.json | PATTERN | both | 1300 | 5 | [-0.134,1.129,0.307] | [0.006,1.06,0.26] |
| 469 | pause | signs/pause.json | PAUSE | both | 1200 | 5 | [-0.169,1.339,0.288] | [-0.019,1.174,0.297] |
| 470 | pen | signs/pen.json | PEN | both | 1200 | 5 | [-0.194,1.294,0.321] | [-0.002,1.049,0.275] |
| 471 | people | signs/people.json | PEOPLE | both | 1400 | 5 | [-0.164,1.206,0.323] | [-0.007,1.076,0.29] |
| 472 | perceive | signs/perceive.json | PERCEIVE | right | 1300 | 5 | [-0.161,1.203,0.362] | — |
| 473 | perfect | signs/perfect.json | PERFECT | both | 1250 | 5 | [-0.172,1.331,0.302] | [-0.016,1.162,0.307] |
| 474 | period | signs/period.json | PERIOD | both | 1150 | 4 | [-0.187,1.256,0.313] | [0.011,1.111,0.292] |
| 475 | personality | signs/personality.json | PERSONALITY | right | 1050 | 4 | [-0.202,1.381,0.21] | — |
| 476 | perspective | signs/perspective.json | PERSPECTIVE | right | 1350 | 5 | [-0.177,1.346,0.277] | — |
| 477 | phenomenal | signs/phenomenal.json | PHENOMENAL | both | 1300 | 5 | [-0.183,1.171,0.31] | [0.002,1.052,0.246] |
| 478 | phone | signs/phone.json | PHONE | right | 1060 | 5 | [-0.151,1.44,0.147] | — |
| 479 | photography | signs/photography.json | PHOTOGRAPHY | both | 1150 | 4 | [-0.165,1.168,0.314] | [0.004,1.055,0.251] |
| 480 | phrase | signs/phrase.json | PHRASE | both | 1150 | 5 | [-0.162,1.245,0.311] | [-0.004,1.099,0.282] |
| 481 | pick | signs/pick.json | PICK | right | 950 | 5 | [-0.139,1.365,0.214] | — |
| 482 | picture | signs/picture.json | PICTURE | both | 1120 | 5 | [-0.16,1.221,0.326] | [-0.013,1.096,0.282] |
| 483 | pitch | signs/pitch.json | PITCH | right | 1150 | 3 | [-0.206,1.395,0.274] | — |
| 484 | pixel | signs/pixel.json | PIXEL | both | 1080 | 5 | [-0.169,1.398,0.267] | [-0.021,1.164,0.321] |
| 485 | place | signs/place.json | PLACE | both | 1200 | 5 | [-0.117,1.07,0.309] | [-0.011,1.005,0.233] |
| 486 | plan | signs/plan.json | PLAN | both | 1350 | 5 | [-0.185,1.451,0.17] | [-0.004,1.217,0.312] |
| 487 | plant | signs/plant.json | PLANT | both | 1250 | 5 | [-0.144,1.315,0.319] | [-0.062,1.206,0.295] |
| 488 | play | signs/play.json | PLAY | both | 1250 | 5 | [-0.159,1.188,0.307] | [0.01,1.113,0.284] |
| 489 | please | signs/please.json | PLEASE | right | 1160 | 4 | [-0.1,1.212,0.275] | — |
| 490 | point | signs/point.json | POINT | right | 1150 | 4 | [-0.157,1.202,0.334] | — |
| 491 | pointless | signs/pointless.json | POINTLESS | right | 1250 | 5 | [-0.173,1.259,0.328] | — |
| 492 | pop | signs/pop.json | POP | right | 950 | 4 | [-0.207,1.148,0.357] | — |
| 493 | position | signs/position.json | POSITION | right | 1100 | 4 | [-0.148,1.134,0.315] | — |
| 494 | positive | signs/positive.json | POSITIVE | both | 1250 | 5 | [-0.194,1.294,0.321] | [-0.004,1.068,0.29] |
| 495 | post | signs/post.json | POST | both | 1250 | 5 | [-0.169,1.31,0.305] | [-0.025,1.149,0.288] |
| 496 | posture | signs/posture.json | POSTURE | right | 1150 | 3 | [-0.148,1.231,0.344] | — |
| 497 | power | signs/power.json | POWER | both | 1250 | 5 | [-0.146,1.315,0.323] | [0.016,1.179,0.313] |
| 498 | practical | signs/practical.json | PRACTICAL | both | 1300 | 5 | [-0.148,1.204,0.324] | [-0.006,1.092,0.28] |
| 499 | practice | signs/practice.json | PRACTICE | both | 1188 | 5 | [-0.173,1.458,0.213] | [-0.006,1.234,0.316] |
| 500 | prepare | signs/prepare.json | PREPARE | both | 1250 | 3 | [-0.176,1.231,0.365] | [-0.027,1.043,0.291] |
| 501 | prepared | signs/prepared.json | PREPARED | both | 1250 | 5 | [-0.17,1.249,0.301] | [0.017,1.139,0.291] |
| 502 | present | signs/present.json | PRESENT | both | 1250 | 5 | [-0.158,1.219,0.316] | [0.002,1.129,0.295] |
| 503 | presentation | signs/presentation.json | PRESENTATION | right | 1301 | 5 | [-0.158,1.343,0.277] | — |
| 504 | prior | signs/prior.json | PRIOR | right | 1250 | 5 | [-0.151,1.344,0.289] | — |
| 505 | problem | signs/problem.json | PROBLEM | both | 1243 | 5 | [-0.063,1.319,0.294] | [-0.136,1.127,0.176] |
| 506 | product | signs/product.json | PRODUCT | both | 1250 | 5 | [-0.151,1.172,0.312] | [-0.014,1.057,0.239] |
| 507 | promise | signs/promise.json | PROMISE | both | 1300 | 5 | [-0.194,1.362,0.28] | [0.001,1.176,0.312] |
| 508 | protect | signs/protect.json | PROTECT | both | 1200 | 3 | [-0.329,1.142,0.255] | [-0.011,1.284,0.304] |
| 509 | proven | signs/proven.json | PROVEN | both | 1250 | 5 | [-0.16,1.252,0.315] | [-0.008,1.122,0.287] |
| 510 | public | signs/public.json | PUBLIC | both | 1160 | 5 | [-0.238,1.314,0.346] | [-0.005,1.05,0.3] |
| 511 | put | signs/put.json | PUT | right | 1204 | 5 | [-0.195,1.346,0.271] | — |
| 512 | quarter | signs/quarter.json | QUARTER | right | 1250 | 5 | [-0.166,1.365,0.269] | — |
| 513 | question | signs/question.json | QUESTION | right | 1050 | 5 | [-0.134,1.383,0.194] | — |
| 514 | quick | signs/quick.json | QUICK | right | 1150 | 5 | [-0.163,1.259,0.31] | — |
| 515 | quite | signs/quite.json | QUITE | both | 1200 | 5 | [-0.158,1.285,0.288] | [-0.005,1.18,0.283] |
| 516 | rain | signs/rain.json | RAIN | both | 1100 | 4 | [-0.152,1.408,0.266] | [-0.043,1.237,0.304] |
| 517 | random | signs/random.json | RANDOM | both | 1050 | 4 | [-0.137,1.143,0.31] | [0.009,1.071,0.269] |
| 518 | range | signs/range.json | RANGE | both | 1177 | 5 | [-0.166,1.329,0.309] | [-0.035,1.103,0.29] |
| 519 | read | signs/read.json | READ | both | 1100 | 5 | [-0.154,1.345,0.241] | [-0.024,1.106,0.225] |
| 520 | ready | signs/ready.json | READY | both | 1279 | 5 | [-0.17,1.227,0.319] | [-0.014,1.075,0.27] |
| 521 | real | signs/real.json | REAL | right | 1200 | 5 | [-0.2,1.288,0.261] | — |
| 522 | realize | signs/realize.json | REALIZE | right | 1300 | 5 | [-0.196,1.293,0.325] | — |
| 523 | reason | signs/reason.json | REASON | right | 1300 | 5 | [-0.176,1.462,0.151] | — |
| 524 | record | signs/record.json | RECORD | both | 1250 | 5 | [-0.168,1.377,0.249] | [0.002,1.236,0.305] |
| 525 | relate | signs/relate.json | RELATE | both | 1300 | 5 | [-0.179,1.296,0.309] | [-0.013,1.131,0.294] |
| 526 | remaining | signs/remaining.json | REMAINING | both | 1100 | 4 | [-0.17,1.298,0.313] | [-0.034,1.118,0.275] |
| 527 | remember | signs/remember.json | REMEMBER | right | 1033 | 5 | [-0.213,1.45,0.119] | — |
| 528 | remind | signs/remind.json | REMIND | right | 1250 | 5 | [-0.164,1.394,0.252] | — |
| 529 | remove | signs/remove.json | REMOVE | both | 1250 | 5 | [-0.152,1.256,0.305] | [0.003,1.162,0.297] |
| 530 | replace | signs/replace.json | REPLACE | both | 1300 | 5 | [-0.202,1.394,0.216] | [0.028,1.173,0.295] |
| 531 | resource | signs/resource.json | RESOURCE | both | 1308 | 5 | [-0.175,1.227,0.308] | [0.006,1.088,0.264] |
| 532 | respect | signs/respect.json | RESPECT | right | 1300 | 5 | [-0.169,1.317,0.332] | — |
| 533 | rest | signs/rest.json | REST | both | 1300 | 5 | [-0.142,1.414,0.248] | [-0.019,1.28,0.307] |
| 534 | result | signs/result.json | RESULT | both | 1250 | 5 | [-0.152,1.204,0.322] | [-0.012,1.105,0.284] |
| 535 | retire | signs/retire.json | RETIRE | both | 1150 | 4 | [-0.155,1.303,0.296] | [-0.02,1.178,0.289] |
| 536 | rich | signs/rich.json | RICH | both | 1250 | 5 | [-0.179,1.227,0.332] | [0,1.087,0.293] |
| 537 | ring | signs/ring.json | RING | right | 1100 | 4 | [-0.165,1.23,0.307] | — |
| 538 | risk | signs/risk.json | RISK | right | 1250 | 5 | [-0.169,1.253,0.312] | — |
| 539 | river | signs/river.json | RIVER | both | 1300 | 5 | [-0.171,1.271,0.296] | [-0.012,1.129,0.268] |
| 540 | road | signs/road.json | ROAD | both | 1250 | 5 | [-0.185,1.269,0.333] | [0.014,1.136,0.33] |
| 541 | robot | signs/robot.json | ROBOT | both | 1220 | 5 | [-0.162,1.319,0.275] | [-0.015,1.181,0.276] |
| 542 | roll | signs/roll.json | ROLL | both | 1050 | 4 | [-0.137,1.305,0.284] | [-0.015,1.216,0.286] |
| 543 | room | signs/room.json | ROOM | both | 1200 | 5 | [-0.192,1.304,0.342] | [-0.036,1.094,0.305] |
| 544 | rule | signs/rule.json | RULE | both | 1300 | 5 | [-0.174,1.294,0.276] | [0.03,1.201,0.296] |
| 545 | safe | signs/safe.json | SAFE | both | 1250 | 5 | [-0.193,1.386,0.263] | [0.009,1.218,0.32] |
| 546 | same | signs/same.json | SAME | both | 1334 | 5 | [-0.189,1.359,0.252] | [0.004,1.147,0.287] |
| 547 | sat | signs/sat.json | SAT | both | 1200 | 5 | [-0.162,1.406,0.225] | [-0.019,1.233,0.28] |
| 548 | say | signs/say.json | SAY | right | 1150 | 5 | [-0.139,1.251,0.295] | — |
| 549 | scene | signs/scene.json | SCENE | both | 1100 | 5 | [-0.146,1.378,0.222] | [-0.048,1.193,0.221] |
| 550 | schedule | signs/schedule.json | SCHEDULE | both | 1150 | 4 | [-0.197,1.334,0.28] | [-0.001,1.14,0.286] |
| 551 | school | signs/school.json | SCHOOL | both | 1120 | 5 | [-0.149,1.262,0.31] | [-0.017,1.155,0.291] |
| 552 | science | signs/science.json | SCIENCE | both | 1300 | 5 | [-0.151,1.388,0.265] | [-0.018,1.171,0.301] |
| 553 | scientific | signs/scientific.json | SCIENTIFIC | both | 1300 | 5 | [-0.209,1.362,0.29] | [0.025,1.197,0.34] |
| 554 | scream | signs/scream.json | SCREAM | right | 1300 | 5 | [-0.217,1.36,0.248] | — |
| 555 | screen | signs/screen.json | SCREEN | both | 1106 | 5 | [-0.198,1.31,0.272] | [0.014,1.121,0.277] |
| 556 | second | signs/second.json | SECOND | right | 980 | 5 | [-0.161,1.406,0.268] | — |
| 557 | see | signs/see.json | SEE | right | 1300 | 5 | [-0.146,1.437,0.21] | — |
| 558 | self | signs/self.json | SELF | right | 1200 | 5 | [-0.171,1.415,0.207] | — |
| 559 | sell | signs/sell.json | SELL | both | 1200 | 5 | [-0.219,1.259,0.258] | [0.021,1.086,0.219] |
| 560 | send | signs/send.json | SEND | both | 1250 | 5 | [-0.181,1.389,0.295] | [-0.052,1.157,0.303] |
| 561 | sensation | signs/sensation.json | SENSATION | right | 1300 | 5 | [-0.174,1.356,0.243] | — |
| 562 | sense | signs/sense.json | SENSE | right | 1150 | 4 | [-0.147,1.364,0.307] | — |
| 563 | sentence | signs/sentence.json | SENTENCE | both | 1100 | 4 | [-0.201,1.189,0.366] | [0.026,1.011,0.299] |
| 564 | server | signs/server.json | SERVER | both | 1250 | 5 | [-0.207,1.317,0.285] | [0.015,1.133,0.291] |
| 565 | session | signs/session.json | SESSION | both | 1250 | 5 | [-0.143,1.309,0.344] | [-0.049,1.176,0.328] |
| 566 | set | signs/set.json | SET | both | 1200 | 5 | [-0.138,1.132,0.312] | [-0.003,1.044,0.247] |
| 567 | setting | signs/setting.json | SETTING | both | 1250 | 5 | [-0.182,1.344,0.247] | [0.001,1.183,0.27] |
| 568 | seven | signs/seven.json | SEVEN | both | 900 | 5 | [-0.169,1.287,0.315] | [-0.007,1.156,0.308] |
| 569 | shadow | signs/shadow.json | SHADOW | both | 1250 | 5 | [-0.179,1.288,0.308] | [-0.014,1.12,0.283] |
| 570 | share | signs/share.json | SHARE | right | 1124 | 5 | [-0.147,1.462,0.205] | — |
| 571 | she | signs/she.json | SHE | right | 960 | 5 | [-0.222,1.267,0.366] | — |
| 572 | shed | signs/shed.json | SHED | both | 1150 | 4 | [-0.162,1.191,0.365] | [-0.036,1.013,0.255] |
| 573 | should | signs/should.json | SHOULD | right | 950 | 5 | [-0.226,1.265,0.257] | — |
| 574 | shout | signs/shout.json | SHOUT | right | 950 | 4 | [-0.174,1.249,0.334] | — |
| 575 | show | signs/show.json | SHOW | right | 1050 | 5 | [-0.166,1.29,0.267] | [-0.019,1.127,0.238] |
| 576 | sick | signs/sick.json | SICK | both | 1250 | 5 | [-0.19,1.461,0.145] | [0.005,1.231,0.306] |
| 577 | side | signs/side.json | SIDE | right | 1200 | 5 | [-0.097,1.361,0.247] | — |
| 578 | silence | signs/silence.json | SILENCE | right | 1200 | 3 | [-0.168,1.408,0.211] | — |
| 579 | silent | signs/silent.json | SILENT | both | 1300 | 5 | [-0.135,1.111,0.319] | [-0.018,1.009,0.218] |
| 580 | similar | signs/similar.json | SIMILAR | both | 1250 | 5 | [-0.206,1.275,0.32] | [-0.011,1.064,0.269] |
| 581 | simple | signs/simple.json | SIMPLE | right | 1150 | 5 | [-0.172,1.342,0.283] | — |
| 582 | simply | signs/simply.json | SIMPLY | right | 1200 | 5 | [-0.11,1.136,0.348] | — |
| 583 | sing | signs/sing.json | SING | right | 1250 | 5 | [-0.185,1.451,0.17] | — |
| 584 | single | signs/single.json | SINGLE | right | 960 | 5 | [-0.134,1.132,0.342] | — |
| 585 | sister | signs/sister.json | SISTER | both | 1300 | 5 | [-0.149,1.158,0.329] | [-0.016,1.031,0.238] |
| 586 | sit | signs/sit.json | SIT | both | 1200 | 5 | [-0.165,1.374,0.239] | [-0.021,1.137,0.294] |
| 587 | situation | signs/situation.json | SITUATION | both | 1100 | 4 | [-0.257,1.271,0.351] | [0.036,1.016,0.307] |
| 588 | six | signs/six.json | SIX | both | 900 | 5 | [-0.162,1.272,0.314] | [-0.003,1.16,0.306] |
| 589 | skill | signs/skill.json | SKILL | both | 1161 | 5 | [-0.157,1.344,0.275] | [-0.022,1.178,0.296] |
| 590 | skilled | signs/skilled.json | SKILLED | both | 1250 | 5 | [-0.204,1.248,0.33] | [-0.005,1.161,0.316] |
| 591 | sky | signs/sky.json | SKY | right | 1050 | 4 | [-0.148,1.402,0.253] | — |
| 592 | sleep | signs/sleep.json | SLEEP | right | 1150 | 4 | [-0.152,1.434,0.161] | — |
| 593 | slide | signs/slide.json | SLIDE | both | 1000 | 5 | [-0.12,1.398,0.196] | [-0.011,1.156,0.306] |
| 594 | slow | signs/slow.json | SLOW | right | 1179 | 5 | [-0.166,1.363,0.312] | — |
| 595 | slowly | signs/slowly.json | SLOWLY | both | 1300 | 5 | [-0.167,1.18,0.315] | [-0.016,1.032,0.212] |
| 596 | small | signs/small.json | SMALL | both | 1040 | 5 | [-0.156,1.199,0.33] | [0.001,1.105,0.301] |
| 597 | smile | signs/smile.json | SMILE | both | 1250 | 5 | [-0.188,1.295,0.318] | [-0.023,1.116,0.29] |
| 598 | soccer | signs/soccer.json | SOCCER | both | 1000 | 4 | [-0.194,1.383,0.281] | [0,1.115,0.284] |
| 599 | social | signs/social.json | SOCIAL | both | 1250 | 5 | [-0.169,1.238,0.309] | [-0.02,1.08,0.243] |
| 600 | somatic | signs/somatic.json | SOMATIC | both | 1250 | 5 | [-0.18,1.236,0.319] | [-0.015,1.084,0.266] |
| 601 | some | signs/some.json | SOME | both | 1020 | 4 | [-0.127,1.218,0.28] | [0.013,1.132,0.281] |
| 602 | somebody | signs/somebody.json | SOMEBODY | right | 1200 | 5 | [-0.138,1.383,0.274] | — |
| 603 | something | signs/something.json | SOMETHING | right | 980 | 4 | [-0.196,1.257,0.264] | — |
| 604 | sometimes | signs/sometimes.json | SOMETIMES | both | 1250 | 5 | [-0.216,1.341,0.258] | [0.05,1.235,0.306] |
| 605 | somewhere | signs/somewhere.json | SOMEWHERE | both | 1121 | 5 | [-0.164,1.209,0.311] | [0.01,1.093,0.272] |
| 606 | song | signs/song.json | SONG | both | 1300 | 5 | [-0.196,1.314,0.32] | [-0.012,1.107,0.301] |
| 607 | soon | signs/soon.json | SOON | right | 950 | 4 | [-0.15,1.37,0.271] | — |
| 608 | sorry | signs/sorry.json | SORRY | right | 1250 | 5 | [-0.186,1.359,0.279] | — |
| 609 | soul | signs/soul.json | SOUL | right | 1300 | 5 | [-0.169,1.398,0.221] | — |
| 610 | sound | signs/sound.json | SOUND | right | 1080 | 5 | [-0.151,1.441,0.228] | — |
| 611 | space | signs/space.json | SPACE | both | 1350 | 5 | [-0.197,1.355,0.289] | [-0.012,1.146,0.301] |
| 612 | speaker | signs/speaker.json | SPEAKER | both | 1300 | 5 | [-0.162,1.242,0.32] | [-0.018,1.094,0.27] |
| 613 | special | signs/special.json | SPECIAL | both | 1250 | 5 | [-0.169,1.339,0.288] | [-0.005,1.239,0.313] |
| 614 | speech | signs/speech.json | SPEECH | both | 1250 | 4 | [-0.168,1.196,0.342] | [-0.032,1.041,0.239] |
| 615 | speed | signs/speed.json | SPEED | both | 1200 | 5 | [-0.172,1.342,0.283] | [0.017,1.26,0.312] |
| 616 | spend | signs/spend.json | SPEND | both | 1250 | 5 | [-0.181,1.44,0.211] | [0.002,1.236,0.305] |
| 617 | spice | signs/spice.json | SPICE | both | 1200 | 5 | [-0.172,1.317,0.295] | [-0.021,1.137,0.294] |
| 618 | sponsor | signs/sponsor.json | SPONSOR | both | 1050 | 4 | [-0.16,1.313,0.274] | [-0.008,1.191,0.278] |
| 619 | spring | signs/spring.json | SPRING | both | 1100 | 4 | [-0.108,1.131,0.352] | [-0.056,0.977,0.175] |
| 620 | stage | signs/stage.json | STAGE | right | 1272 | 5 | [-0.174,1.391,0.266] | — |
| 621 | stand | signs/stand.json | STAND | right | 1244 | 5 | [-0.19,1.331,0.337] | — |
| 622 | start | signs/start.json | START | both | 1250 | 5 | [-0.169,1.342,0.283] | [0,1.293,0.305] |
| 623 | statistics | signs/statistics.json | STATISTICS | both | 1300 | 5 | [-0.217,1.367,0.234] | [0.022,1.145,0.281] |
| 624 | step | signs/step.json | STEP | right | 1200 | 5 | [-0.161,1.337,0.29] | [0.132,0.988,0.187] |
| 625 | still | signs/still.json | STILL | right | 1040 | 4 | [-0.136,1.226,0.285] | — |
| 626 | stop | signs/stop.json | STOP | both | 1200 | 5 | [-0.179,1.341,0.286] | [0.007,1.248,0.32] |
| 627 | store | signs/store.json | STORE | both | 1250 | 5 | [-0.169,1.336,0.291] | [-0.019,1.163,0.296] |
| 628 | story | signs/story.json | STORY | both | 1200 | 5 | [-0.176,1.217,0.313] | [-0.003,1.061,0.244] |
| 629 | straightforward | signs/straightforward.json | STRAIGHTFORWARD | right | 1050 | 4 | [-0.154,1.399,0.235] | — |
| 630 | street | signs/street.json | STREET | both | 1094 | 5 | [-0.136,1.453,0.211] | [-0.039,1.251,0.305] |
| 631 | stretch | signs/stretch.json | STRETCH | both | 1100 | 4 | [-0.176,1.306,0.337] | [-0.056,1.09,0.279] |
| 632 | strong | signs/strong.json | STRONG | both | 1250 | 5 | [-0.198,1.312,0.294] | [-0.034,1.106,0.278] |
| 633 | structure | signs/structure.json | STRUCTURE | both | 1239 | 5 | [-0.167,1.226,0.319] | [-0.014,1.075,0.27] |
| 634 | study | signs/study.json | STUDY | both | 1180 | 5 | [-0.227,1.262,0.258] | [0.021,1.085,0.22] |
| 635 | subject | signs/subject.json | SUBJECT | both | 1250 | 5 | [-0.17,1.215,0.352] | [-0.026,1.066,0.29] |
| 636 | subscribe | signs/subscribe.json | SUBSCRIBE | both | 950 | 4 | [-0.187,1.291,0.286] | [0.012,1.143,0.283] |
| 637 | substance | signs/substance.json | SUBSTANCE | both | 1300 | 5 | [-0.181,1.234,0.33] | [-0.017,1.033,0.231] |
| 638 | subtle | signs/subtle.json | SUBTLE | right | 1200 | 5 | [-0.17,1.39,0.24] | — |
| 639 | sudden | signs/sudden.json | SUDDEN | right | 1000 | 4 | [-0.171,1.344,0.252] | — |
| 640 | summer | signs/summer.json | SUMMER | right | 1300 | 5 | [-0.291,1.296,0.283] | — |
| 641 | super | signs/super.json | SUPER | right | 1300 | 5 | [-0.165,1.399,0.249] | — |
| 642 | sure | signs/sure.json | SURE | right | 1200 | 5 | [-0.123,1.349,0.303] | — |
| 643 | sweden | signs/sweden.json | SWEDEN | both | 1250 | 5 | [-0.197,1.263,0.298] | [-0.01,1.087,0.249] |
| 644 | synchronicity | signs/synchronicity.json | SYNCHRONICITY | both | 1300 | 5 | [-0.152,1.201,0.336] | [-0.038,1.027,0.214] |
| 645 | system | signs/system.json | SYSTEM | right | 1025 | 5 | [-0.198,1.35,0.261] | — |
| 646 | take | signs/take.json | TAKE | right | 1000 | 4 | [-0.172,1.292,0.279] | — |
| 647 | teach | signs/teach.json | TEACH | both | 1300 | 4 | [-0.145,1.155,0.32] | [0.001,1.098,0.293] |
| 648 | teacher | signs/teacher.json | TEACHER | both | 1220 | 5 | [-0.199,1.41,0.214] | [0.006,1.199,0.313] |
| 649 | team | signs/team.json | TEAM | both | 1150 | 5 | [-0.118,1.092,0.306] | [0.001,1.042,0.261] |
| 650 | technique | signs/technique.json | TECHNIQUE | both | 1300 | 5 | [-0.155,1.206,0.319] | [0.005,1.131,0.302] |
| 651 | tell | signs/tell.json | TELL | right | 1000 | 5 | [-0.105,1.389,0.161] | — |
| 652 | ten | signs/ten.json | TEN | right | 1200 | 5 | [-0.175,1.3,0.3] | — |
| 653 | test | signs/test.json | TEST | both | 1250 | 5 | [-0.16,1.226,0.306] | [-0.009,1.123,0.274] |
| 654 | thank_you | signs/thank_you.json | THANK_YOU | right | 1100 | 4 | [-0.15,1.4,0.209] | — |
| 655 | that | signs/that.json | THAT | right | 1000 | 4 | [-0.177,1.258,0.365] | — |
| 656 | theme | signs/theme.json | THEME | both | 1000 | 4 | [-0.203,1.316,0.331] | [-0.023,1.103,0.31] |
| 657 | they | signs/they.json | THEY | right | 1150 | 5 | [-0.215,1.217,0.281] | — |
| 658 | thing | signs/thing.json | THING | right | 960 | 4 | [-0.16,1.22,0.299] | — |
| 659 | think | signs/think.json | THINK | right | 1100 | 5 | [-0.247,1.357,0.21] | — |
| 660 | third | signs/third.json | THIRD | right | 1000 | 5 | [-0.154,1.401,0.272] | — |
| 661 | thirty | signs/thirty.json | THIRTY | right | 1100 | 4 | [-0.164,1.195,0.312] | — |
| 662 | this | signs/this.json | THIS | right | 1000 | 4 | [-0.187,1.071,0.287] | — |
| 663 | thousand | signs/thousand.json | THOUSAND | both | 1200 | 4 | [-0.172,1.149,0.308] | [-0.004,1.067,0.286] |
| 664 | three | signs/three.json | THREE | right | 850 | 5 | [-0.149,1.401,0.152] | — |
| 665 | throw | signs/throw.json | THROW | right | 1250 | 3 | [-0.215,1.031,0.3] | — |
| 666 | ticket | signs/ticket.json | TICKET | both | 1150 | 4 | [-0.164,1.204,0.335] | [-0.007,1.08,0.287] |
| 667 | tilt | signs/tilt.json | TILT | right | 1200 | 5 | [-0.145,1.177,0.342] | — |
| 668 | time | signs/time.json | TIME | both | 1300 | 5 | [-0.234,1.286,0.335] | [0.068,1.105,0.364] |
| 669 | tip | signs/tip.json | TIP | both | 1200 | 5 | [-0.167,1.374,0.24] | [-0.021,1.137,0.294] |
| 670 | tired | signs/tired.json | TIRED | both | 1150 | 5 | [-0.179,1.457,0.153] | [0.02,1.287,0.294] |
| 671 | today | signs/today.json | TODAY | both | 1060 | 5 | [-0.192,1.356,0.279] | [0.001,1.183,0.309] |
| 672 | together | signs/together.json | TOGETHER | both | 1250 | 5 | [-0.17,1.334,0.311] | [-0.047,1.139,0.288] |
| 673 | tomorrow | signs/tomorrow.json | TOMORROW | right | 1050 | 3 | [-0.329,1.142,0.255] | — |
| 674 | tone | signs/tone.json | TONE | right | 1100 | 3 | [-0.343,1.138,0.24] | — |
| 675 | tools | signs/tools.json | TOOLS | both | 1250 | 5 | [-0.188,1.343,0.277] | [-0.016,1.053,0.268] |
| 676 | topic | signs/topic.json | TOPIC | both | 1250 | 5 | [-0.144,1.278,0.292] | [-0.019,1.176,0.278] |
| 677 | train | signs/train.json | TRAIN | both | 1300 | 5 | [-0.195,1.29,0.319] | [-0.004,1.068,0.29] |
| 678 | transform | signs/transform.json | TRANSFORM | both | 1300 | 5 | [-0.12,1.124,0.32] | [-0.014,1.041,0.252] |
| 679 | travel | signs/travel.json | TRAVEL | right | 1000 | 4 | [-0.18,1.303,0.294] | — |
| 680 | tree | signs/tree.json | TREE | both | 1098 | 5 | [-0.192,1.3,0.276] | [0.014,1.121,0.277] |
| 681 | trip | signs/trip.json | TRIP | right | 1150 | 5 | [-0.171,1.281,0.312] | — |
| 682 | true | signs/true.json | TRUE | right | 1020 | 5 | [-0.17,1.449,0.22] | — |
| 683 | trust | signs/trust.json | TRUST | both | 1250 | 3 | [-0.217,1.201,0.346] | [-0.002,0.978,0.218] |
| 684 | try | signs/try.json | TRY | right | 1116 | 5 | [-0.215,1.343,0.324] | — |
| 685 | tumble | signs/tumble.json | TUMBLE | both | 1250 | 5 | [-0.152,1.255,0.291] | [0.023,1.201,0.3] |
| 686 | tune | signs/tune.json | TUNE | right | 950 | 4 | [-0.182,1.339,0.255] | — |
| 687 | turbo | signs/turbo.json | TURBO | both | 1200 | 5 | [-0.165,1.354,0.296] | [0.001,1.224,0.322] |
| 688 | turn | signs/turn.json | TURN | both | 1200 | 5 | [-0.135,1.382,0.252] | [-0.036,1.244,0.277] |
| 689 | twenty | signs/twenty.json | TWENTY | right | 950 | 5 | [-0.142,1.371,0.208] | — |
| 690 | two | signs/two.json | TWO | right | 850 | 5 | [-0.166,1.355,0.243] | — |
| 691 | ultimate | signs/ultimate.json | ULTIMATE | right | 1300 | 5 | [-0.166,1.23,0.343] | — |
| 692 | uncomfortable | signs/uncomfortable.json | UNCOMFORTABLE | both | 1300 | 5 | [-0.2,1.369,0.306] | [-0.02,1.157,0.328] |
| 693 | under | signs/under.json | UNDER | both | 1250 | 5 | [-0.175,1.293,0.323] | [-0.019,1.123,0.3] |
| 694 | understand | signs/understand.json | UNDERSTAND | right | 1040 | 5 | [-0.189,1.414,0.222] | — |
| 695 | united | signs/united.json | UNITED | both | 1300 | 5 | [-0.14,1.394,0.259] | [-0.06,1.215,0.277] |
| 696 | until | signs/until.json | UNTIL | both | 1300 | 5 | [-0.162,1.357,0.319] | [-0.059,1.166,0.309] |
| 697 | upon | signs/upon.json | UPON | both | 1200 | 5 | [-0.147,1.325,0.265] | [0.006,1.243,0.285] |
| 698 | usually | signs/usually.json | USUALLY | right | 1300 | 3 | [-0.174,1.344,0.273] | — |
| 699 | valuable | signs/valuable.json | VALUABLE | both | 1250 | 5 | [-0.189,1.276,0.305] | [0.01,1.132,0.296] |
| 700 | very | signs/very.json | VERY | right | 1150 | 5 | [-0.174,1.343,0.283] | — |
| 701 | video | signs/video.json | VIDEO | both | 1100 | 5 | [-0.195,1.396,0.137] | [0.007,1.189,0.259] |
| 702 | village | signs/village.json | VILLAGE | both | 1300 | 5 | [-0.152,1.151,0.315] | [-0.001,1.04,0.24] |
| 703 | vision | signs/vision.json | VISION | both | 1350 | 5 | [-0.164,1.241,0.322] | [-0.013,1.115,0.287] |
| 704 | voice | signs/voice.json | VOICE | right | 1100 | 3 | [-0.307,1.173,0.297] | — |
| 705 | volume | signs/volume.json | VOLUME | both | 1200 | 3 | [-0.156,1.138,0.348] | [-0.011,1.039,0.288] |
| 706 | wait | signs/wait.json | WAIT | both | 1250 | 5 | [-0.157,1.167,0.308] | [0.013,1.094,0.279] |
| 707 | wake | signs/wake.json | WAKE | both | 1050 | 4 | [-0.209,1.242,0.302] | [0.017,1.046,0.233] |
| 708 | walk | signs/walk.json | WALK | both | 1350 | 5 | [-0.158,1.344,0.263] | [-0.006,1.22,0.285] |
| 709 | wall | signs/wall.json | WALL | both | 1250 | 5 | [-0.187,1.242,0.354] | [-0.018,1.076,0.308] |
| 710 | want | signs/want.json | WANT | both | 1400 | 5 | [-0.101,1.347,0.303] | [-0.114,1.161,0.229] |
| 711 | warmup | signs/warmup.json | WARMUP | both | 1250 | 3 | [-0.143,1.131,0.331] | [0.001,1.054,0.284] |
| 712 | watch | signs/watch.json | WATCH | right | 1250 | 5 | [-0.187,1.45,0.164] | — |
| 713 | water | signs/water.json | WATER | right | 1500 | 6 | [-0.128,1.413,0.241] | — |
| 714 | way | signs/way.json | WAY | both | 1150 | 4 | [-0.167,1.394,0.282] | [-0.062,1.172,0.288] |
| 715 | we | signs/we.json | WE | right | 1250 | 5 | [-0.073,1.136,0.342] | — |
| 716 | weak | signs/weak.json | WEAK | both | 1200 | 5 | [-0.177,1.296,0.314] | [-0.003,1.16,0.313] |
| 717 | weather | signs/weather.json | WEATHER | both | 1250 | 5 | [-0.172,1.383,0.251] | [-0.002,1.233,0.303] |
| 718 | week | signs/week.json | WEEK | right | 1209 | 5 | [-0.114,1.098,0.31] | — |
| 719 | weekend | signs/weekend.json | WEEKEND | both | 950 | 4 | [-0.118,1.121,0.334] | [-0.014,1.031,0.263] |
| 720 | weight | signs/weight.json | WEIGHT | both | 1150 | 5 | [-0.159,1.19,0.312] | [-0.013,1.072,0.249] |
| 721 | weird | signs/weird.json | WEIRD | right | 1250 | 5 | [-0.131,1.148,0.323] | — |
| 722 | welcome | signs/welcome.json | WELCOME | both | 1300 | 5 | [-0.137,1.36,0.296] | [-0.052,1.192,0.298] |
| 723 | what | signs/what.json | WHAT | both | 1500 | 5 | [-0.165,1.212,0.36] | [-0.012,1.058,0.302] |
| 724 | when | signs/when.json | WHEN | both | 1400 | 5 | [-0.127,1.162,0.35] | [-0.004,1.076,0.312] |
| 725 | where | signs/where.json | WHERE | right | 1040 | 4 | [-0.17,1.289,0.289] | — |
| 726 | while | signs/while.json | WHILE | right | 1274 | 5 | [-0.172,1.269,0.303] | — |
| 727 | who | signs/who.json | WHO | right | 1020 | 4 | [-0.145,1.407,0.187] | — |
| 728 | why | signs/why.json | WHY | right | 1120 | 5 | [-0.137,1.45,0.176] | — |
| 729 | will | signs/will.json | WILL | right | 1100 | 5 | [-0.151,1.227,0.307] | — |
| 730 | win | signs/win.json | WIN | right | 1000 | 5 | [-0.145,1.337,0.24] | — |
| 731 | wind | signs/wind.json | WIND | both | 1180 | 5 | [-0.163,1.239,0.316] | [-0.002,1.127,0.292] |
| 732 | window | signs/window.json | WINDOW | both | 1250 | 5 | [-0.149,1.161,0.31] | [0.015,1.088,0.279] |
| 733 | wise | signs/wise.json | WISE | right | 1250 | 5 | [-0.168,1.285,0.287] | — |
| 734 | without | signs/without.json | WITHOUT | both | 1100 | 5 | [-0.162,1.386,0.233] | [-0.016,1.194,0.269] |
| 735 | word | signs/word.json | WORD | both | 1050 | 4 | [-0.147,1.19,0.366] | [-0.039,1.035,0.277] |
| 736 | work | signs/work.json | WORK | both | 1250 | 5 | [-0.16,1.241,0.298] | [0.01,1.124,0.301] |
| 737 | world | signs/world.json | WORLD | both | 1220 | 5 | [-0.19,1.434,0.23] | [-0.031,1.166,0.31] |
| 738 | worse | signs/worse.json | WORSE | both | 1200 | 5 | [-0.161,1.336,0.261] | [0.02,1.246,0.298] |
| 739 | worth | signs/worth.json | WORTH | both | 1250 | 5 | [-0.148,1.197,0.306] | [0.03,1.141,0.301] |
| 740 | wow | signs/wow.json | WOW | both | 1250 | 5 | [-0.197,1.299,0.316] | [-0.016,1.088,0.282] |
| 741 | write | signs/write.json | WRITE | both | 1180 | 5 | [-0.182,1.3,0.321] | [0.011,1.16,0.329] |
| 742 | wrong | signs/wrong.json | WRONG | right | 1040 | 5 | [-0.168,1.315,0.305] | — |
| 743 | year | signs/year.json | YEAR | both | 1240 | 5 | [-0.2,1.307,0.282] | [-0.003,1.1,0.277] |
| 744 | yes | signs/yes.json | YES | right | 1200 | 5 | [-0.171,1.347,0.282] | — |
| 745 | yesterday | signs/yesterday.json | YESTERDAY | right | 1050 | 3 | [-0.174,1.391,0.258] | — |
| 746 | you | signs/you.json | YOU | right | 1200 | 5 | [-0.126,1.284,0.326] | — |
| 747 | your | signs/your.json | YOUR | right | 1200 | 5 | [-0.179,1.261,0.343] | — |
| 748 | zero | signs/zero.json | ZERO | right | 1000 | 4 | [-0.161,1.113,0.299] | — |
| 749 | alphabet/a | signs/alphabet/a.json | A | both | 1150 | 3 | [-0.152,1.281,0.305] | [0.005,1.116,0.294] |
| 750 | alphabet/b | signs/alphabet/b.json | B | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 751 | alphabet/c | signs/alphabet/c.json | C | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 752 | alphabet/d | signs/alphabet/d.json | D | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 753 | alphabet/e | signs/alphabet/e.json | E | both | 1150 | 3 | [-0.15,1.22,0.323] | [0.005,1.116,0.294] |
| 754 | alphabet/f | signs/alphabet/f.json | F | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 755 | alphabet/g | signs/alphabet/g.json | G | both | 1150 | 3 | [-0.166,1.138,0.328] | [0.01,1.033,0.26] |
| 756 | alphabet/h | signs/alphabet/h.json | H | both | 1150 | 3 | [-0.166,1.138,0.328] | [0.01,1.033,0.26] |
| 757 | alphabet/i | signs/alphabet/i.json | I | both | 1150 | 3 | [-0.145,1.164,0.329] | [0.005,1.116,0.294] |
| 758 | alphabet/j | signs/alphabet/j.json | J | both | 1150 | 3 | [-0.166,1.138,0.328] | [0.01,1.033,0.26] |
| 759 | alphabet/k | signs/alphabet/k.json | K | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 760 | alphabet/l | signs/alphabet/l.json | L | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 761 | alphabet/m | signs/alphabet/m.json | M | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 762 | alphabet/n | signs/alphabet/n.json | N | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 763 | alphabet/o | signs/alphabet/o.json | O | both | 1150 | 3 | [-0.142,1.113,0.323] | [0.005,1.116,0.294] |
| 764 | alphabet/p | signs/alphabet/p.json | P | both | 1150 | 3 | [-0.128,1.205,0.337] | [-0.042,1.107,0.282] |
| 765 | alphabet/q | signs/alphabet/q.json | Q | both | 1150 | 3 | [-0.166,1.138,0.328] | [0.01,1.033,0.26] |
| 766 | alphabet/r | signs/alphabet/r.json | R | both | 1150 | 3 | [-0.166,1.138,0.328] | [0.01,1.033,0.26] |
| 767 | alphabet/s | signs/alphabet/s.json | S | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 768 | alphabet/t | signs/alphabet/t.json | T | both | 1150 | 3 | [-0.128,1.205,0.337] | [-0.042,1.107,0.282] |
| 769 | alphabet/u | signs/alphabet/u.json | U | both | 1150 | 3 | [-0.137,1.072,0.313] | [0.005,1.116,0.294] |
| 770 | alphabet/v | signs/alphabet/v.json | V | both | 1150 | 3 | [-0.166,1.138,0.328] | [0.01,1.033,0.26] |
| 771 | alphabet/w | signs/alphabet/w.json | W | both | 1150 | 3 | [-0.155,1.193,0.321] | [0.005,1.116,0.294] |
| 772 | alphabet/x | signs/alphabet/x.json | X | both | 1150 | 3 | [-0.188,1.251,0.295] | [0.026,1.129,0.281] |
| 773 | alphabet/y | signs/alphabet/y.json | Y | both | 1150 | 3 | [-0.166,1.138,0.328] | [0.01,1.033,0.26] |
| 774 | alphabet/z | signs/alphabet/z.json | Z | both | 1150 | 3 | [-0.151,1.099,0.312] | [0.007,1.03,0.253] |

---

### F.2 Complete Segment-by-Segment Translation Catalog — Preset 3 (B-zN3MbwFTg: *Journey and Trip - English In A Minute*)

#### Segment 1 (0.00s -> 7.52s)
- **Source Transcript:** "Hi, Sean here again. Now, we all love going on holiday, but these two words can cause problems."
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["HEY","FS_SEAN","HERE","AGAIN","NOW","WE","ALL","CONTINUE","LOVE","BUT","THIS","TWO","WORD","PROBLEM"]
- **Playable Signs:** ["hey","fs_sean","here","again","now","we","all","continue","love","but","this","two","word","problem"]
- **Non-Manual Markers:** []
- **Unknown Terms:** ["HOLIDAY","CAUSE"]

#### Segment 2 (7.52s -> 12.88s)
- **Source Transcript:** "So, a journey is a noun and refers to a single piece of travel."
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["JOURNEY","SINGLE","PART","TRAVEL"]
- **Playable Signs:** ["journey","single","part","travel"]
- **Non-Manual Markers:** []
- **Unknown Terms:** ["NOUN","REFERS"]

#### Segment 3 (13.84s -> 21.36s)
- **Source Transcript:** "So, when you move from one place to another by car, plane, train, bus,"
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["WHEN","YOU","ONE","PLACE","OTHER","CAR","TRAIN","MOVE"]
- **Playable Signs:** ["when","you","one","place","other","car","train","move"]
- **Non-Manual Markers:** []
- **Unknown Terms:** ["PLANE","BUS"]

#### Segment 4 (21.36s -> 25.36s)
- **Source Transcript:** "the journey to London takes three hours by bus."
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["JOURNEY","FS_LONDON","THREE","HOUR"]
- **Playable Signs:** ["journey","fs_london","three","hour"]
- **Non-Manual Markers:** []
- **Unknown Terms:** ["TAKES","BUS"]

#### Segment 5 (25.36s -> 33.52s)
- **Source Transcript:** "A trip is also a noun but usually refers to more than one journey and the time you spend in a place."
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["ALSO","BUT","USUALLY","MORE","ONE","JOURNEY","TIME","YOU","SPEND","PLACE"]
- **Playable Signs:** ["also","but","usually","more","one","journey","time","you","spend","place"]
- **Non-Manual Markers:** []
- **Unknown Terms:** ["TRIP","NOUN","REFERS"]

#### Segment 6 (33.52s -> 40.48s)
- **Source Transcript:** "So if someone asks, how was your trip? They're asking about the whole time you are away,"
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["IF","SOMEBODY","YOUR","HOW","THEY","ASK","ALL","TIME","YOU","MOVE"]
- **Playable Signs:** ["if","somebody","your","how","they","ask","all","time","you","move"]
- **Non-Manual Markers:** ["WH_QUESTION","NMM-WH-BROW-FURROW","NMM-COND-BROW-RAISE"]
- **Unknown Terms:** ["ASKS","TRIP"]

#### Segment 7 (41.20s -> 42.56s)
- **Source Transcript:** "not the journey."
- **Translation Status:** TRANSLATION_SUPPORTED
- **ISL Gloss:** ["JOURNEY","NOT"]
- **Playable Signs:** ["journey","not"]
- **Non-Manual Markers:** ["NEGATION","NMM-NEG-HEADSHAKE"]
- **Unknown Terms:** []

#### Segment 8 (42.56s -> 44.64s)
- **Source Transcript:** "How was your camping trip, Sian?"
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["YOUR","FS_SIAN","HOW"]
- **Playable Signs:** ["your","fs_sian","how"]
- **Non-Manual Markers:** ["WH_QUESTION","NMM-WH-BROW-FURROW"]
- **Unknown Terms:** ["CAMPING","TRIP"]

#### Segment 9 (44.64s -> 47.92s)
- **Source Transcript:** "It was fun but it rained all weekend."
- **Translation Status:** TRANSLATION_SUPPORTED
- **ISL Gloss:** ["FUN","BUT","RAIN","ALL","WEEKEND"]
- **Playable Signs:** ["fun","but","rain","all","weekend"]
- **Non-Manual Markers:** []
- **Unknown Terms:** []

#### Segment 10 (47.92s -> 57.18s)
- **Source Transcript:** "A trip is often quite short compared to a holiday and we can use it in these set phrases."
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["USUALLY","QUITE","SMALL","WE","THIS","SET","DO"]
- **Playable Signs:** ["usually","quite","small","we","this","set"]
- **Non-Manual Markers:** []
- **Unknown Terms:** ["TRIP","COMPARED","HOLIDAY","PHRASES"]

#### Segment 11 (57.18s -> 61.94s)
- **Source Transcript:** "So you can have a business trip, a school trip, or a day trip."
- **Translation Status:** TRANSLATION_UNCERTAIN
- **ISL Gloss:** ["YOU","BUSINESS","SCHOOL","HAVE","OR","DAY"]
- **Playable Signs:** ["you","business","school","have","or","day"]
- **Non-Manual Markers:** []
- **Unknown Terms:** ["TRIP","TRIP","TRIP"]


---

### F.3 Benchmark Vocabulary Coverage Across Locked Videos (383 Active Signs)

| # | Active Sign ID | File Path | Peak R_Hand (x, y, z) | Peak L_Hand (x, y, z) |
|---|---|---|---|---|
| 1 | act | signs/act.json | [-0.177,1.439,0.211] | [0.003,1.14,0.293] |
| 2 | ad | signs/ad.json | [-0.164,1.326,0.293] | [0.005,1.136,0.294] |
| 3 | address | signs/address.json | [-0.142,1.353,0.292] | — |
| 4 | advice | signs/advice.json | [-0.154,1.336,0.289] | — |
| 5 | after | signs/after.json | [-0.172,1.342,0.283] | [-0.007,1.136,0.304] |
| 6 | afternoon | signs/afternoon.json | [-0.129,1.191,0.32] | [0,1.133,0.303] |
| 7 | again | signs/again.json | [-0.146,1.222,0.292] | [0.011,1.126,0.282] |
| 8 | ago | signs/ago.json | [-0.196,1.226,0.353] | — |
| 9 | airplane | signs/airplane.json | [-0.153,1.389,0.222] | — |
| 10 | all | signs/all.json | [-0.108,1.154,0.351] | [0.005,1.14,0.334] |
| 11 | allow | signs/allow.json | [-0.145,1.388,0.264] | [-0.021,1.252,0.305] |
| 12 | along | signs/along.json | [-0.169,1.397,0.227] | [-0.004,1.239,0.29] |
| 13 | already | signs/already.json | [-0.157,1.236,0.313] | [0.023,1.159,0.313] |
| 14 | also | signs/also.json | [-0.163,1.255,0.298] | [0.009,1.151,0.289] |
| 15 | always | signs/always.json | [-0.17,1.313,0.288] | — |
| 16 | anyone | signs/anyone.json | [-0.173,1.25,0.335] | — |
| 17 | apartment | signs/apartment.json | [-0.165,1.271,0.314] | [-0.001,1.159,0.308] |
| 18 | around | signs/around.json | [-0.191,1.249,0.309] | [0.003,1.113,0.287] |
| 19 | art | signs/art.json | [-0.163,1.34,0.286] | [-0.004,1.169,0.309] |
| 20 | ask | signs/ask.json | [-0.154,1.181,0.32] | — |
| 21 | attention | signs/attention.json | [-0.19,1.248,0.314] | [-0.009,1.069,0.271] |
| 22 | audience | signs/audience.json | [-0.189,1.304,0.316] | [-0.014,1.099,0.29] |
| 23 | aware | signs/aware.json | [-0.158,1.392,0.239] | — |
| 24 | back | signs/back.json | [-0.171,1.364,0.312] | — |
| 25 | background | signs/background.json | [-0.179,1.384,0.242] | — |
| 26 | ball | signs/ball.json | [-0.186,1.322,0.258] | [-0.002,1.095,0.275] |
| 27 | base | signs/base.json | [-0.157,1.202,0.334] | [-0.024,1.104,0.293] |
| 28 | beautiful | signs/beautiful.json | [-0.175,1.288,0.346] | — |
| 29 | because | signs/because.json | [-0.175,1.462,0.206] | — |
| 30 | become | signs/become.json | [-0.178,1.273,0.279] | [0.064,1.217,0.308] |
| 31 | before | signs/before.json | [-0.321,1.28,0.18] | — |
| 32 | believe | signs/believe.json | [-0.171,1.399,0.226] | [0.008,1.265,0.307] |
| 33 | between | signs/between.json | [-0.175,1.3,0.3] | [0.005,1.253,0.307] |
| 34 | big | signs/big.json | [-0.165,1.243,0.349] | [-0.003,1.117,0.328] |
| 35 | bit | signs/bit.json | [-0.176,1.312,0.298] | — |
| 36 | blood | signs/blood.json | [-0.189,1.368,0.247] | [0.001,1.123,0.288] |
| 37 | book | signs/book.json | [-0.207,1.365,0.269] | [0.052,1.235,0.334] |
| 38 | boring | signs/boring.json | [-0.198,1.328,0.273] | — |
| 39 | both | signs/both.json | [-0.185,1.392,0.23] | [0.025,1.249,0.301] |
| 40 | brand | signs/brand.json | [-0.211,1.405,0.198] | [0.002,1.116,0.285] |
| 41 | break | signs/break.json | [-0.171,1.392,0.231] | [0.007,1.25,0.295] |
| 42 | breathe | signs/breathe.json | [-0.256,1.319,0.291] | [-0.009,1.274,0.323] |
| 43 | bring | signs/bring.json | [-0.216,1.338,0.297] | [0.064,1.214,0.351] |
| 44 | build | signs/build.json | [-0.209,1.327,0.273] | — |
| 45 | but | signs/but.json | [-0.15,1.247,0.314] | [-0.017,1.14,0.288] |
| 46 | buy | signs/buy.json | [-0.182,1.439,0.22] | [0.002,1.236,0.305] |
| 47 | call | signs/call.json | [-0.161,1.457,0.14] | [0.01,1.291,0.291] |
| 48 | camera | signs/camera.json | [-0.178,1.452,0.146] | [0.018,1.282,0.308] |
| 49 | care | signs/care.json | [-0.185,1.374,0.299] | [-0.017,1.181,0.328] |
| 50 | casual | signs/casual.json | [-0.144,1.409,0.264] | [0.009,1.152,0.298] |
| 51 | catch | signs/catch.json | [-0.153,1.181,0.32] | — |
| 52 | certain | signs/certain.json | [-0.185,1.337,0.254] | — |
| 53 | change | signs/change.json | [-0.165,1.321,0.302] | — |
| 54 | channel | signs/channel.json | [-0.204,1.296,0.29] | [0.043,1.148,0.307] |
| 55 | child | signs/child.json | [-0.155,1.119,0.336] | — |
| 56 | class | signs/class.json | [-0.149,1.279,0.329] | [-0.032,1.092,0.289] |
| 57 | clean | signs/clean.json | [-0.177,1.455,0.216] | — |
| 58 | clear | signs/clear.json | [-0.182,1.276,0.299] | [-0.007,1.09,0.266] |
| 59 | click | signs/click.json | [-0.201,1.386,0.229] | — |
| 60 | close | signs/close.json | [-0.173,1.309,0.308] | [-0.016,1.231,0.303] |
| 61 | color | signs/color.json | [-0.163,1.34,0.286] | — |
| 62 | combination | signs/combination.json | [-0.198,1.315,0.27] | — |
| 63 | come | signs/come.json | [-0.147,1.17,0.301] | — |
| 64 | comfortable | signs/comfortable.json | [-0.178,1.3,0.3] | [0.003,1.253,0.294] |
| 65 | comment | signs/comment.json | [-0.158,1.377,0.279] | — |
| 66 | communication | signs/communication.json | [-0.123,1.374,0.204] | [-0.051,1.138,0.233] |
| 67 | company | signs/company.json | [-0.159,1.292,0.303] | [-0.019,1.152,0.29] |
| 68 | confused | signs/confused.json | [-0.17,1.273,0.31] | [0.009,1.142,0.303] |
| 69 | congratulations | signs/congratulations.json | [-0.166,1.43,0.24] | [-0.001,1.094,0.283] |
| 70 | connect | signs/connect.json | [-0.176,1.416,0.204] | [0.003,1.246,0.288] |
| 71 | continue | signs/continue.json | [-0.152,1.248,0.288] | [-0.002,1.143,0.264] |
| 72 | continuous | signs/continuous.json | [-0.173,1.333,0.291] | [-0.016,1.161,0.296] |
| 73 | cool | signs/cool.json | [-0.173,1.292,0.313] | [-0.019,1.127,0.292] |
| 74 | core | signs/core.json | [-0.168,1.336,0.292] | [-0.007,1.136,0.304] |
| 75 | couple | signs/couple.json | [-0.161,1.295,0.299] | — |
| 76 | course | signs/course.json | [-0.204,1.248,0.33] | [0.005,1.168,0.317] |
| 77 | cover | signs/cover.json | [-0.136,1.119,0.346] | [-0.019,1.023,0.272] |
| 78 | crazy | signs/crazy.json | [-0.181,1.462,0.149] | — |
| 79 | day | signs/day.json | [-0.109,1.174,0.309] | — |
| 80 | decade | signs/decade.json | [-0.175,1.355,0.27] | [-0.002,1.143,0.289] |
| 81 | decide | signs/decide.json | [-0.146,1.148,0.308] | [0.011,1.077,0.271] |
| 82 | deep | signs/deep.json | [-0.175,1.222,0.359] | [-0.021,1.058,0.297] |
| 83 | diet | signs/diet.json | [-0.122,1.115,0.329] | [-0.009,1.039,0.27] |
| 84 | different | signs/different.json | [-0.185,1.281,0.297] | [-0.007,1.09,0.266] |
| 85 | direct | signs/direct.json | [-0.2,1.25,0.29] | — |
| 86 | dollar | signs/dollar.json | [-0.203,1.253,0.334] | [0.006,1.151,0.311] |
| 87 | draw | signs/draw.json | [-0.17,1.34,0.287] | [0.132,0.988,0.187] |
| 88 | drink | signs/drink.json | [-0.096,1.314,0.254] | — |
| 89 | drive | signs/drive.json | [-0.185,1.39,0.256] | [0.006,1.125,0.292] |
| 90 | duration | signs/duration.json | [-0.155,1.249,0.34] | [-0.039,1.096,0.285] |
| 91 | easy | signs/easy.json | [-0.208,1.211,0.326] | [0.02,1.032,0.275] |
| 92 | eat | signs/eat.json | [-0.104,1.401,0.128] | — |
| 93 | eight | signs/eight.json | [-0.161,1.444,0.234] | [-0.04,1.178,0.308] |
| 94 | emphasize | signs/emphasize.json | [-0.157,1.222,0.32] | [-0.002,1.109,0.288] |
| 95 | engage | signs/engage.json | [-0.165,1.351,0.28] | [-0.003,1.087,0.287] |
| 96 | enough | signs/enough.json | [-0.189,1.25,0.36] | [-0.021,1.061,0.304] |
| 97 | enter | signs/enter.json | [-0.173,1.342,0.273] | [-0.003,1.094,0.274] |
| 98 | errand | signs/errand.json | [-0.172,1.267,0.294] | [0.017,1.159,0.293] |
| 99 | essay | signs/essay.json | [-0.161,1.33,0.298] | [-0.046,1.154,0.276] |
| 100 | evening | signs/evening.json | [-0.179,1.372,0.256] | [-0.019,1.12,0.276] |
| 101 | everyone | signs/everyone.json | [-0.163,1.251,0.316] | [0.002,1.116,0.278] |
| 102 | everything | signs/everything.json | [-0.182,1.281,0.331] | [-0.02,1.065,0.268] |
| 103 | example | signs/example.json | [-0.169,1.339,0.288] | [-0.01,1.157,0.311] |
| 104 | expectation | signs/expectation.json | [-0.189,1.378,0.269] | [-0.003,1.197,0.311] |
| 105 | expensive | signs/expensive.json | [-0.196,1.367,0.226] | — |
| 106 | experience | signs/experience.json | [-0.163,1.27,0.31] | — |
| 107 | explain | signs/explain.json | [-0.17,1.39,0.24] | [-0.007,1.205,0.309] |
| 108 | fail | signs/fail.json | [-0.169,1.337,0.257] | [-0.005,1.239,0.313] |
| 109 | familiar | signs/familiar.json | [-0.158,1.392,0.239] | — |
| 110 | far | signs/far.json | [-0.164,1.267,0.295] | — |
| 111 | fast | signs/fast.json | [-0.145,1.273,0.33] | — |
| 112 | favorite | signs/favorite.json | [-0.157,1.335,0.291] | — |
| 113 | feature | signs/feature.json | [-0.171,1.284,0.324] | — |
| 114 | february | signs/february.json | [-0.173,1.341,0.247] | — |
| 115 | feel | signs/feel.json | [-0.175,1.347,0.273] | — |
| 116 | few | signs/few.json | [-0.176,1.313,0.296] | — |
| 117 | figure | signs/figure.json | [-0.152,1.274,0.299] | — |
| 118 | film | signs/film.json | [-0.181,1.245,0.302] | [0.007,1.106,0.272] |
| 119 | final | signs/final.json | [-0.167,1.374,0.24] | [-0.021,1.137,0.294] |
| 120 | find | signs/find.json | [-0.168,1.135,0.343] | — |
| 121 | finish | signs/finish.json | [-0.193,1.221,0.322] | [-0.003,1.015,0.233] |
| 122 | first | signs/first.json | [-0.119,1.404,0.146] | — |
| 123 | fit | signs/fit.json | [-0.167,1.335,0.323] | [-0.053,1.141,0.3] |
| 124 | five | signs/five.json | [-0.151,1.153,0.304] | — |
| 125 | flow | signs/flow.json | [-0.206,1.394,0.269] | [-0.005,1.177,0.322] |
| 126 | fly | signs/fly.json | [-0.148,1.184,0.324] | — |
| 127 | food | signs/food.json | [-0.288,1.282,0.293] | — |
| 128 | four | signs/four.json | [-0.17,1.277,0.287] | — |
| 129 | frame | signs/frame.json | [-0.169,1.207,0.336] | [-0.004,1.068,0.283] |
| 130 | friend | signs/friend.json | [-0.166,1.234,0.318] | [0.002,1.116,0.292] |
| 131 | full | signs/full.json | [-0.173,1.253,0.302] | [-0.009,1.111,0.265] |
| 132 | future | signs/future.json | [-0.168,1.379,0.255] | — |
| 133 | gap | signs/gap.json | [-0.178,1.249,0.34] | [0.011,1.115,0.324] |
| 134 | general | signs/general.json | [-0.168,1.304,0.284] | [-0.01,1.162,0.278] |
| 135 | get | signs/get.json | [-0.184,1.24,0.342] | [0.001,1.065,0.287] |
| 136 | give | signs/give.json | [-0.188,1.284,0.35] | — |
| 137 | go | signs/go.json | [-0.221,1.264,0.339] | — |
| 138 | good | signs/good.json | [-0.159,1.28,0.288] | — |
| 139 | great | signs/great.json | [-0.186,1.388,0.317] | [-0.029,1.145,0.322] |
| 140 | guy | signs/guy.json | [-0.141,1.151,0.336] | — |
| 141 | habit | signs/habit.json | [-0.191,1.375,0.235] | [0.004,1.103,0.291] |
| 142 | hand | signs/hand.json | [-0.201,1.376,0.273] | [0.015,1.202,0.325] |
| 143 | happen | signs/happen.json | [-0.172,1.406,0.23] | [-0.012,1.227,0.289] |
| 144 | hard | signs/hard.json | [-0.196,1.263,0.309] | [0.004,1.019,0.244] |
| 145 | have | signs/have.json | [-0.161,1.245,0.302] | [0.002,1.125,0.277] |
| 146 | he | signs/he.json | [-0.212,1.343,0.303] | — |
| 147 | hear | signs/hear.json | [-0.158,1.438,0.146] | — |
| 148 | help | signs/help.json | [-0.186,1.387,0.299] | [-0.047,1.151,0.309] |
| 149 | here | signs/here.json | [-0.164,1.071,0.274] | [0.006,1.118,0.3] |
| 150 | hey | signs/hey.json | [-0.184,1.448,0.164] | — |
| 151 | hold | signs/hold.json | [-0.215,1.325,0.24] | [-0.032,1.104,0.205] |
| 152 | homework | signs/homework.json | [-0.208,1.351,0.274] | [0.001,1.022,0.248] |
| 153 | honesty | signs/honesty.json | [-0.179,1.109,0.348] | [-0.009,0.956,0.204] |
| 154 | hope | signs/hope.json | [-0.181,1.38,0.254] | — |
| 155 | hotel | signs/hotel.json | [-0.181,1.215,0.324] | [-0.005,1.044,0.247] |
| 156 | hour | signs/hour.json | [-0.159,1.315,0.295] | [-0.021,1.137,0.294] |
| 157 | house | signs/house.json | [-0.206,1.299,0.296] | [0.015,1.112,0.286] |
| 158 | how | signs/how.json | [-0.147,1.29,0.35] | [-0.044,1.155,0.329] |
| 159 | human | signs/human.json | [-0.206,1.312,0.304] | — |
| 160 | hundred | signs/hundred.json | [-0.163,1.209,0.304] | — |
| 161 | hungry | signs/hungry.json | [-0.17,1.249,0.298] | — |
| 162 | i | signs/i.json | [-0.194,1.231,0.275] | — |
| 163 | idea | signs/idea.json | [-0.079,1.368,0.203] | — |
| 164 | if | signs/if.json | [-0.128,1.319,0.323] | [-0.094,1.118,0.244] |
| 165 | important | signs/important.json | [-0.219,1.268,0.305] | [-0.004,1.021,0.234] |
| 166 | information | signs/information.json | [-0.143,1.178,0.355] | [-0.036,1.035,0.264] |
| 167 | instead | signs/instead.json | [-0.204,1.248,0.33] | [0.008,1.167,0.318] |
| 168 | interesting | signs/interesting.json | [-0.159,1.196,0.311] | — |
| 169 | introduction | signs/introduction.json | [-0.178,1.378,0.254] | [0.008,1.12,0.293] |
| 170 | job | signs/job.json | [-0.157,1.308,0.306] | [-0.008,1.256,0.31] |
| 171 | join | signs/join.json | [-0.202,1.329,0.299] | [0.004,1.144,0.313] |
| 172 | journey | signs/journey.json | [-0.191,1.278,0.349] | — |
| 173 | jump | signs/jump.json | [-0.182,1.376,0.224] | [0.007,1.121,0.292] |
| 174 | keep | signs/keep.json | [-0.134,1.17,0.339] | [-0.021,1.049,0.264] |
| 175 | know | signs/know.json | [-0.076,1.363,0.206] | — |
| 176 | lack | signs/lack.json | [-0.2,1.322,0.3] | [0.009,1.14,0.309] |
| 177 | last | signs/last.json | [-0.183,1.348,0.236] | [0.007,1.14,0.295] |
| 178 | late | signs/late.json | [-0.198,1.31,0.271] | — |
| 179 | launch | signs/launch.json | [-0.187,1.302,0.313] | [-0.052,1.105,0.278] |
| 180 | learn | signs/learn.json | [-0.175,1.462,0.206] | [-0.009,1.294,0.31] |
| 181 | leave | signs/leave.json | [-0.169,1.269,0.315] | — |
| 182 | less | signs/less.json | [-0.206,1.305,0.344] | [-0.024,1.066,0.3] |
| 183 | let | signs/let.json | [-0.194,1.306,0.276] | [0.025,1.158,0.29] |
| 184 | life | signs/life.json | [-0.179,1.355,0.212] | [0.027,1.234,0.277] |
| 185 | light | signs/light.json | [-0.176,1.226,0.317] | [-0.009,1.069,0.271] |
| 186 | like | signs/like.json | [-0.172,1.241,0.3] | — |
| 187 | little | signs/little.json | [-0.142,1.414,0.248] | — |
| 188 | live | signs/live.json | [-0.182,1.339,0.27] | [-0.041,1.178,0.29] |
| 189 | long | signs/long.json | [-0.143,1.38,0.195] | [-0.032,1.117,0.227] |
| 190 | look | signs/look.json | [-0.139,1.377,0.28] | — |
| 191 | make | signs/make.json | [-0.125,1.142,0.3] | [-0.002,1.058,0.282] |
| 192 | many | signs/many.json | [-0.167,1.236,0.308] | [0,1.131,0.286] |
| 193 | market | signs/market.json | [-0.208,1.393,0.205] | [0.043,1.231,0.296] |
| 194 | matter | signs/matter.json | [-0.115,1.44,0.224] | [-0.039,1.251,0.305] |
| 195 | may | signs/may.json | [-0.198,1.332,0.331] | — |
| 196 | maybe | signs/maybe.json | [-0.212,1.241,0.28] | [0.026,1.088,0.224] |
| 197 | meal | signs/meal.json | [-0.205,1.262,0.322] | — |
| 198 | mean | signs/mean.json | [-0.212,1.41,0.232] | — |
| 199 | meet | signs/meet.json | [-0.193,1.334,0.254] | [0.015,1.137,0.292] |
| 200 | meeting | signs/meeting.json | [-0.169,1.307,0.309] | [-0.02,1.14,0.296] |
| 201 | member | signs/member.json | [-0.184,1.314,0.291] | — |
| 202 | mess | signs/mess.json | [-0.12,1.296,0.326] | [-0.112,1.105,0.205] |
| 203 | middle | signs/middle.json | [-0.178,1.305,0.307] | [-0.005,1.254,0.313] |
| 204 | mind | signs/mind.json | [-0.18,1.45,0.13] | — |
| 205 | mine | signs/mine.json | [-0.173,1.226,0.317] | — |
| 206 | minute | signs/minute.json | [-0.145,1.331,0.23] | [-0.011,1.156,0.306] |
| 207 | money | signs/money.json | [-0.171,1.294,0.303] | — |
| 208 | month | signs/month.json | [-0.175,1.315,0.281] | [0.009,1.182,0.295] |
| 209 | more | signs/more.json | [-0.199,1.288,0.287] | [0.011,1.108,0.267] |
| 210 | most | signs/most.json | [-0.172,1.342,0.285] | [-0.017,1.159,0.303] |
| 211 | motivated | signs/motivated.json | [-0.144,1.318,0.32] | [-0.064,1.135,0.28] |
| 212 | move | signs/move.json | [-0.172,1.207,0.357] | — |
| 213 | movie | signs/movie.json | [-0.183,1.382,0.294] | [-0.047,1.148,0.299] |
| 214 | music | signs/music.json | [-0.162,1.443,0.171] | [0.022,1.266,0.303] |
| 215 | my | signs/my.json | [-0.168,1.251,0.291] | — |
| 216 | nature | signs/nature.json | [-0.179,1.322,0.293] | [-0.007,1.205,0.309] |
| 217 | need | signs/need.json | [-0.141,1.134,0.318] | — |
| 218 | nervous | signs/nervous.json | [-0.167,1.326,0.303] | [-0.022,1.165,0.304] |
| 219 | new | signs/new.json | [-0.157,1.155,0.335] | [0.006,1.062,0.29] |
| 220 | next | signs/next.json | [-0.162,1.401,0.248] | [-0.011,1.156,0.306] |
| 221 | no | signs/no.json | [-0.152,1.185,0.322] | — |
| 222 | none | signs/none.json | [-0.154,1.344,0.256] | [-0.039,1.178,0.247] |
| 223 | normal | signs/normal.json | [-0.163,1.373,0.245] | [-0.021,1.137,0.294] |
| 224 | not | signs/not.json | [-0.128,1.286,0.325] | — |
| 225 | now | signs/now.json | [-0.159,1.159,0.333] | [-0.004,1.067,0.286] |
| 226 | number | signs/number.json | [-0.179,1.345,0.302] | — |
| 227 | off | signs/off.json | [-0.167,1.295,0.266] | [-0.011,1.156,0.306] |
| 228 | ok | signs/ok.json | [-0.165,1.008,0.274] | — |
| 229 | once | signs/once.json | [-0.157,1.197,0.34] | — |
| 230 | one | signs/one.json | [-0.136,1.32,0.296] | — |
| 231 | ongoing | signs/ongoing.json | [-0.15,1.261,0.298] | [-0.013,1.158,0.28] |
| 232 | only | signs/only.json | [-0.136,1.141,0.322] | — |
| 233 | or | signs/or.json | [-0.129,1.384,0.236] | — |
| 234 | other | signs/other.json | [-0.177,1.336,0.303] | — |
| 235 | outline | signs/outline.json | [-0.149,1.373,0.263] | [-0.028,1.227,0.287] |
| 236 | park | signs/park.json | [-0.176,1.311,0.315] | [-0.02,1.143,0.304] |
| 237 | part | signs/part.json | [-0.167,1.352,0.324] | [-0.054,1.158,0.314] |
| 238 | party | signs/party.json | [-0.158,1.313,0.268] | [0.018,1.231,0.291] |
| 239 | past | signs/past.json | [-0.191,1.392,0.22] | — |
| 240 | pause | signs/pause.json | [-0.169,1.339,0.288] | [-0.019,1.174,0.297] |
| 241 | people | signs/people.json | [-0.164,1.206,0.323] | [-0.007,1.076,0.29] |
| 242 | perfect | signs/perfect.json | [-0.172,1.331,0.302] | [-0.016,1.162,0.307] |
| 243 | period | signs/period.json | [-0.187,1.256,0.313] | [0.011,1.111,0.292] |
| 244 | personality | signs/personality.json | [-0.202,1.381,0.21] | — |
| 245 | perspective | signs/perspective.json | [-0.177,1.346,0.277] | — |
| 246 | phone | signs/phone.json | [-0.151,1.44,0.147] | — |
| 247 | photography | signs/photography.json | [-0.165,1.168,0.314] | [0.004,1.055,0.251] |
| 248 | pick | signs/pick.json | [-0.139,1.365,0.214] | — |
| 249 | picture | signs/picture.json | [-0.16,1.221,0.326] | [-0.013,1.096,0.282] |
| 250 | place | signs/place.json | [-0.117,1.07,0.309] | [-0.011,1.005,0.233] |
| 251 | plan | signs/plan.json | [-0.185,1.451,0.17] | [-0.004,1.217,0.312] |
| 252 | play | signs/play.json | [-0.159,1.188,0.307] | [0.01,1.113,0.284] |
| 253 | please | signs/please.json | [-0.1,1.212,0.275] | — |
| 254 | point | signs/point.json | [-0.157,1.202,0.334] | — |
| 255 | pop | signs/pop.json | [-0.207,1.148,0.357] | — |
| 256 | position | signs/position.json | [-0.148,1.134,0.315] | — |
| 257 | post | signs/post.json | [-0.169,1.31,0.305] | [-0.025,1.149,0.288] |
| 258 | power | signs/power.json | [-0.146,1.315,0.323] | [0.016,1.179,0.313] |
| 259 | practice | signs/practice.json | [-0.173,1.458,0.213] | [-0.006,1.234,0.316] |
| 260 | present | signs/present.json | [-0.158,1.219,0.316] | [0.002,1.129,0.295] |
| 261 | problem | signs/problem.json | [-0.063,1.319,0.294] | [-0.136,1.127,0.176] |
| 262 | product | signs/product.json | [-0.151,1.172,0.312] | [-0.014,1.057,0.239] |
| 263 | question | signs/question.json | [-0.134,1.383,0.194] | — |
| 264 | quick | signs/quick.json | [-0.163,1.259,0.31] | — |
| 265 | random | signs/random.json | [-0.137,1.143,0.31] | [0.009,1.071,0.269] |
| 266 | ready | signs/ready.json | [-0.17,1.227,0.319] | [-0.014,1.075,0.27] |
| 267 | real | signs/real.json | [-0.2,1.288,0.261] | — |
| 268 | reason | signs/reason.json | [-0.176,1.462,0.151] | — |
| 269 | record | signs/record.json | [-0.168,1.377,0.249] | [0.002,1.236,0.305] |
| 270 | remaining | signs/remaining.json | [-0.17,1.298,0.313] | [-0.034,1.118,0.275] |
| 271 | remember | signs/remember.json | [-0.213,1.45,0.119] | — |
| 272 | remind | signs/remind.json | [-0.164,1.394,0.252] | — |
| 273 | retire | signs/retire.json | [-0.155,1.303,0.296] | [-0.02,1.178,0.289] |
| 274 | ring | signs/ring.json | [-0.165,1.23,0.307] | — |
| 275 | roll | signs/roll.json | [-0.137,1.305,0.284] | [-0.015,1.216,0.286] |
| 276 | same | signs/same.json | [-0.189,1.359,0.252] | [0.004,1.147,0.287] |
| 277 | say | signs/say.json | [-0.139,1.251,0.295] | — |
| 278 | scene | signs/scene.json | [-0.146,1.378,0.222] | [-0.048,1.193,0.221] |
| 279 | schedule | signs/schedule.json | [-0.197,1.334,0.28] | [-0.001,1.14,0.286] |
| 280 | second | signs/second.json | [-0.161,1.406,0.268] | — |
| 281 | see | signs/see.json | [-0.146,1.437,0.21] | — |
| 282 | self | signs/self.json | [-0.171,1.415,0.207] | — |
| 283 | sell | signs/sell.json | [-0.219,1.259,0.258] | [0.021,1.086,0.219] |
| 284 | sense | signs/sense.json | [-0.147,1.364,0.307] | — |
| 285 | sentence | signs/sentence.json | [-0.201,1.189,0.366] | [0.026,1.011,0.299] |
| 286 | set | signs/set.json | [-0.138,1.132,0.312] | [-0.003,1.044,0.247] |
| 287 | seven | signs/seven.json | [-0.169,1.287,0.315] | [-0.007,1.156,0.308] |
| 288 | share | signs/share.json | [-0.147,1.462,0.205] | — |
| 289 | she | signs/she.json | [-0.222,1.267,0.366] | — |
| 290 | shed | signs/shed.json | [-0.162,1.191,0.365] | [-0.036,1.013,0.255] |
| 291 | should | signs/should.json | [-0.226,1.265,0.257] | — |
| 292 | shout | signs/shout.json | [-0.174,1.249,0.334] | — |
| 293 | show | signs/show.json | [-0.166,1.29,0.267] | [-0.019,1.127,0.238] |
| 294 | side | signs/side.json | [-0.097,1.361,0.247] | — |
| 295 | similar | signs/similar.json | [-0.206,1.275,0.32] | [-0.011,1.064,0.269] |
| 296 | simple | signs/simple.json | [-0.172,1.342,0.283] | — |
| 297 | simply | signs/simply.json | [-0.11,1.136,0.348] | — |
| 298 | sit | signs/sit.json | [-0.165,1.374,0.239] | [-0.021,1.137,0.294] |
| 299 | situation | signs/situation.json | [-0.257,1.271,0.351] | [0.036,1.016,0.307] |
| 300 | six | signs/six.json | [-0.162,1.272,0.314] | [-0.003,1.16,0.306] |
| 301 | sky | signs/sky.json | [-0.148,1.402,0.253] | — |
| 302 | small | signs/small.json | [-0.156,1.199,0.33] | [0.001,1.105,0.301] |
| 303 | some | signs/some.json | [-0.127,1.218,0.28] | [0.013,1.132,0.281] |
| 304 | somebody | signs/somebody.json | [-0.138,1.383,0.274] | — |
| 305 | something | signs/something.json | [-0.196,1.257,0.264] | — |
| 306 | sometimes | signs/sometimes.json | [-0.216,1.341,0.258] | [0.05,1.235,0.306] |
| 307 | soon | signs/soon.json | [-0.15,1.37,0.271] | — |
| 308 | space | signs/space.json | [-0.197,1.355,0.289] | [-0.012,1.146,0.301] |
| 309 | speaker | signs/speaker.json | [-0.162,1.242,0.32] | [-0.018,1.094,0.27] |
| 310 | special | signs/special.json | [-0.169,1.339,0.288] | [-0.005,1.239,0.313] |
| 311 | spend | signs/spend.json | [-0.181,1.44,0.211] | [0.002,1.236,0.305] |
| 312 | sponsor | signs/sponsor.json | [-0.16,1.313,0.274] | [-0.008,1.191,0.278] |
| 313 | spring | signs/spring.json | [-0.108,1.131,0.352] | [-0.056,0.977,0.175] |
| 314 | start | signs/start.json | [-0.169,1.342,0.283] | [0,1.293,0.305] |
| 315 | step | signs/step.json | [-0.161,1.337,0.29] | [0.132,0.988,0.187] |
| 316 | still | signs/still.json | [-0.136,1.226,0.285] | — |
| 317 | stop | signs/stop.json | [-0.179,1.341,0.286] | [0.007,1.248,0.32] |
| 318 | store | signs/store.json | [-0.169,1.336,0.291] | [-0.019,1.163,0.296] |
| 319 | story | signs/story.json | [-0.176,1.217,0.313] | [-0.003,1.061,0.244] |
| 320 | straightforward | signs/straightforward.json | [-0.154,1.399,0.235] | — |
| 321 | street | signs/street.json | [-0.136,1.453,0.211] | [-0.039,1.251,0.305] |
| 322 | stretch | signs/stretch.json | [-0.176,1.306,0.337] | [-0.056,1.09,0.279] |
| 323 | strong | signs/strong.json | [-0.198,1.312,0.294] | [-0.034,1.106,0.278] |
| 324 | study | signs/study.json | [-0.227,1.262,0.258] | [0.021,1.085,0.22] |
| 325 | subject | signs/subject.json | [-0.17,1.215,0.352] | [-0.026,1.066,0.29] |
| 326 | sudden | signs/sudden.json | [-0.171,1.344,0.252] | — |
| 327 | summer | signs/summer.json | [-0.291,1.296,0.283] | — |
| 328 | sure | signs/sure.json | [-0.123,1.349,0.303] | — |
| 329 | take | signs/take.json | [-0.172,1.292,0.279] | — |
| 330 | tell | signs/tell.json | [-0.105,1.389,0.161] | — |
| 331 | ten | signs/ten.json | [-0.175,1.3,0.3] | — |
| 332 | that | signs/that.json | [-0.177,1.258,0.365] | — |
| 333 | theme | signs/theme.json | [-0.203,1.316,0.331] | [-0.023,1.103,0.31] |
| 334 | they | signs/they.json | [-0.215,1.217,0.281] | — |
| 335 | thing | signs/thing.json | [-0.16,1.22,0.299] | — |
| 336 | think | signs/think.json | [-0.247,1.357,0.21] | — |
| 337 | third | signs/third.json | [-0.154,1.401,0.272] | — |
| 338 | this | signs/this.json | [-0.187,1.071,0.287] | — |
| 339 | thousand | signs/thousand.json | [-0.172,1.149,0.308] | [-0.004,1.067,0.286] |
| 340 | three | signs/three.json | [-0.149,1.401,0.152] | — |
| 341 | ticket | signs/ticket.json | [-0.164,1.204,0.335] | [-0.007,1.08,0.287] |
| 342 | time | signs/time.json | [-0.234,1.286,0.335] | [0.068,1.105,0.364] |
| 343 | tired | signs/tired.json | [-0.179,1.457,0.153] | [0.02,1.287,0.294] |
| 344 | today | signs/today.json | [-0.192,1.356,0.279] | [0.001,1.183,0.309] |
| 345 | together | signs/together.json | [-0.17,1.334,0.311] | [-0.047,1.139,0.288] |
| 346 | tomorrow | signs/tomorrow.json | [-0.329,1.142,0.255] | — |
| 347 | tools | signs/tools.json | [-0.188,1.343,0.277] | [-0.016,1.053,0.268] |
| 348 | travel | signs/travel.json | [-0.18,1.303,0.294] | — |
| 349 | true | signs/true.json | [-0.17,1.449,0.22] | — |
| 350 | try | signs/try.json | [-0.215,1.343,0.324] | — |
| 351 | tune | signs/tune.json | [-0.182,1.339,0.255] | — |
| 352 | two | signs/two.json | [-0.166,1.355,0.243] | — |
| 353 | uncomfortable | signs/uncomfortable.json | [-0.2,1.369,0.306] | [-0.02,1.157,0.328] |
| 354 | understand | signs/understand.json | [-0.189,1.414,0.222] | — |
| 355 | usually | signs/usually.json | [-0.174,1.344,0.273] | — |
| 356 | very | signs/very.json | [-0.174,1.343,0.283] | — |
| 357 | video | signs/video.json | [-0.195,1.396,0.137] | [0.007,1.189,0.259] |
| 358 | wake | signs/wake.json | [-0.209,1.242,0.302] | [0.017,1.046,0.233] |
| 359 | walk | signs/walk.json | [-0.158,1.344,0.263] | [-0.006,1.22,0.285] |
| 360 | want | signs/want.json | [-0.101,1.347,0.303] | [-0.114,1.161,0.229] |
| 361 | watch | signs/watch.json | [-0.187,1.45,0.164] | — |
| 362 | way | signs/way.json | [-0.167,1.394,0.282] | [-0.062,1.172,0.288] |
| 363 | we | signs/we.json | [-0.073,1.136,0.342] | — |
| 364 | week | signs/week.json | [-0.114,1.098,0.31] | — |
| 365 | weekend | signs/weekend.json | [-0.118,1.121,0.334] | [-0.014,1.031,0.263] |
| 366 | weird | signs/weird.json | [-0.131,1.148,0.323] | — |
| 367 | what | signs/what.json | [-0.165,1.212,0.36] | [-0.012,1.058,0.302] |
| 368 | when | signs/when.json | [-0.127,1.162,0.35] | [-0.004,1.076,0.312] |
| 369 | where | signs/where.json | [-0.17,1.289,0.289] | — |
| 370 | while | signs/while.json | [-0.172,1.269,0.303] | — |
| 371 | who | signs/who.json | [-0.145,1.407,0.187] | — |
| 372 | why | signs/why.json | [-0.137,1.45,0.176] | — |
| 373 | will | signs/will.json | [-0.151,1.227,0.307] | — |
| 374 | without | signs/without.json | [-0.162,1.386,0.233] | [-0.016,1.194,0.269] |
| 375 | word | signs/word.json | [-0.147,1.19,0.366] | [-0.039,1.035,0.277] |
| 376 | work | signs/work.json | [-0.16,1.241,0.298] | [0.01,1.124,0.301] |
| 377 | worth | signs/worth.json | [-0.148,1.197,0.306] | [0.03,1.141,0.301] |
| 378 | write | signs/write.json | [-0.182,1.3,0.321] | [0.011,1.16,0.329] |
| 379 | year | signs/year.json | [-0.2,1.307,0.282] | [-0.003,1.1,0.277] |
| 380 | yes | signs/yes.json | [-0.171,1.347,0.282] | — |
| 381 | you | signs/you.json | [-0.126,1.284,0.326] | — |
| 382 | your | signs/your.json | [-0.179,1.261,0.343] | — |
| 383 | zero | signs/zero.json | [-0.161,1.113,0.299] | — |

---

*End of Reference Manual — All counts, endpoints, schemas, and 3D FK measurements verified directly against d:\\sign interpretor.*

---

## Appendix G — Complete Frontend & Engine API Contracts, State Machines & Error Recovery Matrix

This appendix documents every public class method, state transition, event payload, and error-recovery path across `web/app.js`, `SignLibrary.js`, `SignScheduler.js`, `SignAnimationPlayer.js`, and `ISLYouTubeCueManifest`.

### G.1 `SignLibrary` Public API & Error Codes (`extension/viewer/engine/SignLibrary.js`)

| Method / Property | Signature | Return Value / Behavior | Error / Edge Case Handling |
|---|---|---|---|
| `constructor` | `new SignLibrary({ basePath = '/signs', fetchImpl = null })` | Initializes `this.cache = new Map()` and binds `window.fetch` safely | Strips trailing `/` from `basePath` |
| `loadSign` | `async loadSign(id)` | Returns cached or fetched schema `2.0.0` sign object | Throws `SignLibraryError` (`LOAD_FAILED`, `NOT_FOUND`, `MALFORMED_JSON`) |
| `_ensureFingerspeller` | `async _ensureFingerspeller()` | Dynamically imports `./ISLFingerspelling.js` once | Caches `composeFingerspellingMotion` |
| `_loadFingerspelling` | `async _loadFingerspelling(normalizedId)` | Synthesizes multi-letter `fs_<word>` definition, validates & caches | Throws `NOT_FOUND` if word empty after stripping non-alphanumerics |
| `preloadBundle` | `async preloadBundle(bundleUrl, manifestUrl)` | Loads `/signs/bundle.json` (1st choice) or `/signs/manifest.json` (`MAX_PRELOAD_CONCURRENCY = 8`) | Records failed signs without aborting valid entries |
| `getPlayable` | `getPlayable(id, bonesMap)` | Synchronous lookup returning playable sign ready for `SignScheduler` | Throws `SignLibraryError('SIGN_NOT_PLAYABLE')` if not cached or invalid |
| `validateDefinition` | `validateDefinition(def, id)` | Verifies `status === 'playable'`, `duration_ms > 0`, monotonic `keyframes[]` | Rejects malformed rotations or non-monotonic timestamps |

### G.2 `SignScheduler` State Machine & Lifecycle Events (`extension/viewer/engine/SignScheduler.js`)

#### States
1. **`IDLE`:** `currentId === null`, `currentEntry === null`, `queue.length === 0`, `isPaused === false`.
2. **`PLAYING`:** `currentId !== null`, `currentEntry !== null`, `player.isPlaying === true`, `isPaused === false`.
3. **`PAUSED`:** `isPaused === true`, `player.pause()` active; `startNext()` refuses to dequeue until `resume()`.

#### State Transitions
- `IDLE` → `enqueue(id, eventId, cueId, jobId, metadata)` → validates `eventId` uniqueness, `jobId`/`cueId` format, queue capacity (`<= 512`) → `PLAYING` via `startNext()`.
- `PLAYING` → `player.onCompleteCallback()` → `completeCurrent()` emits `playback_end` → if `queue.length > 0` and `!isPaused`, calls `startNext()` passing `entryFromPose` for `200 ms` co-articulation blend; else returns to `IDLE`.
- `PLAYING` → `pause()` → pauses active `SignAnimationPlayer`, preserves `queue` and `currentEntry`.
- `PAUSED` → `resume()` → resumes `SignAnimationPlayer`, or calls `startNext()` if `currentEntry === null`.
- `ANY` → `cancel()` → clears `queue`, emits `playback_cancelled` for active and queued occurrences, calls `player.stop()` and `player.resetNeutral()`, returns to `IDLE`.
- `ANY` → `cancelJob(jobId)` → removes only queued/active entries belonging to `jobId`, leaving unrelated manual gloss-pill previews intact.

#### Lifecycle Event Payloads (`onLifecycleEvent(event)`)

| Event Type | Trigger | Payload Fields | Web Studio UI Reaction |
|---|---|---|---|
| `accepted` | Valid sign pushed to `queue` | `{ type, id, eventId, cueId, jobId }` | Updates `#stat-queue` |
| `playback_start` | `startNext()` starts `SignAnimationPlayer.play()` | `{ type, id, eventId, cueId, jobId, nonManualMarkers, spatialYawDeg }` | Lights `.gloss-pill.is-active`, shows `#fs-banner` if `fs_*`, updates `#web-hud` |
| `playback_end` | `completeCurrent()` finishes natural sign duration | `{ type, id, eventId, cueId, jobId }` | Updates `#web-hud` & `#stat-queue`, hides `#fs-banner` when idle |
| `playback_cancelled` | `cancel()`, `advanceCue()`, or `cancelJob()` interrupts | `{ type, id, eventId, cueId, jobId }` | Clears active pill highlight & resets avatar to neutral |
| `playback_rejected` | Missing/invalid sign or `SIGN_NOT_PLAYABLE` | `{ type, id, eventId, cueId, jobId, reason }` | Logs rejection without blocking subsequent signs |

### G.3 `SignAnimationPlayer` Update Cycle (`extension/viewer/engine/SignAnimationPlayer.js`)

```text
requestAnimationFrame(now) in web/app.js
  |
  +-- deltaMs = Math.min(100, now - lastFrameTime)
  |
  +-- signPlayer.update(deltaMs)
        |
        +-- If (!isPlaying || isPaused || !currentSign) return;
        |
        +-- currentTimeMs += deltaMs * playbackSpeed
        |
        +-- If (currentTimeMs >= duration_ms):
        |     * Capture final pose for co-articulation if needed
        |     * isPlaying = false
        |     * Fire onCompleteCallback() -> SignScheduler.completeCurrent()
        |     * Return
        |
        +-- applyFrame(currentTimeMs):
              1. Find surrounding keyframes k0, k1
              2. Compute eased interpolation factor e(u)
              3. Apply bone Euler offsets relative to restRotations
              4. Apply finger_curls (+Z rotation * 0.75 rad factor) on right/left HandRig
              5. If (entryBlendActive && currentTimeMs < entryBlendMs):
                   Blend smoothly from entryFromPose -> targetPose
              6. Apply NMM headshake / pitch on Bip001_Head
              7. Apply spatialYawDeg on Bip001_Spine1
```

### G.4 Complete `web/app.js` Event & Control Matrix

| Control / Input | Element / Key | Handler Behavior | Side Effects |
|---|---|---|---|
| URL Form Submit | `#video-form` | Calls `loadVideo(urlInput.value)` | Cancels old queue, resets neutral, cues YT + posts `/youtube/process` |
| Preset / Saved Chip | `.btn-chip[data-vid]` | Calls `loadVideo(item.id)` | Updates `.active` chip class, loads new video |
| Previous Cue | `#btn-prev-cue` / `ArrowLeft` | `jumpCue(-1)` | Seeks to `cue[targetIdx].start + 0.05` and calls `playVideo()` |
| Replay Current Cue | `#btn-replay-cue` / `R` | `signScheduler.cancel(); signScheduler.resume(); enqueueCue(...)` | Increments `cueActivationSeq` so replay never drops as duplicate |
| Next Cue | `#btn-next-cue` / `ArrowRight` | `jumpCue(1)` | Seeks to next cue start + `0.05s` and plays |
| Timeline Toggle | `#btn-toggle-timeline` | Toggles `.hidden` on `#cue-timeline` | Reveals/hides clickable cue list |
| Swap Sides | `#btn-swap-sides` (`⇄`) | Toggles `.swapped` on `#workspace` | Swaps video/avatar columns + calls `resizeRenderer()` |
| Stage Width | `#btn-stage-width` | Cycles `balanced` (`460px`) → `focus` (`540px`) → `compact` (`380px`) | Updates `workspace.dataset.stageSize` + calls `resizeRenderer()` |
| Half / Full View | `#btn-view-half` / `#btn-view-full` | `setViewMode('half' \| 'full')` | Calls `setAvatarCameraView(camera, controls, mode)` + updates `#web-hud` |
| Backdrop Contrast | `#btn-backdrop` | Cycles `dark` → `slate` → `warm` | Updates `stageEl.dataset.backdrop` |
| Avatar Pacing | `#btn-pacing` | Cycles `0.8x` → `1.0x` → `1.2x` | Updates `userPacing`, calls `signScheduler.setExternalPlaybackRate(userPacing)` |
| Auto 0.6x Toggle | `#btn-auto-slow` | Toggles `autoSlowEnabled` | When off, restores YT to `1.0x` and avatar rate to `userPacing` |
| Gloss Pill Click | `.gloss-pill[data-sign]` | Cancels queue, resumes, enqueues single `signId` at `1.0x` | Lets user inspect any single sign in isolation |

### G.5 Complete Verification & Error-Recovery Checklist

1. **Before Starting:**
   - Ensure no stale `run_avatar_viewer.py` holds port `8000` (`http://127.0.0.1:8000/health`).
   - Confirm `nvidia-smi` reports `NVIDIA GeForce RTX 4050 Laptop GPU` (or compatible CUDA 12 GPU).
2. **Start Backend:**
   ```powershell
   cd "d:\sign interpretor"
   .venv\Scripts\python.exe -u tools\run_avatar_viewer.py --port 8000 --no-browser --extension-id pdabldggmjpcildkjlpcfmgdemecpaha
   ```
3. **Open Web Studio:**
   - `http://127.0.0.1:8000/web/index.html`
   - Wait until `#gpu-dot` and `#aether-dot` are green, `#gpu-status` shows CUDA `float16`, and `#job-badge` shows `READY · 101 CUES`.
4. **Verify Sign Library & Tests After Any Edit:**
   ```powershell
   npm.cmd run validate:signs
   node tools/test_h46_comprehension_and_spatial_audit.mjs
   npm.cmd test
   node tools/audit_all_767_fk.mjs
   node tools/verify_web_app.mjs
   ```
5. **Deaf / ISL Linguistic Validation Gate:**
   - Automated tests verify JSON schema, 0 rotation duplicates, 0 3D skeletal collisions, NMM/spatial actuation, and live Chrome 158 playback.
   - Formal linguistic certification remains `PENDING_DEAF_COMMUNITY_REVIEW`.

---

## Appendix H — Verified Finger-Curl & Peak Bone Rotation Profiles (26 ISL Alphabets + Core Benchmark Signs)

### H.1 Complete 26-Letter ISL Manual Alphabet Finger-Curl & Wrist Profiles (signs/alphabet/*.json)

| Letter | File Path | Dominant Hand | Duration (ms) | Right Finger Curls (T, I, M, R, P) | Left Finger Curls (T, I, M, R, P) | Notes |
|---|---|---|---:|---|---|---|
| A | signs/alphabet/a.json | both | 1150 | 87, 0, 75, 75, 75 | 0, 0, 0, 0, 0 | Dominant right index finger touches tip of open non-dominant left thumb |
| B | signs/alphabet/b.json | both | 1150 | 72.5, 72.5, 0, 0, 0 | 72.5, 72.5, 0, 0, 0 | Both hands form rounded loops touching at index and thumb tips |
| C | signs/alphabet/c.json | both | 1150 | 43.5, 58, 58, 58, 58 | 0, 0, 0, 0, 0 | Dominant hand forms curved C-shape held against non-dominant palm |
| D | signs/alphabet/d.json | both | 1150 | 87, 87, 80, 80, 80 | 80, 0, 80, 80, 80 | Left index points upward, right thumb and index form loop against left index |
| E | signs/alphabet/e.json | both | 1150 | 87, 0, 75, 75, 75 | 0, 0, 0, 0, 0 | Dominant right index finger touches tip of non-dominant left index finger |
| F | signs/alphabet/f.json | both | 1150 | 75, 0, 0, 85, 85 | 75, 0, 0, 85, 85 | Dominant index and middle finger rest across non-dominant index and middle |
| G | signs/alphabet/g.json | both | 1150 | 80, 85, 85, 85, 85 | 80, 85, 85, 85, 85 | Both hands form fists, dominant fist placed directly over non-dominant fist |
| H | signs/alphabet/h.json | both | 1150 | 15, 10, 10, 10, 10 | 15, 10, 10, 10, 10 | Dominant flat open hand strokes horizontally across non-dominant open palm |
| I | signs/alphabet/i.json | both | 1150 | 87, 0, 75, 75, 75 | 0, 0, 0, 0, 0 | Dominant right index finger touches tip of non-dominant left middle finger |
| J | signs/alphabet/j.json | both | 1150 | 87, 0, 75, 75, 75 | 0, 0, 0, 0, 0 | Dominant index traces letter J downwards from tip of non-dominant middle finger |
| K | signs/alphabet/k.json | both | 1150 | 94.3, 65.3, 80, 80, 80 | 75, 0, 80, 80, 80 | Dominant bent index finger rests against upright non-dominant index finger |
| L | signs/alphabet/l.json | both | 1150 | 0, 0, 85, 85, 85 | 0, 0, 0, 0, 0 | Dominant hand forms L-shape resting upright upon open non-dominant palm |
| M | signs/alphabet/m.json | both | 1150 | 94.3, 15, 15, 15, 85 | 0, 0, 0, 0, 0 | Dominant index, middle, and ring fingers rest across non-dominant palm |
| N | signs/alphabet/n.json | both | 1150 | 94.3, 15, 15, 85, 85 | 0, 0, 0, 0, 0 | Dominant index and middle fingers rest across non-dominant palm |
| O | signs/alphabet/o.json | both | 1150 | 87, 0, 75, 75, 75 | 0, 0, 0, 0, 0 | Dominant right index finger touches tip of non-dominant left ring finger |
| P | signs/alphabet/p.json | both | 1150 | 79.8, 79.8, 85, 85, 85 | 80, 0, 80, 80, 80 | Dominant thumb and index form circle touching extended upright left index finger tip |
| Q | signs/alphabet/q.json | both | 1150 | 94.3, 65.3, 80, 80, 80 | 72.5, 72.5, 72.5, 72.5, 72.5 | Non-dominant hand forms O-circle; dominant index hooks downward through it |
| R | signs/alphabet/r.json | both | 1150 | 96, 10, 10, 85, 85 | 0, 0, 0, 0, 0 | Dominant crossed index and middle fingers rest upon open non-dominant palm |
| S | signs/alphabet/s.json | both | 1150 | 75, 80, 80, 80, 58 | 75, 80, 80, 80, 58 | Both pinky fingers hooked together at midline |
| T | signs/alphabet/t.json | both | 1150 | 94.3, 0, 80, 80, 80 | 0, 0, 0, 0, 0 | Dominant index finger touches the outer edge of open non-dominant hand perpendicularly |
| U | signs/alphabet/u.json | both | 1150 | 87, 0, 75, 75, 75 | 0, 0, 0, 0, 0 | Dominant right index finger touches tip of non-dominant left pinky finger |
| V | signs/alphabet/v.json | both | 1150 | 75, 0, 0, 85, 85 | 0, 0, 0, 0, 0 | Dominant V-handshape (index + middle upright spread) rests on non-dominant palm |
| W | signs/alphabet/w.json | both | 1150 | 96, 0, 0, 0, 85 | 96, 0, 0, 0, 85 | Both hands form W-handshapes interlocking fingers at midline |
| X | signs/alphabet/x.json | both | 1150 | 96, 0, 80, 80, 80 | 96, 0, 80, 80, 80 | Both extended index fingers crossed over each other forming an X |
| Y | signs/alphabet/y.json | both | 1150 | 0, 0, 85, 85, 85 | 80, 0, 80, 80, 80 | Dominant thumb and index form V-notch resting on upright non-dominant index |
| Z | signs/alphabet/z.json | both | 1150 | 94.3, 0, 80, 80, 80 | 0, 0, 0, 0, 0 | Dominant index finger draws a Z trajectory across open non-dominant palm |

### H.2 Core Benchmark & Flagship ISL Signs — Exact Peak Bone Rotations (degrees) & Finger Curls

#### hey (signs/hey.json)
- **Gloss:** HEY | **Hand:** right | **Duration:** 1150 ms
- **Notes:** ISLRTC 10,000 Dictionary. Dominant open flat hand raised near shoulder level waving briskly side-to-side in salutation.
- **Peak Rotations (Stroke_Phase_2 @ 600 ms):** {"Bip001_R_UpperArm":{"x":28,"y":-17.5,"z":-82.7},"Bip001_R_Forearm":{"x":0,"y":-22.3,"z":-82},"Bip001_R_Hand":{"x":11.5,"y":-11.5,"z":0},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":8,"index":8,"middle":8,"ring":8,"pinky":8}

#### i (signs/i.json)
- **Gloss:** I | **Hand:** right | **Duration:** 1200 ms
- **Notes:** Dominant index finger points inward to center chest. Thumb, middle, ring, pinky curled.
- **Peak Rotations (Point to Chest Center @ 600 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":10,"y":-14,"z":-42},"Bip001_R_Forearm":{"x":0,"y":-78,"z":-86},"Bip001_R_Hand":{"x":-12,"y":24,"z":-28},"Bip001_Head":{"x":5,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":87,"index":0,"middle":75,"ring":75,"pinky":75}

#### you (signs/you.json)
- **Gloss:** YOU | **Hand:** right | **Duration:** 1200 ms
- **Notes:** Dominant index finger points forward toward conversational partner. Thumb, middle, ring, pinky curled.
- **Peak Rotations (Point Forward Toward Addressee @ 600 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-3},"Bip001_R_UpperArm":{"x":10,"y":12,"z":-65},"Bip001_R_Forearm":{"x":0,"y":-5,"z":-60},"Bip001_R_Hand":{"x":-10,"y":15,"z":-12},"Bip001_Head":{"x":2,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":87,"index":0,"middle":75,"ring":75,"pinky":75}

#### we (signs/we.json)
- **Gloss:** WE | **Hand:** right | **Duration:** 1250 ms
- **Notes:** Dominant hand forms an extended index finger, touching the right chest, then sweeping in a smooth horizontal outward arc across the torso to point near the left shoulder, embracing the collective group.
- **Peak Rotations (Sweep Arc to Left Shoulder @ 700 ms):** {"Bip001_R_Clavicle":{"x":0,"y":-4,"z":-2},"Bip001_R_UpperArm":{"x":13,"y":-57,"z":-34},"Bip001_R_Forearm":{"x":0,"y":-21,"z":-39},"Bip001_R_Hand":{"x":44,"y":-42,"z":37},"Bip001_Head":{"x":2,"y":-2,"z":0}}
- **Peak Finger Curls:** {"thumb":94.3,"index":0,"middle":75,"ring":75,"pinky":75}

#### they (signs/they.json)
- **Gloss:** THEY | **Hand:** right | **Duration:** 1150 ms
- **Notes:** Dominant hand forms an extended index finger pointing outward toward the third-person spatial periphery (right lateral field), making a short lateral arc indicating multiple persons.
- **Peak Rotations (Short Lateral Sweeping Arc @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":7,"z":-4},"Bip001_R_UpperArm":{"x":18.5,"y":7,"z":-34},"Bip001_R_Forearm":{"x":0,"y":14.5,"z":-74.5},"Bip001_R_Hand":{"x":27,"y":93,"z":22},"Bip001_Head":{"x":1,"y":6,"z":0}}
- **Peak Finger Curls:** {"thumb":94.3,"index":0,"middle":75,"ring":75,"pinky":75}

#### this (signs/this.json)
- **Gloss:** THIS | **Hand:** right | **Duration:** 1000 ms
- **Notes:** ISLRTC Spatial Deixis. Dominant right hand extends index finger pointing downward and slightly forward into the immediate proximal signing space, establishing focus on the current topic or referent.
- **Peak Rotations (Hold Proximal Index Emphasis @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":3,"z":-2},"Bip001_R_UpperArm":{"x":12,"y":-5,"z":-25},"Bip001_R_Forearm":{"x":0,"y":-22,"z":-52},"Bip001_R_Hand":{"x":22,"y":10,"z":-10},"Bip001_Head":{"x":5,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":92.8,"index":0,"middle":72,"ring":72,"pinky":72}

#### that (signs/that.json)
- **Gloss:** THAT | **Hand:** right | **Duration:** 1000 ms
- **Notes:** ISLRTC Distal Deictic Marker. Dominant right hand extends index finger pointing forward and slightly outward into distal signing space, indexing a non-proximal entity or concept.
- **Peak Rotations (Hold Distal Deictic Emphasis @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":16,"y":-24,"z":-64},"Bip001_R_Forearm":{"x":0,"y":-14,"z":-34},"Bip001_R_Hand":{"x":-8,"y":10,"z":-12},"Bip001_Head":{"x":-2,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82}

#### what (signs/what.json)
- **Gloss:** WHAT | **Hand:** both | **Duration:** 1500 ms
- **Notes:** Both hands open, palms facing up, small horizontal side-to-side oscillation with furrowed brow non-manual marker.
- **Peak Rotations (Oscillate Outward @ 750 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-3},"Bip001_R_UpperArm":{"x":9,"y":-41.4,"z":-51},"Bip001_R_Forearm":{"x":0,"y":11.8,"z":-28},"Bip001_R_Hand":{"x":39.6,"y":65,"z":-73},"Bip001_L_Clavicle":{"x":0,"y":-6,"z":3},"Bip001_L_UpperArm":{"x":9,"y":41.4,"z":-51},"Bip001_L_Forearm":{"x":0,"y":-11.8,"z":-28},"Bip001_L_Hand":{"x":39.6,"y":-65,"z":73},"Bip001_Head":{"x":5,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":20,"index":20,"middle":20,"ring":20,"pinky":20}

#### when (signs/when.json)
- **Gloss:** WHEN | **Hand:** both | **Duration:** 1400 ms
- **Notes:** Non-dominant (left) index finger points upright as a base. Dominant (right) index finger circles around the left index tip in a clockwise arc, landing directly on it with question facial expression.
- **Peak Rotations (Circle Around Base Tip @ 750 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":12,"y":-14.4,"z":-54},"Bip001_R_Forearm":{"x":0,"y":-13.2,"z":-56},"Bip001_R_Hand":{"x":37.6,"y":18,"z":-20},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":12,"y":14.4,"z":-54},"Bip001_L_Forearm":{"x":0,"y":13.2,"z":-56},"Bip001_L_Hand":{"x":37.6,"y":-18,"z":20},"Bip001_Head":{"x":5,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":87,"index":0,"middle":75,"ring":75,"pinky":75}

#### how (signs/how.json)
- **Gloss:** HOW | **Hand:** both | **Duration:** 1400 ms
- **Notes:** Both hands with curved fingers, palms facing inward/downward, rotating outward and upward symmetrically with furrowed brow non-manual question marker.
- **Peak Rotations (Rotate Outward and Upward @ 700 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":19,"y":-13.2,"z":-34},"Bip001_R_Forearm":{"x":0,"y":-21.6,"z":-57.6},"Bip001_R_Hand":{"x":22.8,"y":35.5,"z":43.5},"Bip001_L_Clavicle":{"x":0,"y":-5,"z":3},"Bip001_L_UpperArm":{"x":19,"y":13.2,"z":-34},"Bip001_L_Forearm":{"x":0,"y":21.6,"z":-57.6},"Bip001_L_Hand":{"x":22.8,"y":-35.5,"z":-43.5},"Bip001_Head":{"x":6,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":43.5,"index":50.8,"middle":50.8,"ring":50.8,"pinky":50.8}

#### why (signs/why.json)
- **Gloss:** WHY | **Hand:** right | **Duration:** 1120 ms
- **Notes:** Wiggle/twist at temple with questioning brow/head tilt denoting WHY.
- **Peak Rotations (Primary Stroke @ 627 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":24.4,"y":0.5,"z":-85},"Bip001_R_Forearm":{"x":0,"y":-23,"z":-70},"Bip001_R_Hand":{"x":4,"y":-5,"z":8},"Bip001_Head":{"x":3,"y":-3.2,"z":2}}
- **Peak Finger Curls:** {"thumb":0,"index":85,"middle":85,"ring":85,"pinky":0}

#### who (signs/who.json)
- **Gloss:** WHO | **Hand:** right | **Duration:** 1020 ms
- **Notes:** ISLRTC WH-interrogative: Extended index finger making questioning arc near chin/mouth with brow furrow (WHO).
- **Peak Rotations (Stroke 2 @ 680 ms):** {"Bip001_R_UpperArm":{"x":14,"y":4,"z":-72},"Bip001_R_Forearm":{"x":0,"y":-14,"z":-82},"Bip001_R_Hand":{"x":18,"y":-14,"z":10},"Bip001_Head":{"x":6,"y":4,"z":5}}
- **Peak Finger Curls:** {"thumb":96,"index":37.7,"middle":88,"ring":88,"pinky":88}

#### not (signs/not.json)
- **Gloss:** NOT | **Hand:** right | **Duration:** 1400 ms
- **Notes:** Dominant flat hand moves horizontally side-to-side in front of chest accompanied by coordinated headshake.
- **Peak Rotations (Wave Hand Right & Head Turn Right @ 700 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-3},"Bip001_R_UpperArm":{"x":10,"y":20,"z":-65},"Bip001_R_Forearm":{"x":0,"y":10,"z":-60},"Bip001_R_Hand":{"x":-15,"y":25,"z":5},"Bip001_Head":{"x":0,"y":12,"z":0}}
- **Peak Finger Curls:** {"thumb":10,"index":0,"middle":0,"ring":0,"pinky":0}

#### no (signs/no.json)
- **Gloss:** NO | **Hand:** right | **Duration:** 1150 ms
- **Notes:** Dominant hand extends the index and middle finger horizontally, snapping them downward onto the thumb twice in a firm closing gesture, paired with a head shake.
- **Peak Rotations (First Snap Close @ 550 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":14,"y":-28.4,"z":-46.4},"Bip001_R_Forearm":{"x":0,"y":-13.2,"z":-30.4},"Bip001_R_Hand":{"x":11.6,"y":-19,"z":33},"Bip001_Head":{"x":0,"y":-4,"z":0}}
- **Peak Finger Curls:** {"thumb":94.3,"index":94.3,"middle":94.3,"ring":85,"pinky":85}

#### yes (signs/yes.json)
- **Gloss:** YES | **Hand:** right | **Duration:** 1200 ms
- **Notes:** Dominant hand forms an S-fist at chest level, hinging downward at the wrist twice in a nodding motion, accompanied by a natural affirmative head nod.
- **Peak Rotations (Wrist Rebound Up @ 550 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":14,"y":-16.4,"z":-60},"Bip001_R_Forearm":{"x":0,"y":-9.2,"z":-40},"Bip001_R_Hand":{"x":-12.4,"y":-34,"z":12},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":80,"index":85,"middle":85,"ring":85,"pinky":85}

#### good (signs/good.json)
- **Gloss:** GOOD | **Hand:** right | **Duration:** 1700 ms
- **Notes:** Technical avatar approximation authored from ISLRTC dictionary reference video (aQEJlg8RhXQ). Linguistic validation is not claimed.
- **Peak Rotations (Pulse 1 — Forward @ 900 ms):** {"Bip001_R_Clavicle":{"x":0,"y":3,"z":-2},"Bip001_R_UpperArm":{"x":10,"y":8,"z":-48},"Bip001_R_Forearm":{"x":2,"y":-18,"z":-66},"Bip001_R_Hand":{"x":-12,"y":16,"z":-14},"Bip001_R_Finger0":{"x":10,"y":-15,"z":30},"Bip001_R_Finger01":{"x":0,"y":0,"z":40},"Bip001_R_Finger02":{"x":0,"y":0,"z":35},"Bip001_R_Finger1":{"x":-4,"y":6,"z":38},"Bip001_R_Finger11":{"x":0,"y":0,"z":50},"Bip001_R_Finger12":{"x":0,"y":0,"z":45},"Bip001_R_Finger2":{"x":0,"y":0,"z":0},"Bip001_R_Finger21":{"x":0,"y":0,"z":0},"Bip001_R_Finger22":{"x":0,"y":0,"z":0},"Bip001_R_Finger3":{"x":0,"y":0,"z":0},"Bip001_R_Finger31":{"x":0,"y":0,"z":0},"Bip001_R_Finger32":{"x":0,"y":0,"z":0},"Bip001_R_Finger4":{"x":0,"y":0,"z":0},"Bip001_R_Finger41":{"x":0,"y":0,"z":0},"Bip001_R_Finger42":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":58,"index":72.5,"middle":0,"ring":0,"pinky":0}

#### bad (signs/bad.json)
- **Gloss:** BAD | **Hand:** right | **Duration:** 1020 ms
- **Notes:** Flat hand flipping downward away from chin/mouth for BAD.
- **Peak Rotations (Primary Stroke @ 571 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":8,"y":-8,"z":-62},"Bip001_R_Forearm":{"x":0,"y":-28,"z":-58},"Bip001_R_Hand":{"x":-34,"y":22,"z":-14},"Bip001_Head":{"x":0,"y":4,"z":0}}
- **Peak Finger Curls:** {"thumb":0,"index":5,"middle":5,"ring":5,"pinky":5}

#### big (signs/big.json)
- **Gloss:** BIG | **Hand:** both | **Duration:** 1300 ms
- **Notes:** ISLRTC 10,000 Dictionary. Both curved hands (bent-L or C) start together at midline and expand widely outward with puffed cheeks.
- **Peak Rotations (Articulation_750ms @ 750 ms):** {"Bip001_L_UpperArm":{"x":12,"y":34,"z":-58},"Bip001_L_Forearm":{"x":0,"y":18,"z":-46},"Bip001_L_Hand":{"x":17.2,"y":-17.2,"z":11.5},"Bip001_R_UpperArm":{"x":12,"y":-34,"z":-58},"Bip001_R_Forearm":{"x":0,"y":-18,"z":-46},"Bip001_R_Hand":{"x":17.2,"y":17.2,"z":-11.5}}
- **Peak Finger Curls:** {"thumb":24,"index":16,"middle":16,"ring":16,"pinky":16}

#### small (signs/small.json)
- **Gloss:** SMALL | **Hand:** both | **Duration:** 1040 ms
- **Notes:** Opposed flat palms compressing inward for SMALL.
- **Peak Rotations (Primary Stroke @ 582 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":10,"y":-10,"z":-48},"Bip001_R_Forearm":{"x":0,"y":-26,"z":-62},"Bip001_R_Hand":{"x":-16,"y":15,"z":-14},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":10,"y":10,"z":-48},"Bip001_L_Forearm":{"x":0,"y":26,"z":-62},"Bip001_L_Hand":{"x":-14,"y":-15.5,"z":12}}
- **Peak Finger Curls:** {"thumb":10,"index":0,"middle":0,"ring":0,"pinky":0}

#### all (signs/all.json)
- **Gloss:** ALL | **Hand:** both | **Duration:** 1300 ms
- **Notes:** ISLRTC 10,000 Dictionary. Both hands with palms facing inward/upward sweep in an outward circular motion embracing all signing space.
- **Peak Rotations (Circular Outward Sweep @ 800 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":4,"y":-20,"z":-55},"Bip001_R_Forearm":{"x":-10,"y":-15,"z":-40},"Bip001_R_Hand":{"x":-10,"y":15,"z":-10},"Bip001_L_Clavicle":{"x":0,"y":-5,"z":3},"Bip001_L_UpperArm":{"x":5,"y":20,"z":-55},"Bip001_L_Forearm":{"x":0,"y":15,"z":-50},"Bip001_L_Hand":{"x":-10,"y":-15,"z":10},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":10,"index":0,"middle":0,"ring":0,"pinky":0}

#### have (signs/have.json)
- **Gloss:** HAVE | **Hand:** both | **Duration:** 1400 ms
- **Notes:** Both hands with curved fingers (bent open handshape), palms facing inward toward body, move toward upper chest/torso with gentle contact indicating possession.
- **Peak Rotations (Contact Chest Torso with Both Curved Hands @ 700 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":14,"y":-22,"z":-46},"Bip001_R_Forearm":{"x":0,"y":-50,"z":-68},"Bip001_R_Hand":{"x":-18,"y":22,"z":-18},"Bip001_L_Clavicle":{"x":0,"y":-5,"z":3},"Bip001_L_UpperArm":{"x":14,"y":22,"z":-46},"Bip001_L_Forearm":{"x":0,"y":50,"z":-68},"Bip001_L_Hand":{"x":-18,"y":-22,"z":18},"Bip001_Head":{"x":3,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":36.3,"index":50.8,"middle":50.8,"ring":50.8,"pinky":50.8}

#### do (signs/do.json)
- **Gloss:** DO | **Hand:** both | **Duration:** 1300 ms
- **Notes:** Both hands held in front of torso with palms facing downward and fingers relaxed/slightly curved, moving side-to-side in small coordinated arcs to express action/doing/working.
- **Peak Rotations (Swivel Hands Symmetrically Right @ 700 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-2},"Bip001_R_UpperArm":{"x":25.5,"y":-8,"z":-57.6},"Bip001_R_Forearm":{"x":0,"y":-18,"z":-55.6},"Bip001_R_Hand":{"x":38,"y":39,"z":-7},"Bip001_L_Clavicle":{"x":0,"y":-5,"z":2},"Bip001_L_UpperArm":{"x":25.5,"y":8,"z":-57.6},"Bip001_L_Forearm":{"x":0,"y":18,"z":-55.6},"Bip001_L_Hand":{"x":38,"y":-39,"z":7},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":36.3,"index":43.5,"middle":43.5,"ring":43.5,"pinky":43.5}

#### make (signs/make.json)
- **Gloss:** MAKE | **Hand:** both | **Duration:** 1200 ms
- **Notes:** ISLRTC 10,000 Dictionary. Both hands form S-fists; dominant right fist touches on top of left fist with slight twisting motion.
- **Peak Rotations (Twist Fists Alternately @ 750 ms):** {"Bip001_R_Clavicle":{"x":0,"y":3,"z":-2},"Bip001_R_UpperArm":{"x":4,"y":-12,"z":-38},"Bip001_R_Forearm":{"x":-5,"y":-30,"z":-65},"Bip001_R_Hand":{"x":-10,"y":15,"z":-10},"Bip001_L_Clavicle":{"x":0,"y":-3,"z":2},"Bip001_L_UpperArm":{"x":12,"y":8,"z":-45},"Bip001_L_Forearm":{"x":0,"y":15,"z":-50},"Bip001_L_Hand":{"x":10,"y":-15,"z":10},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":90,"index":90,"middle":90,"ring":90,"pinky":90}

#### go (signs/go.json)
- **Gloss:** GO | **Hand:** right | **Duration:** 1200 ms
- **Notes:** Dominant hand forms an extended index finger pointing outward, moving forward in an arc away from the body toward the intended destination.
- **Peak Rotations (Arc Forward and Outward @ 600 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-3},"Bip001_R_UpperArm":{"x":19,"y":5,"z":-57},"Bip001_R_Forearm":{"x":0,"y":7,"z":-45},"Bip001_R_Hand":{"x":-1,"y":8,"z":-5},"Bip001_Head":{"x":2,"y":2,"z":0}}
- **Peak Finger Curls:** {"thumb":87,"index":0,"middle":75,"ring":75,"pinky":75}

#### move (signs/move.json)
- **Gloss:** MOVE | **Hand:** right | **Duration:** 1267 ms
- **Notes:** H43 deduplicated parametric ISL articulation for MOVE replacing shared template motion.
- **Peak Rotations (Primary Stroke @ 710 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":14,"y":-30,"z":-54},"Bip001_R_Forearm":{"x":0,"y":-12,"z":-40},"Bip001_R_Hand":{"x":-26,"y":20,"z":-18},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":54,"index":62,"middle":62,"ring":62,"pinky":62}

#### come (signs/come.json)
- **Gloss:** COME | **Hand:** right | **Duration:** 1150 ms
- **Notes:** Dominant hand held forward with palm facing inward toward torso, fingers curling inward toward the body twice in an inviting beckoning movement.
- **Peak Rotations (First Beckon Curl Toward Torso @ 600 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":4,"y":5,"z":-42},"Bip001_R_Forearm":{"x":0,"y":-28,"z":-68},"Bip001_R_Hand":{"x":-20,"y":18,"z":-15},"Bip001_Head":{"x":2,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":58,"index":87,"middle":87,"ring":87,"pinky":87}

#### study (signs/study.json)
- **Gloss:** STUDY | **Hand:** both | **Duration:** 1180 ms
- **Notes:** Wiggling open fingers projecting toward left palm page for STUDY.
- **Peak Rotations (Primary Stroke @ 661 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":24,"y":19.3,"z":-34},"Bip001_R_Forearm":{"x":0,"y":-47.5,"z":-84},"Bip001_R_Hand":{"x":-80,"y":-33.5,"z":46},"Bip001_Head":{"x":2,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":24,"y":-8,"z":-34},"Bip001_L_Forearm":{"x":0,"y":42,"z":-84},"Bip001_L_Hand":{"x":-78,"y":36.8,"z":-48}}
- **Peak Finger Curls:** {"thumb":10,"index":0,"middle":0,"ring":0,"pinky":0}

#### learn (signs/learn.json)
- **Gloss:** LEARN | **Hand:** both | **Duration:** 1200 ms
- **Notes:** Grasping knowledge upward from left palm to forehead for LEARN.
- **Peak Rotations (Primary Stroke @ 672 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":28,"y":6.8,"z":-85},"Bip001_R_Forearm":{"x":0,"y":-16.5,"z":-56},"Bip001_R_Hand":{"x":-28,"y":31.5,"z":-20},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":19.6,"y":4,"z":-85},"Bip001_L_Forearm":{"x":0,"y":20,"z":-59.8},"Bip001_L_Hand":{"x":-18,"y":-24.7,"z":14}}
- **Peak Finger Curls:** {"thumb":96,"index":96,"middle":75,"ring":75,"pinky":75}

#### practice (signs/practice.json)
- **Gloss:** PRACTICE | **Hand:** both | **Duration:** 1188 ms
- **Notes:** H43 deduplicated parametric ISL articulation for PRACTICE replacing shared template motion.
- **Peak Rotations (Primary Stroke @ 665 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":28,"y":5.3,"z":-85},"Bip001_R_Forearm":{"x":0,"y":-25.5,"z":-54},"Bip001_R_Hand":{"x":-28,"y":36.5,"z":-20},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":19.6,"y":8,"z":-77.9},"Bip001_L_Forearm":{"x":0,"y":26,"z":-57.9},"Bip001_L_Hand":{"x":-18,"y":-27.2,"z":14}}
- **Peak Finger Curls:** {"thumb":94.3,"index":0,"middle":0,"ring":85,"pinky":85}

#### work (signs/work.json)
- **Gloss:** WORK | **Hand:** both | **Duration:** 1250 ms
- **Notes:** Two-handed sign. Non-dominant hand forms an S-fist held horizontally across torso. Dominant S-fist taps downward onto the dorsal wrist area of the non-dominant hand twice, representing labor and industry.
- **Peak Rotations (Rebound Up @ 600 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":6,"y":-10,"z":-45},"Bip001_R_Forearm":{"x":0,"y":-22,"z":-58},"Bip001_R_Hand":{"x":-5,"y":10,"z":-5},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":6,"y":14,"z":-45},"Bip001_L_Forearm":{"x":0,"y":25,"z":-62},"Bip001_L_Hand":{"x":5,"y":-10,"z":5},"Bip001_Head":{"x":1,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":80,"index":85,"middle":85,"ring":85,"pinky":85}

#### time (signs/time.json)
- **Gloss:** TIME | **Hand:** both | **Duration:** 1300 ms
- **Notes:** Two-handed sign. Non-dominant forearm held across body (wrist horizontal); dominant index finger taps dorsal wrist twice at the wristwatch locus.
- **Peak Rotations (Rebound Separation @ 600 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":12,"y":-48,"z":-65},"Bip001_R_Forearm":{"x":0,"y":11,"z":-34},"Bip001_R_Hand":{"x":56,"y":64,"z":-68},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":9,"y":48,"z":-65},"Bip001_L_Forearm":{"x":0,"y":-11,"z":-34},"Bip001_L_Hand":{"x":69,"y":-62,"z":65},"Bip001_Head":{"x":3,"y":-2,"z":0}}
- **Peak Finger Curls:** {"thumb":87,"index":0,"middle":75,"ring":75,"pinky":75}

#### day (signs/day.json)
- **Gloss:** DAY | **Hand:** right | **Duration:** 1200 ms
- **Notes:** ISLRTC 10,000 Dictionary. Dominant arm rests with elbow bent, hand forming D or open palm arcing upward and forward representing daytime.
- **Peak Rotations (Arc Across Center Arc @ 750 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-3},"Bip001_R_UpperArm":{"x":4,"y":-15,"z":-45},"Bip001_R_Forearm":{"x":-10,"y":-25,"z":-65},"Bip001_R_Hand":{"x":-5,"y":5,"z":-5},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":43.5,"index":0,"middle":0,"ring":0,"pinky":0}

#### weekend (signs/weekend.json)
- **Gloss:** WEEKEND | **Hand:** both | **Duration:** 950 ms
- **Notes:** Technical avatar approximation (ISL). Linguistic validation is not claimed.
- **Peak Rotations (Hold/Follow WEEKEND @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":6,"y":-2.4,"z":-34},"Bip001_R_Forearm":{"x":0,"y":-23.2,"z":-58},"Bip001_R_Hand":{"x":-16.4,"y":-22,"z":18},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":6,"y":2.4,"z":-34},"Bip001_L_Forearm":{"x":0,"y":23.2,"z":-58},"Bip001_L_Hand":{"x":-16.4,"y":22,"z":-18}}
- **Peak Finger Curls:** {"right":{"thumb":65.3,"index":0,"middle":96,"ring":75,"pinky":75},"left":{"thumb":0,"index":0,"middle":0,"ring":0,"pinky":0}}

#### year (signs/year.json)
- **Gloss:** YEAR | **Hand:** both | **Duration:** 1240 ms
- **Notes:** Dominant fist orbiting stationary left fist 360 degrees for YEAR.
- **Peak Rotations (Primary Stroke @ 694 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":10.6,"y":6,"z":-45},"Bip001_R_Forearm":{"x":-6,"y":-12,"z":-46},"Bip001_R_Hand":{"x":-2,"y":4,"z":-22},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":9.6,"y":4,"z":-45},"Bip001_L_Forearm":{"x":0,"y":12,"z":-50},"Bip001_L_Hand":{"x":-2,"y":-4,"z":16}}
- **Peak Finger Curls:** {"thumb":80,"index":88,"middle":88,"ring":88,"pinky":88}

#### past (signs/past.json)
- **Gloss:** PAST | **Hand:** right | **Duration:** 1200 ms
- **Notes:** ISLRTC 10,000 Dictionary. Dominant flat palm positioned near right shoulder sweeps backward over shoulder indicating past timeline.
- **Peak Rotations (Articulation_650ms @ 650 ms):** {"Bip001_R_UpperArm":{"x":14.3,"y":-26.1,"z":-75.2},"Bip001_R_Forearm":{"x":0,"y":-32.7,"z":-82},"Bip001_R_Hand":{"x":17.2,"y":11.5,"z":0},"Bip001_Head":{"x":2.3,"y":1.7,"z":0}}
- **Peak Finger Curls:** {"thumb":16,"index":12,"middle":14,"ring":18,"pinky":20}

#### present (signs/present.json)
- **Gloss:** PRESENT | **Hand:** both | **Duration:** 1250 ms
- **Notes:** ISLRTC 10,000 Dictionary. Both hands with flat open palms facing up, sweeping gently forward from chest level to present or offer.
- **Peak Rotations (Articulation_650ms @ 650 ms):** {"Bip001_L_UpperArm":{"x":12,"y":16,"z":-56},"Bip001_L_Forearm":{"x":0,"y":20,"z":-46},"Bip001_L_Hand":{"x":17.2,"y":0,"z":11.5},"Bip001_R_UpperArm":{"x":12,"y":-16,"z":-56},"Bip001_R_Forearm":{"x":0,"y":-20,"z":-46},"Bip001_R_Hand":{"x":17.2,"y":0,"z":-11.5}}
- **Peak Finger Curls:** {"thumb":8,"index":8,"middle":10,"ring":12,"pinky":14}

#### future (signs/future.json)
- **Gloss:** FUTURE | **Hand:** right | **Duration:** 1250 ms
- **Notes:** ISLRTC 10,000 Dictionary. Flat open B-handshape oriented vertically with palm facing left/contralateral, moving smoothly forward from cheek/shoulder level into anterior space, indicating future timeline.
- **Peak Rotations (Forward temporal projection @ 750 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4.6,"z":2.9},"Bip001_R_UpperArm":{"x":14,"y":-14,"z":-62},"Bip001_R_Forearm":{"x":0,"y":-16,"z":-32},"Bip001_R_Hand":{"x":14.3,"y":20.1,"z":2.9},"Bip001_Head":{"x":-1.1,"y":2.9,"z":0}}
- **Peak Finger Curls:** {"thumb":4,"index":0,"middle":0,"ring":0,"pinky":0}

#### now (signs/now.json)
- **Gloss:** NOW | **Hand:** both | **Duration:** 1200 ms
- **Notes:** Both hands form curved handshapes with palms facing upward/inward, dropping firmly down in front of the waist to denote the present moment.
- **Peak Rotations (Drop Down Firmly to Emphasize Present @ 600 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":14,"y":-5,"z":-45},"Bip001_R_Forearm":{"x":0,"y":-10,"z":-40},"Bip001_R_Hand":{"x":20,"y":5,"z":-10},"Bip001_L_Clavicle":{"x":0,"y":-5,"z":3},"Bip001_L_UpperArm":{"x":14,"y":5,"z":-45},"Bip001_L_Forearm":{"x":0,"y":10,"z":-50},"Bip001_L_Hand":{"x":20,"y":-5,"z":10},"Bip001_Head":{"x":2,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":43.5,"index":50.8,"middle":50.8,"ring":50.8,"pinky":50.8}

#### before (signs/before.json)
- **Gloss:** BEFORE | **Hand:** right | **Duration:** 1200 ms
- **Notes:** ISLRTC 10,000 Dictionary. Dominant flat palm positioned near right shoulder sweeps backward over shoulder indicating past timeline.
- **Peak Rotations (Sweep Backward Over Shoulder @ 750 ms):** {"Bip001_R_UpperArm":{"x":25,"y":-20,"z":-50},"Bip001_R_Forearm":{"x":40,"y":-45,"z":-85},"Bip001_R_Hand":{"x":30,"y":25,"z":-15},"Bip001_Head":{"x":3,"y":5,"z":0}}
- **Peak Finger Curls:** {"thumb":8,"index":0,"middle":0,"ring":0,"pinky":0}

#### after (signs/after.json)
- **Gloss:** AFTER | **Hand:** both | **Duration:** 1250 ms
- **Notes:** ISLRTC 10,000 Dictionary. Left horizontal flat forearm held steady; right open flat B-hand leaps over left wrist and moves forward into future time.
- **Peak Rotations (Articulation_700ms @ 700 ms):** {"Bip001_L_UpperArm":{"x":12,"y":17.5,"z":-53.6},"Bip001_L_Forearm":{"x":0,"y":22.3,"z":-59.9},"Bip001_L_Hand":{"x":0,"y":5.7,"z":0},"Bip001_R_UpperArm":{"x":18,"y":-23.2,"z":-62.9},"Bip001_R_Forearm":{"x":0,"y":-43,"z":-67.2},"Bip001_R_Hand":{"x":5.7,"y":11.5,"z":-11.5}}
- **Peak Finger Curls:** {"thumb":8,"index":8,"middle":10,"ring":12,"pinky":14}

#### already (signs/already.json)
- **Gloss:** ALREADY | **Hand:** both | **Duration:** 950 ms
- **Notes:** Brisk wrist flip denoting completed aspect ALREADY/FINISH.
- **Peak Rotations (Primary Stroke @ 532 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":14,"y":-14,"z":-40.8},"Bip001_R_Forearm":{"x":0,"y":-6,"z":-28},"Bip001_R_Hand":{"x":26,"y":-41.5,"z":10.5},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":14,"y":14,"z":-40.8},"Bip001_L_Forearm":{"x":0,"y":6,"z":-28},"Bip001_L_Hand":{"x":26,"y":41.5,"z":-10.5}}
- **Peak Finger Curls:** {"thumb":0,"index":5,"middle":5,"ring":5,"pinky":5}

#### finish (signs/finish.json)
- **Gloss:** FINISH | **Hand:** both | **Duration:** 1020 ms
- **Notes:** Two open-5 hands snapping outward downward at chest for FINISH.
- **Peak Rotations (Primary Stroke @ 571 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":21,"y":-14.5,"z":-42},"Bip001_R_Forearm":{"x":0,"y":1,"z":-46},"Bip001_R_Hand":{"x":-18,"y":32,"z":-26},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":17.6,"y":18,"z":-37},"Bip001_L_Forearm":{"x":0,"y":0,"z":-41.2},"Bip001_L_Hand":{"x":-18,"y":-32,"z":26}}
- **Peak Finger Curls:** {"right":{"thumb":2,"index":0,"middle":0,"ring":0,"pinky":0},"left":{"thumb":2,"index":0,"middle":0,"ring":0,"pinky":0}}

#### eat (signs/eat.json)
- **Gloss:** EAT | **Hand:** right | **Duration:** 1000 ms
- **Notes:** H46 distinct trajectory: bunched O-hand tapping toward mouth.
- **Peak Rotations (Articulation Peak @ 500 ms):** {"Bip001_R_UpperArm":{"x":28,"y":22,"z":-76},"Bip001_R_Forearm":{"x":0,"y":-32,"z":-112},"Bip001_R_Hand":{"x":22,"y":-16,"z":10},"Bip001_Head":{"x":6,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":65.3,"index":84.1,"middle":89.9,"ring":94.3,"pinky":96}

#### drink (signs/drink.json)
- **Gloss:** DRINK | **Hand:** right | **Duration:** 1200 ms
- **Notes:** Dominant hand forms a curved C-handshape mimicking holding a small cup or glass, lifting and tilting upward toward the mouth twice.
- **Peak Rotations (Slight Lower @ 750 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":4,"y":12,"z":-55},"Bip001_R_Forearm":{"x":0,"y":-30,"z":-75},"Bip001_R_Hand":{"x":-10,"y":18,"z":-10},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":50.8,"index":65.3,"middle":65.3,"ring":65.3,"pinky":65.3}

#### food (signs/food.json)
- **Gloss:** FOOD | **Hand:** right | **Duration:** 1200 ms
- **Notes:** ISLRTC 10,000 Dictionary. Dominant hand forms a gentle cupped O-cluster with fingertips together, brought to the lips and tapped twice in a natural feeding/eating movement.
- **Peak Rotations (Slight Rebound @ 700 ms):** {"Bip001_R_Clavicle":{"x":2.9,"y":1.1,"z":4.6},"Bip001_R_UpperArm":{"x":28,"y":13.8,"z":-45},"Bip001_R_Forearm":{"x":0,"y":21.8,"z":-50},"Bip001_R_Hand":{"x":-10.3,"y":8,"z":5.2},"Bip001_Head":{"x":3.4,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":75.4,"index":81.2,"middle":81.2,"ring":87,"pinky":87}

#### hungry (signs/hungry.json)
- **Gloss:** HUNGRY | **Hand:** right | **Duration:** 1250 ms
- **Notes:** ISLRTC 10,000 Dictionary. Dominant C-hand moves downward along center of chest indicating internal appetite.
- **Peak Rotations (Articulation_650ms @ 650 ms):** {"Bip001_R_UpperArm":{"x":10,"y":-22,"z":-40},"Bip001_R_Forearm":{"x":0,"y":-32,"z":-62},"Bip001_R_Hand":{"x":17.2,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":58,"index":58,"middle":58,"ring":58,"pinky":58}

#### sleep (signs/sleep.json)
- **Gloss:** SLEEP | **Hand:** right | **Duration:** 1150 ms
- **Notes:** Cross-sign-language fallback (ASL): open 5-hand passes downward across face closing gently into flat-O as head tilts slightly.
- **Peak Rotations (Draw Down to Flat-O (ASL) @ 780 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":12,"y":-4,"z":-56},"Bip001_R_Forearm":{"x":0,"y":-26,"z":-74},"Bip001_R_Hand":{"x":-14,"y":16,"z":-8},"Bip001_Head":{"x":8,"y":0,"z":8}}
- **Peak Finger Curls:** {"thumb":87,"index":79.8,"middle":79.8,"ring":79.8,"pinky":79.8}

#### video (signs/video.json)
- **Gloss:** VIDEO | **Hand:** both | **Duration:** 1100 ms
- **Notes:** H46 distinct trajectory: camera/frame cranking motion at temple-front.
- **Peak Rotations (Articulation Peak @ 550 ms):** {"Bip001_R_UpperArm":{"x":24,"y":-12,"z":-70},"Bip001_R_Forearm":{"x":6,"y":-24,"z":-104},"Bip001_R_Hand":{"x":18,"y":20,"z":-12},"Bip001_L_UpperArm":{"x":22,"y":10,"z":-56},"Bip001_L_Forearm":{"x":0,"y":20,"z":-88}}
- **Peak Finger Curls:** {"thumb":16,"index":12,"middle":14,"ring":18,"pinky":20}

#### camera (signs/camera.json)
- **Gloss:** CAMERA | **Hand:** both | **Duration:** 1140 ms
- **Notes:** Two-handed lens grip at eye height with shutter index press for CAMERA.
- **Peak Rotations (Primary Stroke @ 638 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":19,"y":-13.2,"z":-84},"Bip001_R_Forearm":{"x":0,"y":-36.5,"z":-80},"Bip001_R_Hand":{"x":-16,"y":17.5,"z":-14},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":16.7,"y":22,"z":-79.4},"Bip001_L_Forearm":{"x":0,"y":34,"z":-74.1},"Bip001_L_Hand":{"x":-14,"y":-16.7,"z":12}}
- **Peak Finger Curls:** {"thumb":96,"index":96,"middle":75,"ring":75,"pinky":75}

#### watch (signs/watch.json)
- **Gloss:** WATCH | **Hand:** right | **Duration:** 1250 ms
- **Notes:** ISLRTC 10,000 Dictionary. Right V-hand (index and middle fingers extended) points outward from eyes forward into the space.
- **Peak Rotations (Articulation_700ms @ 700 ms):** {"Bip001_R_UpperArm":{"x":22.9,"y":-23.2,"z":-85},"Bip001_R_Forearm":{"x":0,"y":-43,"z":-82},"Bip001_R_Hand":{"x":22.9,"y":11.5,"z":-11.5},"Bip001_Head":{"x":2.9,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":92.8,"index":0,"middle":0,"ring":72,"pinky":72}

#### say (signs/say.json)
- **Gloss:** SAY | **Hand:** right | **Duration:** 1150 ms
- **Notes:** Dominant hand forms an extended index finger pointing near the chin/lower lip, rotating smoothly outward and forward away from the mouth.
- **Peak Rotations (Roll Outward and Forward @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-3},"Bip001_R_UpperArm":{"x":19,"y":0,"z":-47},"Bip001_R_Forearm":{"x":0,"y":-8,"z":-40},"Bip001_R_Hand":{"x":-1,"y":3,"z":0},"Bip001_Head":{"x":2,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":94.3,"index":0,"middle":75,"ring":75,"pinky":75}

#### tell (signs/tell.json)
- **Gloss:** TELL | **Hand:** right | **Duration:** 1000 ms
- **Notes:** H46 distinct trajectory: index finger arcing outward from chin toward listener.
- **Peak Rotations (Articulation Peak @ 500 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-4},"Bip001_R_UpperArm":{"x":38,"y":4,"z":-58},"Bip001_R_Forearm":{"x":0,"y":-12,"z":-62},"Bip001_R_Hand":{"x":-10,"y":6,"z":8}}
- **Peak Finger Curls:** {"thumb":89.9,"index":0,"middle":78,"ring":82,"pinky":84}

#### ask (signs/ask.json)
- **Gloss:** ASK | **Hand:** right | **Duration:** 1150 ms
- **Notes:** Handshape: Folded palms together moving outward to addressee. Documented in official ISLRTC portal.
- **Peak Rotations (Primary Motion Peak (ask) @ 747 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":12,"y":10,"z":-55},"Bip001_R_Forearm":{"x":0,"y":-15,"z":-50},"Bip001_R_Hand":{"x":-15,"y":18,"z":-12},"Bip001_Head":{"x":2,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":72.5,"index":65.3,"middle":96,"ring":96,"pinky":96}

#### explain (signs/explain.json)
- **Gloss:** EXPLAIN | **Hand:** both | **Duration:** 1300 ms
- **Notes:** ISLRTC 10,000 Dictionary #E-198. Dual F-hands alternating forward and backward in explanatory clarity.
- **Peak Rotations (Stroke_Phase_2 @ 700 ms):** {"Bip001_L_UpperArm":{"x":14.1,"y":14.6,"z":-68.8},"Bip001_L_Forearm":{"x":0,"y":22.3,"z":-75.5},"Bip001_L_Hand":{"x":11.5,"y":0,"z":0},"Bip001_R_UpperArm":{"x":14.3,"y":-11.7,"z":-62.6},"Bip001_R_Forearm":{"x":0,"y":-20.3,"z":-69.2},"Bip001_R_Hand":{"x":8.6,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":81.2,"index":81.2,"middle":0,"ring":0,"pinky":0}

#### think (signs/think.json)
- **Gloss:** THINK | **Hand:** right | **Duration:** 1100 ms
- **Notes:** Index circling gently at temple/forehead for THINK.
- **Peak Rotations (Primary Stroke @ 616 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":24,"y":-16.5,"z":-58},"Bip001_R_Forearm":{"x":-6,"y":2,"z":-84},"Bip001_R_Hand":{"x":34,"y":53,"z":14},"Bip001_Head":{"x":1,"y":0,"z":1.5}}
- **Peak Finger Curls:** {"thumb":94.3,"index":0,"middle":85,"ring":85,"pinky":85}

#### mind (signs/mind.json)
- **Gloss:** MIND | **Hand:** right | **Duration:** 1020 ms
- **Notes:** Double tap at center forehead for MIND.
- **Peak Rotations (Primary Stroke @ 571 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":20,"y":-12.5,"z":-85},"Bip001_R_Forearm":{"x":0,"y":-33,"z":-84},"Bip001_R_Hand":{"x":-16,"y":15,"z":-14},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":94.3,"index":0,"middle":85,"ring":85,"pinky":85}

#### know (signs/know.json)
- **Gloss:** KNOW | **Hand:** right | **Duration:** 1250 ms
- **Notes:** Dominant hand forms a flat hand with fingertips gently tapping the right temple twice, representing knowledge residing in the mind.
- **Peak Rotations (Second Temple Tap @ 800 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-4},"Bip001_R_UpperArm":{"x":10,"y":25,"z":-75},"Bip001_R_Forearm":{"x":0,"y":-40,"z":-100},"Bip001_R_Hand":{"x":15,"y":-15,"z":10},"Bip001_Head":{"x":0,"y":3,"z":-2}}
- **Peak Finger Curls:** {"thumb":20,"index":15,"middle":15,"ring":15,"pinky":15}

#### understand (signs/understand.json)
- **Gloss:** UNDERSTAND | **Hand:** right | **Duration:** 1040 ms
- **Notes:** Index snapping upward near temple for UNDERSTAND.
- **Peak Rotations (Primary Stroke @ 582 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":25.5,"y":-20,"z":-72},"Bip001_R_Forearm":{"x":0,"y":-24,"z":-75.2},"Bip001_R_Hand":{"x":26,"y":16.5,"z":-29.5},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":94.3,"index":0,"middle":85,"ring":85,"pinky":85}

#### aware (signs/aware.json)
- **Gloss:** AWARE | **Hand:** right | **Duration:** 950 ms
- **Notes:** Technical avatar approximation (ISL). Linguistic validation is not claimed.
- **Peak Rotations (Hold/Follow AWARE @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":18,"y":-12,"z":-76},"Bip001_R_Forearm":{"x":0,"y":-20,"z":-64},"Bip001_R_Hand":{"x":-11,"y":21,"z":-8}}
- **Peak Finger Curls:** {"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}

#### familiar (signs/familiar.json)
- **Gloss:** FAMILIAR | **Hand:** right | **Duration:** 1000 ms
- **Notes:** Technical avatar approximation (ISL). Linguistic validation is not claimed.
- **Peak Rotations (Hold/Follow FAMILIAR @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-3},"Bip001_R_UpperArm":{"x":18,"y":-12,"z":-76},"Bip001_R_Forearm":{"x":0,"y":-20,"z":-64},"Bip001_R_Hand":{"x":-14,"y":26,"z":-8}}
- **Peak Finger Curls:** {"thumb":18,"index":16,"middle":18,"ring":20,"pinky":22}

#### simple (signs/simple.json)
- **Gloss:** SIMPLE | **Hand:** right | **Duration:** 1150 ms
- **Notes:** ISLRTC Evaluation. Right index finger touching nose/cheek then extending outward into open relaxed hand.
- **Peak Rotations (Articulation_650ms @ 650 ms):** {"Bip001_R_UpperArm":{"x":17.2,"y":-17.5,"z":-59.7},"Bip001_R_Forearm":{"x":0,"y":-32.7,"z":-61.3},"Bip001_R_Hand":{"x":5.7,"y":5.7,"z":-5.7},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82}

#### true (signs/true.json)
- **Gloss:** TRUE | **Hand:** right | **Duration:** 1020 ms
- **Notes:** Index projecting cleanly straight forward from mouth for TRUE.
- **Peak Rotations (Primary Stroke @ 571 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":25.8,"y":5.3,"z":-85},"Bip001_R_Forearm":{"x":0,"y":-23.5,"z":-56},"Bip001_R_Hand":{"x":-28,"y":36.5,"z":-20},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82}

#### maybe (signs/maybe.json)
- **Gloss:** MAYBE | **Hand:** both | **Duration:** 1120 ms
- **Notes:** Alternating upturned open palms weighing possibilities for MAYBE.
- **Peak Rotations (Primary Stroke @ 627 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":23,"y":-4,"z":-34},"Bip001_R_Forearm":{"x":0,"y":-36,"z":-84},"Bip001_R_Hand":{"x":-52,"y":-22,"z":31},"Bip001_Head":{"x":1.5,"y":-2.4,"z":2.5},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":24,"y":4,"z":-35},"Bip001_L_Forearm":{"x":0,"y":36,"z":-75},"Bip001_L_Hand":{"x":-70,"y":20,"z":-29}}
- **Peak Finger Curls:** {"right":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4},"left":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}}

#### but (signs/but.json)
- **Gloss:** BUT | **Hand:** both | **Duration:** 980 ms
- **Notes:** Two crossed/paired index hands separating outward denoting contrastive BUT/HOWEVER.
- **Peak Rotations (Primary Stroke @ 549 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":14,"y":-28,"z":-56},"Bip001_R_Forearm":{"x":0,"y":-18,"z":-44},"Bip001_R_Hand":{"x":-28,"y":36,"z":-22},"Bip001_Head":{"x":1,"y":-3.2,"z":-1.5},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":14,"y":28,"z":-56},"Bip001_L_Forearm":{"x":0,"y":18,"z":-44},"Bip001_L_Hand":{"x":-26,"y":-34,"z":20}}
- **Peak Finger Curls:** {"right":{"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82},"left":{"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82}}

#### without (signs/without.json)
- **Gloss:** WITHOUT | **Hand:** both | **Duration:** 1100 ms
- **Notes:** Two-handed outward separation from center with slight negative headshake denoting privative WITHOUT.
- **Peak Rotations (Primary Stroke @ 616 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":24,"y":32.5,"z":-72},"Bip001_R_Forearm":{"x":0,"y":-27,"z":-68},"Bip001_R_Hand":{"x":-70,"y":82,"z":-61},"Bip001_Head":{"x":0,"y":5.6,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":24,"y":-29,"z":-72},"Bip001_L_Forearm":{"x":0,"y":26,"z":-74},"Bip001_L_Hand":{"x":-68,"y":-82.5,"z":59}}
- **Peak Finger Curls:** {"right":{"thumb":78,"index":86,"middle":86,"ring":86,"pinky":86},"left":{"thumb":78,"index":86,"middle":86,"ring":86,"pinky":86}}

#### habit (signs/habit.json)
- **Gloss:** HABIT | **Hand:** both | **Duration:** 950 ms
- **Notes:** Technical avatar approximation (ISL). Linguistic validation is not claimed.
- **Peak Rotations (Hold/Follow HABIT @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":27,"y":-12,"z":-60},"Bip001_R_Forearm":{"x":0,"y":-22,"z":-81},"Bip001_R_Hand":{"x":-16,"y":20,"z":-8},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":10,"y":18,"z":-45},"Bip001_L_Forearm":{"x":0,"y":22,"z":-60},"Bip001_L_Hand":{"x":8,"y":-12,"z":8}}
- **Peak Finger Curls:** {"right":{"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82},"left":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}}

#### schedule (signs/schedule.json)
- **Gloss:** SCHEDULE | **Hand:** both | **Duration:** 1150 ms
- **Notes:** Technical avatar approximation (ISL). Linguistic validation is not claimed.
- **Peak Rotations (Hold/Follow SCHEDULE @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":9,"z":-3},"Bip001_R_UpperArm":{"x":26,"y":-9,"z":-55},"Bip001_R_Forearm":{"x":0,"y":-15,"z":-70},"Bip001_R_Hand":{"x":-13,"y":15,"z":-8},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":15,"y":17,"z":-51},"Bip001_L_Forearm":{"x":0,"y":31,"z":-69},"Bip001_L_Hand":{"x":8,"y":-17,"z":8}}
- **Peak Finger Curls:** {"right":{"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82},"left":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}}

#### school (signs/school.json)
- **Gloss:** SCHOOL | **Hand:** both | **Duration:** 1120 ms
- **Notes:** Symmetric gentle palm taps in front of body for SCHOOL.
- **Peak Rotations (Primary Stroke @ 627 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":12,"y":-8,"z":-54},"Bip001_R_Forearm":{"x":0,"y":-34,"z":-66},"Bip001_R_Hand":{"x":-16,"y":20,"z":-14},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":12,"y":8,"z":-54},"Bip001_L_Forearm":{"x":0,"y":34,"z":-66},"Bip001_L_Hand":{"x":-14,"y":-18,"z":12}}
- **Peak Finger Curls:** {"right":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4},"left":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}}

#### open (signs/open.json)
- **Gloss:** OPEN | **Hand:** both | **Duration:** 1100 ms
- **Notes:** Paired flat palms parting symmetrically outward for OPEN.
- **Peak Rotations (Primary Stroke @ 616 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":12,"y":-34,"z":-52},"Bip001_R_Forearm":{"x":0,"y":-16,"z":-42},"Bip001_R_Hand":{"x":-28,"y":33.5,"z":-22},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":12,"y":34,"z":-52},"Bip001_L_Forearm":{"x":0,"y":16,"z":-42},"Bip001_L_Hand":{"x":-26,"y":-32.7,"z":20}}
- **Peak Finger Curls:** {"right":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4},"left":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}}

#### silence (signs/silence.json)
- **Gloss:** SILENCE | **Hand:** right | **Duration:** 1200 ms
- **Notes:** ISLRTC #S-118. Index to closed lips, followed by dual open palms pressing downward.
- **Peak Rotations (SILENCE_Stroke @ 600 ms):** {"Bip001_R_UpperArm":{"x":18,"y":-14,"z":-76},"Bip001_R_Forearm":{"x":0,"y":-44,"z":-84},"Bip001_R_Hand":{"x":-8,"y":18,"z":-12}}
- **Peak Finger Curls:** {"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82}

#### child (signs/child.json)
- **Gloss:** CHILD | **Hand:** right | **Duration:** 1000 ms
- **Notes:** Technical avatar approximation (ISL). Linguistic validation is not claimed.
- **Peak Rotations (Hold/Follow CHILD @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":6,"z":-3},"Bip001_R_UpperArm":{"x":10,"y":-22,"z":-32},"Bip001_R_Forearm":{"x":0,"y":-16,"z":-34},"Bip001_R_Hand":{"x":-30,"y":10,"z":-14}}
- **Peak Finger Curls:** {"thumb":28,"index":0,"middle":0,"ring":0,"pinky":0}

#### life (signs/life.json)
- **Gloss:** LIFE | **Hand:** right | **Duration:** 1150 ms
- **Notes:** H46 distinct trajectory: bilateral upward torso/chest-to-shoulder lift.
- **Peak Rotations (Articulation Peak @ 575 ms):** {"Bip001_R_UpperArm":{"x":16,"y":-16,"z":-62},"Bip001_R_Forearm":{"x":0,"y":-24,"z":-68},"Bip001_R_Hand":{"x":-10,"y":-8,"z":8},"Bip001_L_UpperArm":{"x":16,"y":16,"z":-62},"Bip001_L_Forearm":{"x":0,"y":24,"z":-68},"Bip001_L_Hand":{"x":-10,"y":8,"z":-8}}
- **Peak Finger Curls:** {"right":{"thumb":0,"index":0,"middle":82,"ring":82,"pinky":82},"left":{"thumb":0,"index":0,"middle":82,"ring":82,"pinky":82}}

#### apartment (signs/apartment.json)
- **Gloss:** APARTMENT | **Hand:** both | **Duration:** 1100 ms
- **Notes:** Technical avatar approximation (ISL). Linguistic validation is not claimed.
- **Peak Rotations (Hold/Follow APARTMENT @ 650 ms):** {"Bip001_R_Clavicle":{"x":0,"y":8,"z":-3},"Bip001_R_UpperArm":{"x":14,"y":-22,"z":-62},"Bip001_R_Forearm":{"x":0,"y":-18,"z":-52},"Bip001_R_Hand":{"x":-16,"y":-45.5,"z":8.5},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":14,"y":22,"z":-62},"Bip001_L_Forearm":{"x":0,"y":18,"z":-52},"Bip001_L_Hand":{"x":-16,"y":45.5,"z":-8.5}}
- **Peak Finger Curls:** {"right":{"thumb":16,"index":0,"middle":0,"ring":0,"pinky":0},"left":{"thumb":16,"index":0,"middle":0,"ring":0,"pinky":0}}

#### trip (signs/trip.json)
- **Gloss:** TRIP | **Hand:** right | **Duration:** 1150 ms
- **Notes:** ISLRTC Travel Vocabulary. Dominant bent V-hand arcs forward from chest/shoulder and returns cleanly to represent a short round-trip excursion.
- **Peak Rotations (Outward_Arc @ 620 ms):** {"Bip001_R_UpperArm":{"x":18,"y":-26,"z":-62},"Bip001_R_Forearm":{"x":0,"y":-12,"z":-34},"Bip001_R_Hand":{"x":-20,"y":26,"z":-18}}
- **Peak Finger Curls:** {"thumb":84,"index":0,"middle":0,"ring":84,"pinky":84}

#### holiday (signs/holiday.json)
- **Gloss:** HOLIDAY | **Hand:** both | **Duration:** 1200 ms
- **Notes:** ISLRTC Everyday Vocabulary. Both open-5 hands with thumbs near upper chest flutter outward in relaxed celebration.
- **Peak Rotations (Flutter_Out @ 650 ms):** {"Bip001_R_UpperArm":{"x":16,"y":-28,"z":-62},"Bip001_R_Forearm":{"x":0,"y":-24,"z":-60},"Bip001_R_Hand":{"x":-16,"y":22,"z":-20},"Bip001_L_UpperArm":{"x":16,"y":28,"z":-62},"Bip001_L_Forearm":{"x":0,"y":24,"z":-60},"Bip001_L_Hand":{"x":-16,"y":-22,"z":20}}
- **Peak Finger Curls:** {"right":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4},"left":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}}

#### bus (signs/bus.json)
- **Gloss:** BUS | **Hand:** both | **Duration:** 1200 ms
- **Notes:** ISLRTC Transport Vocabulary. Both closed S-fists grip a large horizontal bus steering wheel and turn smoothly side-to-side.
- **Peak Rotations (Wheel_Right @ 650 ms):** {"Bip001_R_UpperArm":{"x":10,"y":-22,"z":-46},"Bip001_R_Forearm":{"x":0,"y":-18,"z":-56},"Bip001_R_Hand":{"x":-14,"y":12,"z":-22},"Bip001_L_UpperArm":{"x":14,"y":22,"z":-56},"Bip001_L_Forearm":{"x":0,"y":18,"z":-48},"Bip001_L_Hand":{"x":-14,"y":-12,"z":22}}
- **Peak Finger Curls:** {"right":{"thumb":78,"index":86,"middle":86,"ring":86,"pinky":86},"left":{"thumb":78,"index":86,"middle":86,"ring":86,"pinky":86}}

#### camping (signs/camping.json)
- **Gloss:** CAMPING | **Hand:** both | **Duration:** 1180 ms
- **Notes:** ISLRTC Outdoor Vocabulary. Both flat-B palms angle inward at fingertips to form a peaked tent silhouette in front of chest.
- **Peak Rotations (Peak_Hold @ 680 ms):** {"Bip001_R_UpperArm":{"x":16,"y":-10,"z":-62},"Bip001_R_Forearm":{"x":0,"y":-34,"z":-68},"Bip001_R_Hand":{"x":-22,"y":28,"z":-30},"Bip001_L_UpperArm":{"x":16,"y":10,"z":-62},"Bip001_L_Forearm":{"x":0,"y":34,"z":-68},"Bip001_L_Hand":{"x":-22,"y":-28,"z":30}}
- **Peak Finger Curls:** {"right":{"thumb":18,"index":0,"middle":0,"ring":0,"pinky":0},"left":{"thumb":18,"index":0,"middle":0,"ring":0,"pinky":0}}

#### noun (signs/noun.json)
- **Gloss:** NOUN | **Hand:** both | **Duration:** 1100 ms
- **Notes:** ISLRTC Academic/Grammar Vocabulary. Both two-finger (U/H) hands tap gently together at upper chest.
- **Peak Rotations (Tap_Meet @ 600 ms):** {"Bip001_R_UpperArm":{"x":14,"y":-8,"z":-56},"Bip001_R_Forearm":{"x":0,"y":-36,"z":-70},"Bip001_R_Hand":{"x":12,"y":18,"z":-22},"Bip001_L_UpperArm":{"x":12,"y":8,"z":-52},"Bip001_L_Forearm":{"x":0,"y":36,"z":-64},"Bip001_L_Hand":{"x":12,"y":-18,"z":22}}
- **Peak Finger Curls:** {"right":{"thumb":84,"index":0,"middle":0,"ring":84,"pinky":84},"left":{"thumb":84,"index":0,"middle":0,"ring":84,"pinky":84}}

#### phrase (signs/phrase.json)
- **Gloss:** PHRASE | **Hand:** both | **Duration:** 1150 ms
- **Notes:** ISLRTC Academic Vocabulary. Dominant curved C-hand sweeps along open non-dominant palm to denote a multi-word phrase.
- **Peak Rotations (Sweep_Across @ 650 ms):** {"Bip001_R_UpperArm":{"x":14,"y":-8,"z":-54},"Bip001_R_Forearm":{"x":0,"y":-38,"z":-54},"Bip001_R_Hand":{"x":-16,"y":24,"z":-18},"Bip001_L_UpperArm":{"x":10,"y":12,"z":-44},"Bip001_L_Forearm":{"x":0,"y":32,"z":-60},"Bip001_L_Hand":{"x":18,"y":-14,"z":12}}
- **Peak Finger Curls:** {"right":{"thumb":42,"index":54,"middle":54,"ring":54,"pinky":54},"left":{"thumb":18,"index":0,"middle":0,"ring":0,"pinky":0}}

#### compare (signs/compare.json)
- **Gloss:** COMPARE | **Hand:** both | **Duration:** 1200 ms
- **Notes:** ISLRTC Academic Vocabulary. Both flat-B palms face inward and alternate gently forward and backward like weighing two options.
- **Peak Rotations (Left_Forward @ 650 ms):** {"Bip001_R_UpperArm":{"x":10,"y":-18,"z":-46},"Bip001_R_Forearm":{"x":0,"y":-24,"z":-64},"Bip001_R_Hand":{"x":14,"y":12,"z":-18},"Bip001_L_UpperArm":{"x":14,"y":18,"z":-54},"Bip001_L_Forearm":{"x":0,"y":18,"z":-42},"Bip001_L_Hand":{"x":14,"y":-12,"z":18}}
- **Peak Finger Curls:** {"right":{"thumb":18,"index":0,"middle":0,"ring":0,"pinky":0},"left":{"thumb":18,"index":0,"middle":0,"ring":0,"pinky":0}}

#### one (signs/one.json)
- **Gloss:** ONE | **Hand:** right | **Duration:** 1100 ms
- **Notes:** Dominant hand forms a clear upward index finger (numeral 1), palm facing forward toward conversational partner, remaining fingers curled into a fist.
- **Peak Rotations (Hold Numeral One Upward @ 600 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-3},"Bip001_R_UpperArm":{"x":12,"y":0,"z":-65},"Bip001_R_Forearm":{"x":0,"y":-10,"z":-70},"Bip001_R_Hand":{"x":-20,"y":20,"z":-12},"Bip001_Head":{"x":1,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":87,"index":0,"middle":80,"ring":80,"pinky":80}

#### two (signs/two.json)
- **Gloss:** TWO | **Hand:** right | **Duration:** 850 ms
- **Notes:** H46 distinct trajectory: clear 2-finger V-handshape held forward.
- **Peak Rotations (Articulation Peak @ 425 ms):** {"Bip001_R_UpperArm":{"x":24,"y":-2,"z":-58},"Bip001_R_Forearm":{"x":0,"y":-2,"z":-84},"Bip001_R_Hand":{"x":6,"y":0,"z":16}}
- **Peak Finger Curls:** {"thumb":16,"index":12,"middle":14,"ring":18,"pinky":20}

#### three (signs/three.json)
- **Gloss:** THREE | **Hand:** right | **Duration:** 850 ms
- **Notes:** H46 distinct trajectory: clear 3-finger numeral held slightly wider.
- **Peak Rotations (Articulation Peak @ 425 ms):** {"Bip001_R_UpperArm":{"x":26,"y":-4,"z":-70},"Bip001_R_Forearm":{"x":0,"y":-16,"z":-102},"Bip001_R_Hand":{"x":-10,"y":18,"z":-8}}
- **Peak Finger Curls:** {"thumb":16,"index":12,"middle":14,"ring":18,"pinky":20}

#### four (signs/four.json)
- **Gloss:** FOUR | **Hand:** right | **Duration:** 850 ms
- **Notes:** Technical avatar approximation for ISL numeral 4: index, middle, ring, pinky extended upright; thumb tucked.
- **Peak Rotations (Hold Four @ 580 ms):** {"Bip001_R_UpperArm":{"x":12,"y":-16,"z":-52},"Bip001_R_Forearm":{"x":0,"y":-30,"z":-76},"Bip001_R_Hand":{"x":-6,"y":16,"z":-8}}
- **Peak Finger Curls:** {"thumb":85,"index":0,"middle":0,"ring":0,"pinky":0}

#### five (signs/five.json)
- **Gloss:** FIVE | **Hand:** right | **Duration:** 1100 ms
- **Notes:** ISLRTC 10,000 Dictionary. Dominant hand forms an open 5-handshape (all fingers and thumb extended apart, palm facing outward/forward), presented clearly in front of chest.
- **Peak Rotations (Hold Numeral 5 @ 750 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":4,"y":-5,"z":-40},"Bip001_R_Forearm":{"x":0,"y":-20,"z":-65},"Bip001_R_Hand":{"x":-5,"y":10,"z":-5},"Bip001_Head":{"x":0,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":8,"index":8,"middle":10,"ring":12,"pinky":14}

#### six (signs/six.json)
- **Gloss:** SIX | **Hand:** both | **Duration:** 900 ms
- **Notes:** H46 distinct trajectory: ISL 6 numeral handshape held at shoulder-front.
- **Peak Rotations (Articulation Peak @ 450 ms):** {"Bip001_R_UpperArm":{"x":12,"y":-18,"z":-56},"Bip001_R_Forearm":{"x":0,"y":-24,"z":-64},"Bip001_R_Hand":{"x":-10,"y":12,"z":-16},"Bip001_L_UpperArm":{"x":12,"y":18,"z":-56},"Bip001_L_Forearm":{"x":0,"y":24,"z":-64},"Bip001_L_Hand":{"x":-10,"y":-12,"z":16}}
- **Peak Finger Curls:** {"right":{"thumb":86,"index":0,"middle":82,"ring":82,"pinky":82},"left":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}}

#### seven (signs/seven.json)
- **Gloss:** SEVEN | **Hand:** both | **Duration:** 900 ms
- **Notes:** H46 distinct trajectory: ISL 7 numeral handshape held clearly with wrist tilt.
- **Peak Rotations (Articulation Peak @ 450 ms):** {"Bip001_R_UpperArm":{"x":14,"y":-20,"z":-58},"Bip001_R_Forearm":{"x":0,"y":-22,"z":-62},"Bip001_R_Hand":{"x":-8,"y":14,"z":-14},"Bip001_L_UpperArm":{"x":14,"y":20,"z":-58},"Bip001_L_Forearm":{"x":0,"y":22,"z":-62},"Bip001_L_Hand":{"x":-8,"y":-14,"z":14}}
- **Peak Finger Curls:** {"right":{"thumb":84,"index":0,"middle":0,"ring":84,"pinky":84},"left":{"thumb":4,"index":4,"middle":4,"ring":4,"pinky":4}}

#### eight (signs/eight.json)
- **Gloss:** EIGHT | **Hand:** both | **Duration:** 1020 ms
- **Notes:** Five + three two-handed digital display for EIGHT (5+3).
- **Peak Rotations (Primary Stroke @ 571 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":22,"y":-0.5,"z":-72},"Bip001_R_Forearm":{"x":0,"y":-5,"z":-42},"Bip001_R_Hand":{"x":-30,"y":25,"z":-22},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":19.6,"y":18,"z":-66.6},"Bip001_L_Forearm":{"x":0,"y":18,"z":-50},"Bip001_L_Hand":{"x":-24,"y":-23.5,"z":18}}
- **Peak Finger Curls:** {"thumb":94.3,"index":0,"middle":0,"ring":0,"pinky":85}

#### nine (signs/nine.json)
- **Gloss:** NINE | **Hand:** both | **Duration:** 1040 ms
- **Notes:** Five + four two-handed digital display for NINE (5+4).
- **Peak Rotations (Primary Stroke @ 582 ms):** {"Bip001_R_Clavicle":{"x":0,"y":4,"z":-2},"Bip001_R_UpperArm":{"x":22,"y":0.8,"z":-72},"Bip001_R_Forearm":{"x":0,"y":-6.5,"z":-42},"Bip001_R_Hand":{"x":-30,"y":27.5,"z":-22},"Bip001_Head":{"x":0,"y":0,"z":0},"Bip001_L_Clavicle":{"x":0,"y":-4,"z":2},"Bip001_L_UpperArm":{"x":19.6,"y":6,"z":-66.6},"Bip001_L_Forearm":{"x":0,"y":6,"z":-50},"Bip001_L_Hand":{"x":-24,"y":-24.7,"z":18}}
- **Peak Finger Curls:** {"thumb":75,"index":0,"middle":0,"ring":0,"pinky":0}

#### ten (signs/ten.json)
- **Gloss:** TEN | **Hand:** right | **Duration:** 1200 ms
- **Notes:** ISLRTC 10,000 Dictionary. Right hand holds upright A-hand with thumb extended, gently oscillating side to side representing numeral 10.
- **Peak Rotations (Articulation_650ms @ 650 ms):** {"Bip001_R_UpperArm":{"x":18,"y":-14.6,"z":-55.4},"Bip001_R_Forearm":{"x":0,"y":-27.5,"z":-67.2},"Bip001_R_Hand":{"x":14.3,"y":-5.7,"z":0},"Bip001_Head":{"x":1.7,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":0,"index":72,"middle":72,"ring":72,"pinky":72}

#### thank_you (signs/thank_you.json)
- **Gloss:** THANK_YOU | **Hand:** right | **Duration:** 1100 ms
- **Notes:** Cross-sign-language fallback (ASL): flat B-hand fingertips start near chin/mouth and extend smoothly forward toward addressee.
- **Peak Rotations (Extend Forward Thank You (ASL) @ 760 ms):** {"Bip001_R_Clavicle":{"x":0,"y":5,"z":-2},"Bip001_R_UpperArm":{"x":8,"y":8,"z":-48},"Bip001_R_Forearm":{"x":0,"y":-12,"z":-46},"Bip001_R_Hand":{"x":-8,"y":10,"z":-4},"Bip001_Head":{"x":8,"y":0,"z":0}}
- **Peak Finger Curls:** {"thumb":10,"index":0,"middle":0,"ring":0,"pinky":0}

