/* =====================================================================
   HORDA DEFENSE 3D — js/Engine.js
   Núcleo gráfico e de entrada:
   - Engine:           renderer, cena, luzes, sombras, loop e resize
   - CameraController: câmera inclinada com pan, zoom, órbita (menu) e tremor
   - InputManager:     toque (tap), arrastar 1 dedo (pan) e pinça (zoom)
   ===================================================================== */

import * as THREE from 'three';
import { QUALITY, CAMERA } from './config.js';

/* =====================================================================
   CameraController
   ===================================================================== */
export class CameraController {
  constructor(camera) {
    this.camera = camera;
    this.home = new THREE.Vector3(-1.5, 0, -0.5); // centro do mapa atual
    this.target = this.home.clone();
    this.goal = this.target.clone();
    this.dist = CAMERA.startDist;
    this.goalDist = this.dist;
    this.yaw = 0;
    this.orbit = false;          // true no menu principal: gira lentamente
    this.shakeAmount = 0;
    this._offset = new THREE.Vector3();
    this._k = Math.tan((CAMERA.fov * Math.PI) / 360) * 2;
  }

  /** Arrastar: move o alvo da câmera no plano do chão. */
  pan(dxPx, dyPx, viewportH) {
    if (this.orbit) return;
    const worldPerPx = (this._k * this.dist) / viewportH;
    this.goal.x -= dxPx * worldPerPx;
    this.goal.z -= (dyPx * worldPerPx) / Math.sin(CAMERA.pitch);
    this._clamp();
  }

  /** Pinça: ratio > 1 afasta, < 1 aproxima. */
  zoom(ratio) {
    if (this.orbit) return;
    this.goalDist = THREE.MathUtils.clamp(this.goalDist * ratio, CAMERA.minDist, CAMERA.maxDist);
  }

  focus(x, z) {
    this.goal.set(x, 0, z);
    this._clamp();
  }

  /** Define o centro do mapa (usado ao iniciar partida e no menu). */
  setHome(x, z) {
    this.home.set(x, 0, z);
    this.goal.copy(this.home);
    this._clamp();
  }

  setOrbit(on) {
    this.orbit = on;
    this.goal.copy(this.home);
    if (on) {
      this.goalDist = 40;
    } else {
      this.yaw = 0;
      this.goalDist = CAMERA.startDist;
      this._clamp();
    }
  }

  shake(amount) {
    this.shakeAmount = Math.min(1.2, this.shakeAmount + amount);
  }

  _clamp() {
    const b = CAMERA.bounds;
    this.goal.x = THREE.MathUtils.clamp(this.goal.x, b.minX, b.maxX);
    this.goal.z = THREE.MathUtils.clamp(this.goal.z, b.minZ, b.maxZ);
  }

  update(dt) {
    const t = 1 - Math.exp(-10 * dt);
    if (this.orbit) {
      this.yaw += dt * 0.06;
    } else {
      // volta suavemente ao ângulo de jogo
      this.yaw += (0 - this.yaw) * t;
    }
    this.target.lerp(this.goal, t);
    this.dist += (this.goalDist - this.dist) * t;

    const horiz = this.dist * Math.cos(CAMERA.pitch);
    this._offset.set(Math.sin(this.yaw) * horiz, this.dist * Math.sin(CAMERA.pitch), Math.cos(this.yaw) * horiz);
    this.camera.position.copy(this.target).add(this._offset);

    if (this.shakeAmount > 0.001) {
      const s = this.shakeAmount * 0.5;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.shakeAmount *= Math.exp(-8 * dt);
    }
    this.camera.lookAt(this.target);
  }
}

/* =====================================================================
   InputManager — Pointer Events (funciona com toque no iOS e mouse no PC)
   ===================================================================== */
export class InputManager {
  constructor(element, engine) {
    this.el = element;
    this.engine = engine;
    this.enabled = true;
    this.pointers = new Map();
    this.tapCandidate = false;
    this.dragging = false;
    this.pinchDist = 0;
    this.pinchMid = { x: 0, y: 0 };

    /** Callbacks definidos pelo jogo */
    this.onTap = null;        // (clientX, clientY)
    this.onPan = null;        // (dx, dy) em pixels
    this.onPinch = null;      // (ratio)

    const opts = { passive: false };
    element.addEventListener('pointerdown', (e) => this._down(e), opts);
    element.addEventListener('pointermove', (e) => this._move(e), opts);
    element.addEventListener('pointerup', (e) => this._up(e), opts);
    element.addEventListener('pointercancel', (e) => this._cancel(e), opts);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    // Roda do mouse = zoom (útil para testar no computador)
    element.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.enabled && this.onPinch) this.onPinch(e.deltaY > 0 ? 1.1 : 0.9);
    }, opts);
  }

  _down(e) {
    e.preventDefault();
    try { this.el.setPointerCapture(e.pointerId); } catch (_) { /* ignora */ }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    if (this.pointers.size === 1) {
      this.tapCandidate = true;
      this.dragging = false;
    } else if (this.pointers.size === 2) {
      this.tapCandidate = false;
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }

  _move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (!this.enabled) return;

    if (this.pointers.size === 1) {
      if (!this.dragging && Math.hypot(p.x - p.sx, p.y - p.sy) > CAMERA.tapThreshold) {
        this.dragging = true;
        this.tapCandidate = false;
      }
      if (this.dragging && this.onPan) this.onPan(dx, dy);
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.onPinch) this.onPinch(this.pinchDist / d);
      if (this.onPan) this.onPan(mid.x - this.pinchMid.x, mid.y - this.pinchMid.y);
      this.pinchDist = d;
      this.pinchMid = mid;
    }
  }

  _up(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const wasTap = this.tapCandidate && this.pointers.size === 1 && performance.now() - p.t < 550;
    this.pointers.delete(e.pointerId);
    if (wasTap && this.enabled && this.onTap) this.onTap(e.clientX, e.clientY);
    if (this.pointers.size === 1) {
      // terminou a pinça: o dedo restante continua arrastando sem "pular"
      const rest = [...this.pointers.values()][0];
      rest.sx = rest.x; rest.sy = rest.y;
      this.dragging = true;
    }
    if (this.pointers.size === 0) {
      this.tapCandidate = false;
      this.dragging = false;
    }
  }

  _cancel(e) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) { this.tapCandidate = false; this.dragging = false; }
  }
}

/* =====================================================================
   Engine
   ===================================================================== */
export class Engine {
  constructor(container, quality = 'medium') {
    this.container = container;
    this.quality = QUALITY[quality] ? quality : 'medium';
    const q = QUALITY[this.quality];

    this.renderer = new THREE.WebGLRenderer({
      antialias: q.antialias,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    // Cena
    this.scene = new THREE.Scene();
    const sky = new THREE.Color(0x9fd3f0);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 70, 150);

    // Câmera
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, window.innerWidth / window.innerHeight, 0.5, 300);
    this.camCtrl = new CameraController(this.camera);

    // Luzes: hemisférica (ambiente) + sol direcional com sombra
    this.hemi = new THREE.HemisphereLight(0xe3f3ff, 0x4a6b3a, 1.7);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    this.sun.position.set(-18, 40, 20);
    this.sun.castShadow = q.shadows;
    const sc = this.sun.shadow.camera;
    sc.left = -38; sc.right = 38; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 110;
    this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    // Entrada
    this.input = new InputManager(this.renderer.domElement, this);
    this.input.onPan = (dx, dy) => this.camCtrl.pan(dx, dy, this.height);
    this.input.onPinch = (r) => this.camCtrl.zoom(r);

    // Loop
    this.updaters = new Set();
    this._last = 0;
    this._fpsFrames = 0;
    this._fpsTime = 0;
    this.fps = 60;
    this.onFps = null;

    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', () => setTimeout(this.resize, 250));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', this.resize);
    this.resize();
  }

  get width() { return window.innerWidth; }
  get height() { return window.innerHeight; }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Em telas largas (paisagem) amplia levemente o campo de visão vertical
    this.camera.fov = w / h > 1.9 ? CAMERA.fov : CAMERA.fov + 6;
    this.camera.updateProjectionMatrix();
  }

  /** Troca a qualidade gráfica (anti-aliasing só muda ao recarregar). */
  setQuality(quality) {
    if (!QUALITY[quality]) return;
    this.quality = quality;
    const q = QUALITY[quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.sun.castShadow = q.shadows;
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }

  /** Registra uma função update(dt) chamada a cada quadro. Retorna função para remover. */
  addUpdater(fn) {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  start() {
    this._last = performance.now();
    this.renderer.setAnimationLoop((now) => this._tick(now));
  }

  stop() {
    this.renderer.setAnimationLoop(null);
  }

  _tick(now) {
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.05); // evita "saltos" após travadas/segundo plano

    for (const fn of this.updaters) fn(dt);
    this.camCtrl.update(dt);
    this.renderer.render(this.scene, this.camera);

    this._fpsFrames++;
    this._fpsTime += dt;
    if (this._fpsTime >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsTime);
      this._fpsFrames = 0;
      this._fpsTime = 0;
      if (this.onFps) this.onFps(this.fps);
    }
  }

  _setNdc(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this._raycaster.setFromCamera(this._ndc, this.camera);
  }

  /** Raycast nos objetos indicados (retorna lista de interseções). */
  raycast(clientX, clientY, objects, recursive = true) {
    this._setNdc(clientX, clientY);
    return this._raycaster.intersectObjects(objects, recursive);
  }

  /** Ponto do chão (y=0) sob a tela, ou null. */
  groundPoint(clientX, clientY, out = new THREE.Vector3()) {
    this._setNdc(clientX, clientY);
    return this._raycaster.ray.intersectPlane(this._groundPlane, out);
  }
}
