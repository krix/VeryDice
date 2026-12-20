// Kleine, sich langsam drehende 3D-Ansichten der Würfel im Beutel.
// Ein einziger WebGL-Renderer zeichnet nacheinander jeden Würfel und kopiert das Bild
// in eine eigene 2D-Leinwand pro Kachel – so bleibt es bei einem WebGL-Kontext.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DIE_TYPES } from '../core/dice-types.js';
import { createDieMesh } from '../game/DiceRoller.js';
import { decorateDie } from './dieLook.js';
import { MATERIAL_THEMES } from './content.js';

const PX = 160; // Renderauflösung je Kachel

export class BagPreview {
  constructor() {
    this.renderer = null;
    this.items = [];
    this.raf = 0;
  }

  _init() {
    if (this.renderer) return;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(1);
    r.setSize(PX, PX, false);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer = r;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.7;
    const key = new THREE.DirectionalLight('#fff1de', 2.2);
    key.position.set(-3, 5, 4);
    scene.add(key, new THREE.HemisphereLight('#d8e4ff', '#2b1a0e', 0.5));
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.camera.position.set(0, 0.6, 6.2);
    this.camera.lookAt(0, 0, 0);
  }

  /**
   * Zeigt Würfel als drehende Kacheln.
   * @param {HTMLElement} container
   * @param {Array<{die:object, caption?:string, onClick?:Function, armed?:boolean, disabled?:boolean, big?:boolean}>} entries
   * @param {object} theme aktueller Würfelstil
   */
  show(container, entries, theme) {
    this._init();
    for (const e of entries) {
      const tile = document.createElement('button');
      tile.className = 'bag-tile' + (e.armed ? ' armed' : '') + (e.big ? ' big' : '');
      tile.disabled = !!e.disabled;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PX;
      tile.appendChild(canvas);
      if (e.caption) {
        const cap = document.createElement('small');
        cap.textContent = e.caption;
        tile.appendChild(cap);
      }
      if (e.onClick) tile.addEventListener('click', e.onClick);
      container.appendChild(tile);

      const type = DIE_TYPES[e.die.type];
      const mesh = createDieMesh(type, e.die.material ? MATERIAL_THEMES[e.die.material] : theme);
      decorateDie(mesh, e.die);
      mesh.scale.setScalar(1.25 / type.size);
      this.items.push({ canvas, ctx: canvas.getContext('2d'), mesh, phase: this.items.length * 1.7 });
    }
    if (!this.raf) this._loop();
  }

  /** Alle Kacheln entfernen und die Animation anhalten (vor jedem Neuzeichnen aufrufen). */
  clear() {
    for (const it of this.items) {
      it.mesh.traverse((o) => { if (o !== it.mesh && o.geometry) o.geometry.dispose(); });
    }
    this.items = [];
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  _loop() {
    let last = 0;
    const frame = (t) => {
      this.raf = requestAnimationFrame(frame);
      if (t - last < 33) return; // ~30 Bilder pro Sekunde reichen
      last = t;
      this.items = this.items.filter((it) => it.canvas.isConnected);
      if (!this.items.length) { cancelAnimationFrame(this.raf); this.raf = 0; return; }
      this.renderFrame(t / 1000);
    };
    this.raf = requestAnimationFrame(frame);
  }

  /** Zeichnet alle Kacheln für einen Zeitpunkt (auch für Tests ohne Animationsschleife). */
  renderFrame(time) {
    this._init();
    for (const it of this.items) {
      // langsames Taumeln um zwei Achsen, so kommt jede Seite einmal nach vorn
      const a = time * 0.55 + it.phase;
      it.mesh.rotation.set(Math.sin(a * 0.71) * 1.6 + a * 0.35, a * 0.9, Math.cos(a * 0.53) * 0.5);
      this.scene.add(it.mesh);
      this.renderer.render(this.scene, this.camera);
      this.scene.remove(it.mesh);
      it.ctx.clearRect(0, 0, PX, PX);
      it.ctx.drawImage(this.renderer.domElement, 0, 0);
    }
  }
}
