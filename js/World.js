/* =====================================================================
   HORDA DEFENSE 3D — js/World.js
   - Pool:    Object Pooling genérico
   - Path:    trilha (polilinha) que os monstros percorrem
   - World:   carrega um mapa (js/Maps.js): céu, terreno, trilha, portal,
              postes de luz, lagos/lava, slots, decoração, nuvens e partículas
   - Effects: explosões, faíscas, clarões e anéis (tudo com pool)
   ===================================================================== */

import * as THREE from 'three';
import { PATH_WIDTH, PAD, QUALITY } from './config.js';
import { getMap } from './Maps.js';
import { mergeParts, makePortal, DECOR, cloudGeo, lanternGeo, PROJECTILE_GEO, glowMat } from './Models.js';

/* =====================================================================
   Pool
   ===================================================================== */
export class Pool {
  constructor(factory, prewarm = 0) {
    this.factory = factory;
    this.free = [];
    for (let i = 0; i < prewarm; i++) this.free.push(factory());
  }
  get() { return this.free.pop() || this.factory(); }
  release(obj) { this.free.push(obj); }
}

/** Gerador pseudo-aleatório com semente (o mapa sai sempre igual). */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* =====================================================================
   Path
   ===================================================================== */
export class Path {
  constructor(points) {
    this.points = points.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.segments = [];
    let acc = 0;
    for (let i = 0; i < this.points.length - 1; i++) {
      const a = this.points[i], b = this.points[i + 1];
      const len = a.distanceTo(b);
      const dir = b.clone().sub(a).normalize();
      this.segments.push({ a, b, len, dir, start: acc });
      acc += len;
    }
    this.length = acc;
  }

  get start() { return this.points[0]; }
  get end() { return this.points[this.points.length - 1]; }
  get startDir() { return this.segments[0].dir; }
  get endDir() { return this.segments[this.segments.length - 1].dir; }

  /** Posição e direção a uma distância d do início. */
  getPointAt(d, outPos, outDir) {
    d = Math.max(0, Math.min(this.length, d));
    let seg = this.segments[this.segments.length - 1];
    for (let i = 0; i < this.segments.length; i++) {
      const s = this.segments[i];
      if (d <= s.start + s.len) { seg = s; break; }
    }
    const t = (d - seg.start) / seg.len;
    outPos.copy(seg.a).lerp(seg.b, t);
    if (outDir) outDir.copy(seg.dir);
    return outPos;
  }

  /** Menor distância de (x,z) até a trilha. */
  distanceTo(x, z) {
    let best = Infinity;
    for (const s of this.segments) {
      const ax = s.a.x, az = s.a.z;
      const bx = s.b.x - ax, bz = s.b.z - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
      const dx = x - (ax + bx * t), dz = z - (az + bz * t);
      best = Math.min(best, Math.hypot(dx, dz));
    }
    return best;
  }
}

/* =====================================================================
   World
   ===================================================================== */
const PAD_GLOW = 0x1d5fbf;
const _c = new THREE.Color();

export class World {
  constructor(engine, quality = 'medium', mapId = 'forest') {
    this.engine = engine;
    this.scene = engine.scene;
    this.quality = QUALITY[quality] ? quality : 'medium';
    this.time = 0;
    this.group = null;
    this._disposables = [];

    // Elementos que persistem entre mapas
    this.persist = new THREE.Group();
    this.scene.add(this.persist);
    this._buildSky();
    this._buildRangeRing();
    this.load(mapId);
  }

  get basePosition() { return this.path.end; }
  get baseDir() { return this.path.endDir; }

  _track(obj) { this._disposables.push(obj); return obj; }

  /** Carrega (ou troca) o mapa. Só chame fora de uma partida. */
  load(mapId) {
    this.map = getMap(mapId);
    this.mapId = this.map.id;
    if (this.group) {
      this.scene.remove(this.group);
      for (const d of this._disposables) d.dispose();
    }
    this._disposables = [];
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.path = new Path(this.map.path);
    this.pads = [];
    this.padMeshes = [];
    this.selectedPad = null;
    this.highlight = false;
    this.lakes = [];
    this.clouds = [];
    this.rnd = seededRandom(this.map.id.length * 97 + 13);

    // centraliza a câmera no meio da trilha deste mapa
    const xs = this.map.path.map((p) => p[0]), zs = this.map.path.map((p) => p[1]);
    this.engine.camCtrl.setHome((Math.min(...xs) + Math.max(...xs)) / 2 + 0.5, (Math.min(...zs) + Math.max(...zs)) / 2 + 0.8);

    this._applyAtmosphere();
    this._placeLakes();
    this._buildGround();
    this._buildPath();
    this._buildPortal();
    this._buildLakes();
    this._buildPads();
    this._buildLanterns();
    this._buildDecor(QUALITY[this.quality].decor);
    this._buildClouds();
    this._buildParticles(QUALITY[this.quality].particles);
  }

  /* ---------- Céu em degradê (cúpula), neblina e luzes do tema ---------- */
  _buildSky() {
    const geo = new THREE.SphereGeometry(190, 24, 12);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    this.sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.sky.renderOrder = -1;
    this.persist.add(this.sky);
  }

  _applyAtmosphere() {
    const m = this.map;
    const top = new THREE.Color(m.sky.top), bottom = new THREE.Color(m.sky.bottom);
    const pos = this.sky.geometry.attributes.position, col = this.sky.geometry.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, pos.getY(i) / 120 + 0.15));
      _c.copy(bottom).lerp(top, Math.pow(t, 0.7));
      col.setXYZ(i, _c.r, _c.g, _c.b);
    }
    col.needsUpdate = true;
    this.scene.background = new THREE.Color(m.fog.color);
    this.scene.fog = new THREE.Fog(m.fog.color, m.fog.near, m.fog.far);
    const e = this.engine;
    e.hemi.color.setHex(m.light.sky);
    e.hemi.groundColor.setHex(m.light.ground);
    e.hemi.intensity = m.light.hemi;
    e.sun.color.setHex(m.light.sun);
    e.sun.intensity = m.light.sunI;
  }

  /* ---------- Lagos / lava: escolhe lugares livres ---------- */
  _placeLakes() {
    const base = this.path.end, start = this.path.start;
    for (const def of this.map.lakes || []) {
      for (let r = def.r; r >= 2.4 && !def._placed; r -= 0.6) {
        for (let i = 0; i < 300; i++) {
          const x = -27 + this.rnd() * 51;
          const z = -13 + this.rnd() * 25;
          if (this.path.distanceTo(x, z) < r + PATH_WIDTH / 2 + 1.6) continue;
          if (Math.hypot(x - base.x, z - base.z) < r + 5) continue;
          if (Math.hypot(x - start.x, z - start.z) < r + 4) continue;
          if (this.lakes.some((l) => Math.hypot(l.x - x, l.z - z) < l.r + r + 2.5)) continue;
          this.lakes.push({ ...def, x, z, r });
          def._placed = true;
          break;
        }
      }
      delete def._placed;
    }
  }

  _inLake(x, z, margin = 0) {
    return this.lakes.some((l) => Math.hypot(l.x - x, l.z - z) < l.r + margin);
  }

  /* ---------- Terreno com morros low-poly nas bordas ---------- */
  _buildGround() {
    const g = this.map.ground;
    const geo = this._track(new THREE.PlaneGeometry(150, 110, 60, 44));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const rnd = seededRandom(7);
    const colors = new Float32Array(pos.count * 3);
    const cA = new THREE.Color(g.a), cB = new THREE.Color(g.b), cC = new THREE.Color(g.c);
    const cEdge = new THREE.Color(g.edge), cHill = new THREE.Color(g.hill);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const outX = Math.max(0, Math.abs(x) - 34), outZ = Math.max(0, Math.abs(z) - 19);
      const out = Math.hypot(outX, outZ);
      const pd = this.path.distanceTo(x, z);
      let y;
      if (out > 0) {
        y = out * 0.35 + (Math.sin(x * 0.21) + Math.cos(z * 0.27)) * Math.min(out, 6) * 0.35 + rnd() * 0.8;
      } else if (this._inLake(x, z, 0.8)) {
        y = -0.12;
      } else if (pd > PATH_WIDTH + 0.6) {
        y = (rnd() - 0.5) * 0.12;
      } else {
        y = -0.02;
      }
      pos.setY(i, y);

      _c.copy(cA).lerp(rnd() > 0.5 ? cB : cC, rnd() * 0.8);
      if (out > 0) _c.lerp(cHill, Math.min(1, out / 10));
      if (pd < PATH_WIDTH + 1.2) _c.lerp(cEdge, 0.45);
      colors[i * 3] = _c.r; colors[i * 3 + 1] = _c.g; colors[i * 3 + 2] = _c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, this._track(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  /* ---------- Trilha com bordas e pedrinhas ---------- */
  _buildPath() {
    const road = this.map.road;
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
    const parts = [];
    const w = PATH_WIDTH;
    for (const s of this.path.segments) {
      const mid = s.a.clone().add(s.b).multiplyScalar(0.5);
      const ang = Math.atan2(s.dir.x, s.dir.z);
      parts.push({ geo: box, c: road.border, p: [mid.x, 0.02, mid.z], s: [w + 0.5, 0.06, s.len], r: [0, ang, 0] });
      parts.push({ geo: box, c: road.top, p: [mid.x, 0.05, mid.z], s: [w, 0.06, s.len], r: [0, ang, 0] });
    }
    for (const p of this.path.points) {
      parts.push({ geo: cyl, c: road.border, p: [p.x, 0.02, p.z], s: [(w + 0.5) / 2, 0.06, (w + 0.5) / 2], r: [0, 0, 0] });
      parts.push({ geo: cyl, c: road.top, p: [p.x, 0.05, p.z], s: [w / 2, 0.06, w / 2], r: [0, 0, 0] });
    }
    const rnd = seededRandom(11);
    const tp = new THREE.Vector3(), td = new THREE.Vector3();
    for (let d = 1; d < this.path.length; d += 1.5) {
      this.path.getPointAt(d, tp, td);
      const side = rnd() > 0.5 ? 1 : -1;
      const off = (w / 2 + 0.15) * side;
      parts.push({ geo: box, c: road.stones[rnd() > 0.5 ? 0 : 1], p: [tp.x - td.z * off, 0.08, tp.z + td.x * off], s: [0.3, 0.12, 0.25], r: [0, rnd() * 3, 0] });
      // marcas no meio da trilha
      if (rnd() < 0.35) {
        const o2 = (rnd() - 0.5) * w * 0.7;
        parts.push({ geo: box, c: road.border, p: [tp.x - td.z * o2, 0.085, tp.z + td.x * o2], s: [0.18, 0.02, 0.18], r: [0, rnd() * 3, 0] });
      }
    }
    const mesh = new THREE.Mesh(this._track(mergeParts(parts)), this._track(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    mesh.receiveShadow = true;
    this.group.add(mesh);
    box.dispose(); cyl.dispose();
  }

  _buildPortal() {
    this.portal = makePortal();
    const s = this.path.start, d = this.path.startDir;
    this.portal.position.set(s.x - d.x * 0.8, 0, s.z - d.z * 0.8);
    this.portal.rotation.y = Math.atan2(-d.z, d.x);
    this.group.add(this.portal);
    this.portalLight = new THREE.PointLight(0x9b30ff, 8, 10, 2);
    this.portalLight.position.set(s.x + d.x * 0.5, 2, s.z + d.z * 0.5);
    this.group.add(this.portalLight);
  }

  /* ---------- Lagos, gelo e lava ---------- */
  _buildLakes() {
    for (const l of this.lakes) {
      const shore = new THREE.Mesh(this._track(new THREE.CircleGeometry(l.r + 0.7, 20).rotateX(-Math.PI / 2)),
        this._track(new THREE.MeshLambertMaterial({ color: l.shore, flatShading: true })));
      shore.position.set(l.x, 0.03, l.z);
      shore.receiveShadow = true;
      let mat;
      if (l.kind === 'lava') mat = new THREE.MeshBasicMaterial({ color: l.color });
      else if (l.kind === 'ice') mat = new THREE.MeshLambertMaterial({ color: l.color, transparent: true, opacity: 0.92 });
      else mat = new THREE.MeshLambertMaterial({ color: l.color, transparent: true, opacity: 0.82 });
      const surface = new THREE.Mesh(this._track(new THREE.CircleGeometry(l.r, 24).rotateX(-Math.PI / 2)), this._track(mat));
      surface.position.set(l.x, 0.07, l.z);
      surface.receiveShadow = l.kind !== 'lava';
      this.group.add(shore, surface);
      l.surface = surface;
      l.baseColor = new THREE.Color(l.color);
      if (l.kind === 'lava') {
        const light = new THREE.PointLight(l.color, 10, l.r * 3.5, 2);
        light.position.set(l.x, 1.5, l.z);
        this.group.add(light);
        l.light = light;
      }
    }
  }

  /* ---------- Slots de construção gerados ao longo da trilha ---------- */
  _buildPads() {
    const geo = this._track(new THREE.CylinderGeometry(1.05, 1.2, 0.3, 6));
    const topGeo = this._track(new THREE.CylinderGeometry(0.75, 0.75, 0.04, 6));
    const p = new THREE.Vector3(), dir = new THREE.Vector3();
    const base = this.path.end, start = this.path.start;
    for (let d = 3; d < this.path.length - 4 && this.pads.length < PAD.max; d += PAD.spacing) {
      this.path.getPointAt(d, p, dir);
      for (const side of [1, -1]) {
        const x = p.x - dir.z * PAD.offset * side;
        const z = p.z + dir.x * PAD.offset * side;
        if (this.path.distanceTo(x, z) < PAD.minPathDist) continue;
        if (Math.abs(x) > 29 || Math.abs(z) > 15) continue;
        if (Math.hypot(x - base.x, z - base.z) < 4.8) continue;
        if (Math.hypot(x - start.x, z - start.z) < 3.5) continue;
        if (this._inLake(x, z, 1.5)) continue;
        if (this.pads.some((q) => Math.hypot(q.position.x - x, q.position.z - z) < PAD.minGap)) continue;

        const mat = this._track(new THREE.MeshLambertMaterial({ color: this.map.pad, flatShading: true }));
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, 0.15, z);
        m.receiveShadow = true;
        const top = new THREE.Mesh(topGeo, this._track(new THREE.MeshBasicMaterial({ color: 0x8fa4c8, transparent: true, opacity: 0.45 })));
        top.position.y = 0.17;
        m.add(top);
        const pad = { index: this.pads.length, position: new THREE.Vector3(x, 0.3, z), mesh: m, top, bot: null };
        m.userData.pad = pad;
        this.pads.push(pad);
        this.padMeshes.push(m);
        this.group.add(m);
      }
    }
  }

  /* ---------- Postes de luz na beira da trilha ---------- */
  _buildLanterns() {
    const { post, glow } = lanternGeo(this.map.lantern.post, this.map.lantern.glow);
    const spots = [];
    const p = new THREE.Vector3(), d = new THREE.Vector3();
    let side = 1;
    for (let s = 6; s < this.path.length - 3; s += 9) {
      this.path.getPointAt(s, p, d);
      const off = PATH_WIDTH / 2 + 0.55;
      const x = p.x - d.z * off * side, z = p.z + d.x * off * side;
      side *= -1;
      if (this.pads.some((q) => Math.hypot(q.position.x - x, q.position.z - z) < 1.7)) continue;
      if (this.path.distanceTo(x, z) < PATH_WIDTH / 2 + 0.3) continue;
      spots.push([x, z]);
    }
    const posts = this._track(new THREE.InstancedMesh(post, this._track(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), spots.length));
    const glows = this._track(new THREE.InstancedMesh(glow, glowMat(this.map.lantern.glow), spots.length));
    posts.castShadow = this.engine.renderer.shadowMap.enabled;
    const m = new THREE.Matrix4();
    spots.forEach(([x, z], i) => {
      m.makeTranslation(x, 0, z);
      posts.setMatrixAt(i, m);
      glows.setMatrixAt(i, m);
    });
    posts.computeBoundingSphere(); glows.computeBoundingSphere();
    this.group.add(posts, glows);
    this.lanternSpots = spots;
  }

  /* ---------- Decoração com InstancedMesh (1 draw call por tipo) ---------- */
  _buildDecor(amount) {
    const rnd = seededRandom(42 + this.map.id.length);
    const kinds = this.map.decor.map(([type, w]) => ({ geo: DECOR[type](), n: Math.round(amount * w), sMin: 0.8, sMax: 1.45, big: true }));
    kinds.push({ geo: DECOR[this.map.grass](), n: amount, sMin: 0.8, sMax: 1.6, big: false });
    const mat = this._track(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    const base = this.path.end, start = this.path.start;
    for (const k of kinds) {
      const inst = this._track(new THREE.InstancedMesh(k.geo, mat, Math.max(1, k.n)));
      inst.castShadow = k.big && this.engine.renderer.shadowMap.enabled;
      let placed = 0, tries = 0;
      while (placed < k.n && tries < k.n * 40) {
        tries++;
        const x = (rnd() - 0.5) * (k.big ? 86 : 64);
        const z = (rnd() - 0.5) * (k.big ? 52 : 36);
        if (this.path.distanceTo(x, z) < PATH_WIDTH / 2 + (k.big ? 2.2 : 0.6)) continue;
        if (this.pads.some((p) => Math.hypot(p.position.x - x, p.position.z - z) < (k.big ? 2.4 : 1.4))) continue;
        if (Math.hypot(x - base.x, z - base.z) < 5) continue;
        if (Math.hypot(x - start.x, z - start.z) < 4.5) continue;
        if (this._inLake(x, z, k.big ? 1.2 : 0.7)) continue;
        if (k.big && Math.abs(x) < 30 && Math.abs(z) < 16 && rnd() < 0.55) continue; // menos objetos grandes no centro
        const sc = k.sMin + rnd() * (k.sMax - k.sMin);
        e.set(0, rnd() * Math.PI * 2, 0);
        q.setFromEuler(e);
        m.compose(v.set(x, 0, z), q, s.set(sc, sc, sc));
        inst.setMatrixAt(placed++, m);
      }
      inst.count = placed;
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
    }
  }

  /* ---------- Nuvens que atravessam o céu ---------- */
  _buildClouds() {
    const mat = this._track(new THREE.MeshLambertMaterial({ color: this.map.clouds, flatShading: true, transparent: true, opacity: 0.88 }));
    const rnd = seededRandom(99);
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(cloudGeo(i % 3), mat);
      c.position.set(-80 + rnd() * 160, 24 + rnd() * 10, -40 + rnd() * 50);
      c.scale.setScalar(0.8 + rnd() * 0.8);
      c.userData.speed = 1 + rnd() * 1.5;
      this.clouds.push(c);
      this.group.add(c);
    }
  }

  /* ---------- Partículas ambientes (vagalumes, poeira, neve, brasas) ---------- */
  _buildParticles(count) {
    const cfg = this.map.particles;
    const geo = this._track(new THREE.BufferGeometry());
    const pos = new Float32Array(count * 3);
    this.partSeed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 80;
      pos[i * 3 + 1] = Math.random() * (cfg.mode === 'fireflies' ? 3 : 18);
      pos[i * 3 + 2] = (Math.random() - 0.5) * 50;
      this.partSeed[i] = Math.random() * 100;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = this._track(new THREE.PointsMaterial({ color: cfg.color, size: cfg.size, transparent: true, opacity: 0.85, depthWrite: false }));
    this.particles = new THREE.Points(geo, mat);
    this.particles.frustumCulled = false;
    this.group.add(this.particles);
  }

  _updateParticles(dt) {
    const mode = this.map.particles.mode;
    const attr = this.particles.geometry.attributes.position;
    const a = attr.array, seed = this.partSeed, t = this.time;
    for (let i = 0; i < seed.length; i++) {
      const k = i * 3, s = seed[i];
      if (mode === 'snow') {
        a[k + 1] -= dt * (1.2 + (s % 1));
        a[k] += Math.sin(t + s) * dt * 0.6;
        if (a[k + 1] < 0) a[k + 1] = 18;
      } else if (mode === 'embers') {
        a[k + 1] += dt * (1 + (s % 1.5));
        a[k] += Math.sin(t * 2 + s) * dt * 0.8;
        if (a[k + 1] > 16) a[k + 1] = 0;
      } else if (mode === 'dust') {
        a[k] += dt * (3 + (s % 2));
        a[k + 1] += Math.sin(t + s) * dt * 0.3;
        if (a[k] > 40) a[k] = -40;
        if (a[k + 1] > 8 || a[k + 1] < 0.2) a[k + 1] = 0.5 + (s % 6);
      } else {
        // vagalumes: flutuam em círculos
        a[k] += Math.sin(t * 0.7 + s) * dt * 0.8;
        a[k + 2] += Math.cos(t * 0.6 + s * 1.3) * dt * 0.8;
        a[k + 1] = 0.6 + (s % 2.4) + Math.sin(t * 1.5 + s) * 0.3;
      }
    }
    attr.needsUpdate = true;
    if (mode === 'fireflies') this.particles.material.opacity = 0.6 + Math.sin(t * 3) * 0.3;
  }

  /* ---------- Indicador de alcance ---------- */
  _buildRangeRing() {
    this.rangeRing = new THREE.Mesh(PROJECTILE_GEO.ring, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
    this.rangeFill = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false }));
    this.rangeRing.visible = this.rangeFill.visible = false;
    this.rangeRing.renderOrder = this.rangeFill.renderOrder = 5;
    this.persist.add(this.rangeRing, this.rangeFill);
  }

  showRange(pos, radius, color = 0xffffff) {
    for (const r of [this.rangeRing, this.rangeFill]) {
      r.visible = true;
      r.position.set(pos.x, 0.12, pos.z);
      r.scale.set(radius, 1, radius);
      r.material.color.setHex(color);
    }
  }

  hideRange() {
    this.rangeRing.visible = this.rangeFill.visible = false;
  }

  /** Destaca os slots vazios (modo de construção). */
  setPadHighlight(on) {
    this.highlight = on;
    if (!on) for (const p of this.pads) if (p !== this.selectedPad) this._paintPad(p, 0);
  }

  selectPad(pad) {
    if (this.selectedPad && this.selectedPad !== pad) this._paintPad(this.selectedPad, 0);
    this.selectedPad = pad;
    if (pad) this._paintPad(pad, 1);
  }

  _paintPad(pad, amount) {
    pad.mesh.material.emissive.setHex(PAD_GLOW).multiplyScalar(amount);
    pad.top.material.color.setHex(amount > 0.5 ? 0xffe066 : 0x8fa4c8);
    pad.top.material.opacity = 0.45 + amount * 0.4;
  }

  getFreePads() { return this.pads.filter((p) => !p.bot); }

  resetPads() {
    for (const p of this.pads) { p.bot = null; this._paintPad(p, 0); p.top.visible = true; }
    this.selectedPad = null;
    this.highlight = false;
  }

  update(dt) {
    this.time += dt;
    const sw = this.portal.userData.swirl;
    sw.rotation.x += dt * 1.5;
    sw.material.opacity = 0.6 + Math.sin(this.time * 3) * 0.15;
    this.portalLight.intensity = 7 + Math.sin(this.time * 4) * 2;
    if (this.highlight) {
      const a = 0.4 + Math.sin(this.time * 6) * 0.3;
      for (const p of this.pads) if (!p.bot && p !== this.selectedPad) this._paintPad(p, a);
    }
    for (const c of this.clouds) {
      c.position.x += dt * c.userData.speed;
      if (c.position.x > 85) c.position.x = -85;
    }
    for (const l of this.lakes) {
      if (l.kind === 'lava') {
        const k = 0.85 + Math.sin(this.time * 2 + l.x) * 0.15;
        l.surface.material.color.copy(l.baseColor).multiplyScalar(k);
        l.light.intensity = 8 + Math.sin(this.time * 3 + l.z) * 3;
      } else if (l.kind === 'water') {
        l.surface.material.opacity = 0.78 + Math.sin(this.time * 1.5 + l.x) * 0.06;
      }
    }
    this._updateParticles(dt);
  }
}

/* =====================================================================
   Effects — partículas e explosões com Object Pooling
   ===================================================================== */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.active = [];
    this.blastPool = new Pool(() => {
      const m = new THREE.Mesh(PROJECTILE_GEO.blast, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      m.userData.kind = 'blast';
      return m;
    }, 8);
    this.sparkPool = new Pool(() => {
      const m = new THREE.Mesh(PROJECTILE_GEO.spark, glowMat(0xffffff));
      m.userData.kind = 'spark';
      m.userData.vel = new THREE.Vector3();
      return m;
    }, 40);
    this.ringPool = new Pool(() => {
      const m = new THREE.Mesh(PROJECTILE_GEO.ring, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      m.userData.kind = 'ring';
      return m;
    }, 4);
    this.maxSparks = 160;
    this.sparkCount = 0;
  }

  _add(mesh, life, data) {
    Object.assign(mesh.userData, data, { life, age: 0 });
    this.scene.add(mesh);
    this.active.push(mesh);
  }

  /** Explosão: esfera que cresce e some + faíscas. */
  explosion(pos, radius, color = 0xff9a3c, sparks = 10) {
    const m = this.blastPool.get();
    m.material.color.setHex(color);
    m.material.opacity = 0.9;
    m.position.copy(pos);
    m.position.y = Math.max(pos.y, 0.4);
    m.scale.setScalar(radius * 0.2);
    this._add(m, 0.38, { radius });
    this.sparks(pos, color, sparks, 6 + radius);
  }

  /** Clarão curto (disparo de arma). */
  flash(pos, color = 0xffe066, size = 0.5) {
    const m = this.blastPool.get();
    m.material.color.setHex(color);
    m.material.opacity = 0.95;
    m.position.copy(pos);
    m.scale.setScalar(size * 0.4);
    this._add(m, 0.08, { radius: size });
  }

  /** Faíscas que voam e caem. */
  sparks(pos, color, n = 5, speed = 4) {
    for (let i = 0; i < n && this.sparkCount < this.maxSparks; i++) {
      const m = this.sparkPool.get();
      m.material = glowMat(color);
      m.position.copy(pos);
      m.userData.vel.set((Math.random() - 0.5) * speed, Math.random() * speed * 0.9 + 1.5, (Math.random() - 0.5) * speed);
      const s = 0.6 + Math.random() * 0.8;
      m.scale.setScalar(s);
      this.sparkCount++;
      this._add(m, 0.35 + Math.random() * 0.35, { s0: s });
    }
  }

  /** Anel que se expande no chão (estase, impacto de meteoro). */
  ring(pos, radius, color = 0x9be7ff, life = 0.6) {
    const m = this.ringPool.get();
    m.material.color.setHex(color);
    m.material.opacity = 0.85;
    m.position.set(pos.x, 0.15, pos.z);
    m.scale.setScalar(0.1);
    this._add(m, life, { radius });
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const m = this.active[i];
      const u = m.userData;
      u.age += dt;
      const t = Math.min(1, u.age / u.life);
      if (u.kind === 'blast') {
        m.scale.setScalar(u.radius * (0.2 + 0.8 * Math.sqrt(t)));
        m.material.opacity = 0.9 * (1 - t);
      } else if (u.kind === 'spark') {
        u.vel.y -= 14 * dt;
        m.position.addScaledVector(u.vel, dt);
        if (m.position.y < 0.05) { m.position.y = 0.05; u.vel.multiplyScalar(0.5); u.vel.y = Math.abs(u.vel.y) * 0.3; }
        m.scale.setScalar(u.s0 * (1 - t));
        m.rotation.x += dt * 8;
      } else if (u.kind === 'ring') {
        m.scale.setScalar(Math.max(0.01, u.radius * t));
        m.material.opacity = 0.85 * (1 - t);
      }
      if (t >= 1) this._remove(i);
    }
  }

  _remove(i) {
    const m = this.active[i];
    this.active[i] = this.active[this.active.length - 1];
    this.active.pop();
    this.scene.remove(m);
    const k = m.userData.kind;
    if (k === 'blast') this.blastPool.release(m);
    else if (k === 'spark') { this.sparkPool.release(m); this.sparkCount--; }
    else this.ringPool.release(m);
  }

  clear() {
    while (this.active.length) this._remove(this.active.length - 1);
  }
}
