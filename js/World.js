/* =====================================================================
   HORDA DEFENSE 3D — js/World.js
   - Pool:    Object Pooling genérico
   - Path:    trilha (polilinha) que os monstros percorrem
   - World:   terreno, trilha, portal, slots de construção, decoração
   - Effects: explosões, faíscas e anéis (tudo com pool)
   ===================================================================== */

import * as THREE from 'three';
import { PATH_POINTS, PATH_WIDTH, PAD, QUALITY } from './config.js';
import { mergeParts, makePortal, treeGeo, roundTreeGeo, rockGeo, grassTuftGeo, PROJECTILE_GEO, glowMat } from './Models.js';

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
const PAD_COLOR = 0x56627a;
const PAD_GLOW = 0x1d5fbf;

export class World {
  constructor(engine, quality = 'medium') {
    this.engine = engine;
    this.scene = engine.scene;
    this.path = new Path(PATH_POINTS);
    this.pads = [];
    this.padMeshes = [];
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.time = 0;
    this.highlight = false;
    this.selectedPad = null;

    this._buildGround();
    this._buildPath();
    this._buildPortal();
    this._buildPads();
    this._buildDecor(QUALITY[quality]?.decor ?? 70);
    this._buildRangeRing();
  }

  get basePosition() { return this.path.end; }

  /* ---------- Terreno com morros low-poly nas bordas ---------- */
  _buildGround() {
    const geo = new THREE.PlaneGeometry(150, 110, 60, 44);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const rnd = seededRandom(7);
    const colors = new Float32Array(pos.count * 3);
    const cA = new THREE.Color(0x5fa646), cB = new THREE.Color(0x4f9139), cC = new THREE.Color(0x74b852);
    const cDirt = new THREE.Color(0x9c8a55), cHill = new THREE.Color(0x467f35), tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const outX = Math.max(0, Math.abs(x) - 34), outZ = Math.max(0, Math.abs(z) - 19);
      const out = Math.hypot(outX, outZ);
      let y = 0;
      if (out > 0) {
        y = out * 0.35 + (Math.sin(x * 0.21) + Math.cos(z * 0.27)) * Math.min(out, 6) * 0.35 + rnd() * 0.8;
      } else if (this.path.distanceTo(x, z) > PATH_WIDTH + 0.6) {
        y = (rnd() - 0.5) * 0.12;
      } else {
        y = -0.02;
      }
      pos.setY(i, y);

      tmp.copy(cA).lerp(rnd() > 0.5 ? cB : cC, rnd() * 0.8);
      if (out > 0) tmp.lerp(cHill, Math.min(1, out / 10));
      const pd = this.path.distanceTo(x, z);
      if (pd < PATH_WIDTH + 1.2) tmp.lerp(cDirt, 0.45);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    ground.receiveShadow = true;
    this.ground = ground;
    this.group.add(ground);
  }

  /* ---------- Trilha de terra com bordas ---------- */
  _buildPath() {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
    const parts = [];
    const w = PATH_WIDTH;
    for (const s of this.path.segments) {
      const mid = s.a.clone().add(s.b).multiplyScalar(0.5);
      const ang = Math.atan2(s.dir.x, s.dir.z);
      parts.push({ geo: box, c: 0x8a6a3c, p: [mid.x, 0.02, mid.z], s: [w + 0.5, 0.06, s.len], r: [0, ang, 0] });
      parts.push({ geo: box, c: 0xc49d5e, p: [mid.x, 0.05, mid.z], s: [w, 0.06, s.len], r: [0, ang, 0] });
    }
    for (const p of this.path.points) {
      parts.push({ geo: cyl, c: 0x8a6a3c, p: [p.x, 0.02, p.z], s: [(w + 0.5) / 2, 0.06, (w + 0.5) / 2], r: [0, 0, 0] });
      parts.push({ geo: cyl, c: 0xc49d5e, p: [p.x, 0.05, p.z], s: [w / 2, 0.06, w / 2], r: [0, 0, 0] });
    }
    // pedrinhas ao longo da trilha
    const rnd = seededRandom(11);
    const tmpP = new THREE.Vector3(), tmpD = new THREE.Vector3();
    for (let d = 1; d < this.path.length; d += 1.6) {
      this.path.getPointAt(d, tmpP, tmpD);
      const side = rnd() > 0.5 ? 1 : -1;
      const off = (w / 2 + 0.15) * side;
      parts.push({ geo: box, c: rnd() > 0.5 ? 0x9e9a90 : 0x7f7b72, p: [tmpP.x - tmpD.z * off, 0.08, tmpP.z + tmpD.x * off], s: [0.3, 0.12, 0.25], r: [0, rnd() * 3, 0] });
    }
    const mesh = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  _buildPortal() {
    this.portal = makePortal();
    const s = this.path.start;
    this.portal.position.set(s.x - 0.8, 0, s.z);
    this.group.add(this.portal);
    this.portalLight = new THREE.PointLight(0x9b30ff, 8, 10, 2);
    this.portalLight.position.set(s.x + 0.5, 2, s.z);
    this.group.add(this.portalLight);
  }

  /* ---------- Slots de construção gerados ao longo da trilha ---------- */
  _buildPads() {
    const geo = new THREE.CylinderGeometry(1.05, 1.2, 0.3, 6);
    const topGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.04, 6);
    const p = new THREE.Vector3(), dir = new THREE.Vector3();
    const base = this.path.end, start = this.path.start;
    for (let d = 4; d < this.path.length - 5 && this.pads.length < PAD.max; d += PAD.spacing) {
      this.path.getPointAt(d, p, dir);
      for (const side of [1, -1]) {
        const x = p.x - dir.z * PAD.offset * side;
        const z = p.z + dir.x * PAD.offset * side;
        if (this.path.distanceTo(x, z) < PAD.minPathDist) continue;
        if (Math.abs(x) > 29 || Math.abs(z) > 15) continue;
        if (Math.hypot(x - base.x, z - base.z) < 5) continue;
        if (Math.hypot(x - start.x, z - start.z) < 4) continue;
        if (this.pads.some((q) => Math.hypot(q.position.x - x, q.position.z - z) < 3.6)) continue;

        const mat = new THREE.MeshLambertMaterial({ color: PAD_COLOR, flatShading: true });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, 0.15, z);
        m.receiveShadow = true;
        const top = new THREE.Mesh(topGeo, new THREE.MeshBasicMaterial({ color: 0x8fa4c8, transparent: true, opacity: 0.45 }));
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

  /* ---------- Decoração com InstancedMesh (1 draw call por tipo) ---------- */
  _buildDecor(amount) {
    const rnd = seededRandom(42);
    const kinds = [
      { geo: treeGeo(), n: Math.round(amount * 0.45), sMin: 0.8, sMax: 1.5, shadow: true },
      { geo: roundTreeGeo(), n: Math.round(amount * 0.3), sMin: 0.8, sMax: 1.3, shadow: true },
      { geo: rockGeo(), n: Math.round(amount * 0.25), sMin: 0.6, sMax: 1.6, shadow: true },
      { geo: grassTuftGeo(), n: amount, sMin: 0.8, sMax: 1.6, shadow: false },
    ];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    const base = this.path.end, start = this.path.start;
    for (const k of kinds) {
      const inst = new THREE.InstancedMesh(k.geo, this._decorMat || (this._decorMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })), k.n);
      inst.castShadow = k.shadow && this.engine.renderer.shadowMap.enabled;
      let placed = 0, tries = 0;
      while (placed < k.n && tries < k.n * 40) {
        tries++;
        // árvores ficam mais nas bordas; grama em qualquer lugar
        const x = (rnd() - 0.5) * (k.shadow ? 86 : 64);
        const z = (rnd() - 0.5) * (k.shadow ? 52 : 36);
        if (this.path.distanceTo(x, z) < PATH_WIDTH / 2 + (k.shadow ? 2.2 : 0.6)) continue;
        if (this.pads.some((p) => Math.hypot(p.position.x - x, p.position.z - z) < (k.shadow ? 2.4 : 1.4))) continue;
        if (Math.hypot(x - base.x, z - base.z) < 5) continue;
        if (Math.hypot(x - start.x, z - start.z) < 4.5) continue;
        if (k.shadow && Math.abs(x) < 30 && Math.abs(z) < 16 && rnd() < 0.55) continue; // menos árvores no centro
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

  _buildRangeRing() {
    this.rangeRing = new THREE.Mesh(PROJECTILE_GEO.ring, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
    this.rangeFill = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false }));
    this.rangeRing.visible = this.rangeFill.visible = false;
    this.rangeRing.renderOrder = this.rangeFill.renderOrder = 5;
    this.group.add(this.rangeRing, this.rangeFill);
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
    if (!on) for (const p of this.pads) this._paintPad(p, 0);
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
