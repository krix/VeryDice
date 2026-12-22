// Scene, camera, lighting and the dice tray.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { feltTextures, recolorFelt, woodTextures } from './textures.js';

const WALL_H = 3.2;   // visible wall height (cm)
const WALL_T = 1.8;   // wall thickness
const BASE_T = 1.2;   // base plate
const TILT = THREE.MathUtils.degToRad(27);       // camera tilt in the overview (from vertical)
/** Normale Stimmung: Farbe des Filzes, Haupt- und Streiflicht, Hintergrund. */
const FELT = '#1c4636';
export const DEFAULT_MOOD = { felt: FELT, key: '#fff1de', keyI: 2.6, rim: '#a9c1ff', rimI: 0.7, bg: '#0c0d10' };
const FOCUS_TILT = THREE.MathUtils.degToRad(17); // steeper from above in the close-up – numbers easier to read

export class Stage {
  constructor(container) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.hiRes = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.container = container;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c0d10');
    scene.fog = new THREE.Fog('#0c0d10', 80, 220);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(32, 1, 1, 500);
    this.target = new THREE.Vector3();

    // lighting: warm key light with soft shadows, cool rim light, sky/ground fill
    const key = new THREE.DirectionalLight('#fff1de', 2.6);
    key.position.set(-16, 42, 20);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 5;
    scene.add(key, key.target);
    this.key = key;
    const rim = new THREE.DirectionalLight('#a9c1ff', 0.7);
    rim.position.set(18, 20, -30);
    scene.add(rim);
    this.rim = rim;
    scene.add(new THREE.HemisphereLight('#d8e4ff', '#2b1a0e', 0.35));

    // table top under the tray
    const tw = woodTextures('#3a2416', 23);
    for (const t of Object.values(tw)) t.repeat.set(600 / 90, 600 / 22);
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.MeshStandardMaterial({ ...tw, bumpScale: 0.3, color: '#9a8a80' }),
    );
    table.rotation.x = -Math.PI / 2;
    table.position.y = -BASE_T;
    table.receiveShadow = true;
    scene.add(table);

    this.felt = feltTextures(FELT);
    this.feltMap = this.felt.map; // gerade sichtbare Farbe, siehe setMood()
    this.mood = DEFAULT_MOOD;
    this.wood = woodTextures('#6a3f24');
    // Weltmaßstab der Rahmen-UVs (cm): eine Kachel ≈ 40 × 10 cm Holz
    for (const t of Object.values(this.wood)) t.repeat.set(1 / 40, 1 / 10);
    this.trayGroup = new THREE.Group();
    scene.add(this.trayGroup);
    this.diceGroup = new THREE.Group();
    scene.add(this.diceGroup);

    this.raycaster = new THREE.Raycaster();
    this.hud = { top: 0, bottom: 0 };
  }

  /** Builds the tray (inner size width × depth, floor at y = 0). */
  setTray(width, depth) {
    this.tray = { width, depth };
    for (const c of [...this.trayGroup.children]) { c.geometry.dispose(); this.trayGroup.remove(c); }

    const feltMat = new THREE.MeshStandardMaterial({
      map: this.feltMap, bumpMap: this.felt.bump, bumpScale: 0.6, roughness: 0.95, metalness: 0,
    });
    this.felt.map.repeat.set(width / 14, depth / 14);
    this.felt.bump.repeat.copy(this.felt.map.repeat);
    this.feltMap.repeat.copy(this.felt.map.repeat);
    this.feltMat = feltMat;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), feltMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.trayGroup.add(floor);

    const woodMat = new THREE.MeshPhysicalMaterial({
      ...this.wood, bumpScale: 0.25, roughness: 1, clearcoat: 0.7, clearcoatRoughness: 0.18,
    });
    const OW = width + WALL_T * 2, OD = depth + WALL_T * 2;
    const base = new THREE.Mesh(new RoundedBoxGeometry(OW, BASE_T, OD, 3, 0.4), woodMat);
    base.position.y = -BASE_T / 2 - 0.01;
    base.receiveShadow = true;
    this.trayGroup.add(base);

    // Rahmen aus einem Stück: Außenkontur mit runden Ecken, rechteckige Öffnung, rundum gefaste Kanten.
    const BEV = 0.4;
    const roundRect = (path, w, h, r) => {
      const x = -w / 2, y = -h / 2;
      path.moveTo(x + r, y);
      path.lineTo(x + w - r, y); path.quadraticCurveTo(x + w, y, x + w, y + r);
      path.lineTo(x + w, y + h - r); path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      path.lineTo(x + r, y + h); path.quadraticCurveTo(x, y + h, x, y + h - r);
      path.lineTo(x, y + r); path.quadraticCurveTo(x, y, x + r, y);
      return path;
    };
    // Die Fase wächst nach außen bzw. in die Öffnung – deshalb die Konturen vorher um BEV verkleinern/vergrößern.
    const shape = roundRect(new THREE.Shape(), OW - BEV * 2, OD - BEV * 2, 1.4);
    shape.holes.push(roundRect(new THREE.Path(), width + BEV * 2, depth + BEV * 2, 0.5));
    const frameGeo = new THREE.ExtrudeGeometry(shape, {
      depth: WALL_H - BEV * 2, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 5, curveSegments: 10,
    });
    frameGeo.rotateX(-Math.PI / 2);
    frameGeo.translate(0, BEV, 0);
    const frame = new THREE.Mesh(frameGeo, woodMat);
    frame.castShadow = true;
    frame.receiveShadow = true;
    this.trayGroup.add(frame);

    // fit the shadow camera tightly around the tray (sharper shadows)
    const s = this.key.shadow.camera;
    const half = Math.max(OW, OD) / 2 + 4;
    s.left = -half; s.right = half; s.top = half; s.bottom = -half;
    s.near = 10; s.far = 120;
    s.updateProjectionMatrix();
    this.fitCamera();
  }

  /** Taucht den Tisch in eine andere Stimmung (Filzfarbe und Licht), z. B. je Boss. null = normal. */
  setMood(mood) {
    const m = mood ?? DEFAULT_MOOD;
    if (m === this.mood) return;
    this.mood = m;
    this.key.color.set(m.key);
    this.key.intensity = m.keyI;
    this.rim.color.set(m.rim);
    this.rim.intensity = m.rimI;
    this.scene.background.set(m.bg);
    this.scene.fog.color.set(m.bg);
    const old = this.feltMap;
    this.feltMap = m.felt === FELT ? this.felt.map : recolorFelt(this.felt.map, FELT, m.felt);
    if (old !== this.felt.map) old.dispose();
    if (this.feltMat) this.feltMat.map = this.feltMap;
  }

  /** Point in the scene → position on the screen (CSS pixels). */
  toScreen(p) {
    const v = p.clone().project(this.camera);
    const { w, h } = this.viewport();
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  }

  /** Area covered by the UI at the top/bottom (in CSS pixels). */
  setHudInsets(top, bottom) {
    this.hud = { top, bottom };
    this.fitCamera();
  }

  /** Recommended tray size for the current aspect ratio (area ≈ 300 cm², about a small dice tray). */
  suggestTray() {
    const { w, h } = this.viewport();
    const avail = Math.max(120, h - this.hud.top - this.hud.bottom);
    const a = w / avail;
    const A = 300;
    let D = Math.sqrt(A / (0.9 * a));
    let W = A / D;
    W = Math.max(12, Math.min(34, W));
    D = Math.max(12, Math.min(34, D));
    return { width: Math.round(W), depth: Math.round(D) };
  }

  /**
   * Switches resolution: while moving, double pixel density is enough (smooth);
   * when still, render at the device's full pixel density (up to 3×, razor sharp).
   */
  setHiRes(on) {
    const pr = Math.min(window.devicePixelRatio || 1, on ? 3 : 2);
    this.hiRes = on;
    if (Math.abs(this.renderer.getPixelRatio() - pr) < 0.01) return;
    const { w, h } = this.viewport();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
  }

  viewport() {
    return { w: this.container.clientWidth || window.innerWidth, h: this.container.clientHeight || window.innerHeight };
  }

  resize() {
    const { w, h } = this.viewport();
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.fitCamera();
  }

  // ── Camera ──────────────────────────────────────────────────────
  // A "shot" consists of look-at target, distance, tilt and a vertical image
  // offset (so the subject sits centered between the UI bars).
  // Overview = whole tray; focus = dice up close, a little steeper from above (readable numbers).

  /** Computes the shot in which all points fit between the UI bars. */
  _solve(points, target, tilt) {
    const { w, h } = this.viewport();
    const cam = this.camera;
    cam.aspect = w / h;
    cam.clearViewOffset();
    const dir = new THREE.Vector3(0, Math.cos(tilt), Math.sin(tilt));
    const availFrac = Math.max(0.2, (h - this.hud.top - this.hud.bottom) / h);
    const v = new THREE.Vector3();
    const measure = (d) => {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of points) {
        v.copy(p).project(cam);
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
      }
      return { minX, maxX, minY, maxY };
    };
    let lo = 3, hi = 600;
    for (let i = 0; i < 36; i++) {
      const mid = (lo + hi) / 2;
      const m = measure(mid);
      const fits = Math.max(-m.minX, m.maxX) <= 0.92 && (m.maxY - m.minY) <= availFrac * 2 * 0.92;
      if (fits) hi = mid; else lo = mid;
    }
    const m = measure(hi);
    const screenY = ((1 - (m.maxY + m.minY) / 2) / 2) * h;
    const desired = this.hud.top + (h - this.hud.top - this.hud.bottom) / 2;
    return { target: target.clone(), dist: hi, tilt, offY: screenY - desired };
  }

  _apply(shot) {
    const { w, h } = this.viewport();
    const cam = this.camera;
    cam.aspect = w / h;
    cam.position.copy(shot.target).add(new THREE.Vector3(0, Math.cos(shot.tilt), Math.sin(shot.tilt)).multiplyScalar(shot.dist));
    cam.lookAt(shot.target);
    cam.setViewOffset(w, h, 0, shot.offY, w, h);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.shot = shot;
  }

  _animateTo(shot, duration) {
    if (!this.shot || duration <= 0) { this._apply(shot); this.anim = null; return; }
    this.anim = { from: { ...this.shot, target: this.shot.target.clone() }, to: shot, t: 0, duration };
  }

  /** Recomputes the overview of the whole tray (after a resize). */
  fitCamera() {
    if (!this.tray) return;
    const OW = this.tray.width / 2 + WALL_T, OD = this.tray.depth / 2 + WALL_T;
    const pts = [];
    for (const x of [-OW, OW]) for (const z of [-OD, OD]) for (const y of [0, WALL_H]) pts.push(new THREE.Vector3(x, y, z));
    this.overview = this._solve(pts, new THREE.Vector3(), TILT);
    if (this.focusDice) this.focusOn(this.focusDice, 0);
    else this._animateTo(this.overview, 0);
  }

  /** Moves the camera back to the overview. */
  showOverview(duration = 0.45) {
    this.focusDice = null;
    if (this.overview) this._animateTo(this.overview, duration);
  }

  /**
   * Moves the camera close to dice at rest.
   * @param {Array<{x:number, z:number, r:number}>} dice positions and circumradii
   */
  focusOn(dice, duration = 0.9) {
    if (!dice.length || !this.overview) return;
    this.focusDice = dice;
    const pts = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const d of dice) {
      const m = d.r + 0.6;
      minX = Math.min(minX, d.x - m); maxX = Math.max(maxX, d.x + m);
      minZ = Math.min(minZ, d.z - m); maxZ = Math.max(maxZ, d.z + m);
      for (const x of [d.x - m, d.x + m]) for (const z of [d.z - m, d.z + m]) for (const y of [0, d.r * 1.6]) pts.push(new THREE.Vector3(x, y, z));
    }
    // don't get closer than a ~9 cm section – otherwise a single die looks huge
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    for (const x of [cx - 4.5, cx + 4.5]) for (const z of [cz - 4.5, cz + 4.5]) pts.push(new THREE.Vector3(x, 0, z));
    const shot = this._solve(pts, new THREE.Vector3(cx, 0, cz), FOCUS_TILT);
    this._apply(this.shot ?? shot); // _solve moved the camera
    this._animateTo(shot.dist < this.overview.dist ? shot : this.overview, duration);
  }

  /** Call once per frame; returns true while the camera is moving. */
  update(dt) {
    const a = this.anim;
    if (!a) return false;
    a.t = Math.min(1, a.t + dt / a.duration);
    const k = a.t * a.t * (3 - 2 * a.t); // ease in and out
    const lerp = (x, y) => x + (y - x) * k;
    this._apply({
      target: a.from.target.clone().lerp(a.to.target, k),
      dist: lerp(a.from.dist, a.to.dist),
      tilt: lerp(a.from.tilt, a.to.tilt),
      offY: lerp(a.from.offY, a.to.offY),
    });
    if (a.t >= 1) this.anim = null;
    return true;
  }

  /** Screen point → point on a horizontal plane (default: just above the felt). */
  pick(clientX, clientY, y = 2) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, hit) ? hit : null;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
