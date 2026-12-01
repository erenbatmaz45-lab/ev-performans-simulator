/**
 * 3D araç görünümü (Three.js).
 *
 * - Genel bir hatchback gövdesi (belirli bir markanın tasarımı değildir): röntgen, katı ya da gizli.
 * - Parçalar tıklanabilir; parçaların üstünde canlı değer etiketleri (CSS2D).
 * - Seçili parça öne çıkar: hafifçe büyür, vurgulanır, kamera ona döner; "Odak" açıkken diğerleri solar.
 * - Patlatılmış görünüm: parçalar birbirinden ayrılır.
 * - Enerji akışı: batarya → inverter → motor → dişli → tekerler boyunca borular ve parçacıklar;
 *   hız ve boyut o anki güçle orantılı, rejenerasyonda yön ve renk değişir; kayıp ısısı radyatöre akar.
 *
 * Sahne hesap YAPMAZ: bütün değerler dışarıdan (aynı FullResult nesnesinden) verilir.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Limiter, VehicleConfig } from '../physics/types';

export type PartId =
  | 'battery'
  | 'inverter'
  | 'motor'
  | 'gearbox'
  | 'differential'
  | 'wheels'
  | 'brakes'
  | 'cooling'
  | 'body'
  | 'chassis';

export const PART_LABELS: Record<PartId, string> = {
  battery: 'Batarya',
  inverter: 'Inverter',
  motor: 'Motor',
  gearbox: 'Dişli kutusu',
  differential: 'Diferansiyel',
  wheels: 'Tekerlekler',
  brakes: 'Frenler',
  cooling: 'Soğutma',
  body: 'Aerodinamik gövde',
  chassis: 'Şasi',
};

export const PART_ORDER: PartId[] = [
  'battery',
  'inverter',
  'motor',
  'gearbox',
  'differential',
  'wheels',
  'brakes',
  'cooling',
  'body',
  'chassis',
];

/** Sınırlayıcının 3D'de vurgulanan parçası. */
export function limiterPart(l: Limiter): PartId | null {
  switch (l) {
    case 'traction':
      return 'wheels';
    case 'motor_torque':
    case 'motor_power':
    case 'motor_rpm':
    case 'thermal_motor':
      return 'motor';
    case 'inverter_current':
    case 'thermal_inverter':
    case 'software_torque':
    case 'software_power':
    case 'speed_limiter':
      return 'inverter';
    case 'battery_current':
    case 'battery_voltage':
    case 'thermal_battery':
      return 'battery';
    default:
      return null;
  }
}

/** Canlı oynatmanın sahneye verdiği anlık değerler (normalize). */
export interface SceneLive {
  speedMps: number;
  /** −1..1: güç akışı (negatif = rejenerasyon). */
  dcFlow: number;
  mechFlow: number;
  /** 0..1: ısı akışı. */
  motorHeat: number;
  inverterHeat: number;
  batteryHeat: number;
  /** 0..1: sıcaklık renklendirmesi (1 = güç düşürme eşiği). */
  motorTemp: number;
  inverterTemp: number;
  batteryTemp: number;
  brakeTemp: number;
  limiting: PartId | null;
}

export type BodyMode = 'xray' | 'solid' | 'hidden';

interface Piece {
  obj: THREE.Group;
  base: THREE.Vector3;
  offset: THREE.Vector3;
}

interface PartRec {
  id: PartId;
  pieces: Piece[];
  meshes: THREE.Mesh[];
  label: CSS2DObject;
  labelEl: HTMLDivElement;
}

interface MeshInfo {
  part: PartId;
  baseColor: THREE.Color;
  baseOpacity: number;
  /** Röntgen modunda olduğu gibi her zaman saydam çizilecek mi. */
  alwaysTransparent: boolean;
  /** Kendi ışığı olan parçalar (farlar, stoplar, kanat). */
  glow: number | null;
}

type FlowKind = 'dc' | 'ac' | 'mech' | 'heatMotor' | 'heatInverter' | 'heatBattery';

interface Anchor {
  part: PartId;
  piece: number;
  local: THREE.Vector3;
}

interface Flow {
  kind: FlowKind;
  anchors: Anchor[];
  tube: THREE.Mesh;
  particles: THREE.Mesh[];
  offset: number;
  pts: THREE.Vector3[];
  lengths: number[];
  total: number;
}

const FX = 1.35;
const RX = -1.35;
const R = 0.3165;
const HALF_TRACK = 0.77;
const HOT = new THREE.Color(0xff3b30);
const SELECT = new THREE.Color(0x3fb6ff);
const DEFAULT_TARGET = new THREE.Vector3(0.15, 0.62, 0);
const DEFAULT_CAMERA = new THREE.Vector3(3.7, 2.2, 4.3);

const FLOW_COLORS: Record<FlowKind, number> = {
  dc: 0xffc247,
  ac: 0xff8a3d,
  mech: 0x4fe08f,
  heatMotor: 0xff5a5a,
  heatInverter: 0xff5a5a,
  heatBattery: 0xff5a5a,
};
const REGEN_COLOR = 0x58a6ff;

/** Seçili değilken de etiketi gösterilen parçalar (enerji yolu). Diğerleri yalnız seçilince görünür. */
const DEFAULT_LABELS = new Set<PartId>(['battery', 'inverter', 'motor', 'wheels', 'brakes', 'cooling']);

/** Etiketin parçanın ilk gövdesine göre konumu. */
const LABEL_ANCHORS: Record<PartId, [number, number, number]> = {
  battery: [-0.55, 0.42, 0.6],
  inverter: [FX, 0.9, -0.14],
  motor: [FX - 0.3, 0.36, -0.55],
  gearbox: [FX + 0.02, 0.66, 0.24],
  differential: [FX, 0.12, 0.3],
  wheels: [0, 0.38, 0.12],
  brakes: [0, 0.34, 0],
  cooling: [2.04, 0.8, 0.32],
  body: [-0.7, 1.64, 0.4],
  chassis: [-1.85, 0.22, 0.72],
};

export class Scene3D {
  private renderer: THREE.WebGLRenderer;
  private labelRenderer = new CSS2DRenderer();
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private parts = new Map<PartId, PartRec>();
  private pickables: THREE.Mesh[] = [];
  private flows: Flow[] = [];
  private bodyEdges: THREE.LineSegments | null = null;
  private wing = new THREE.Group();
  private wheelSpins: THREE.Group[] = [];
  private underbody: THREE.Mesh | null = null;
  private shellMeshes: THREE.Mesh[] = [];
  private glassMeshes: THREE.Mesh[] = [];
  private liquidBatteryCooling = false;
  private selected: PartId | null = null;
  private live: SceneLive | null = null;
  private labelTexts: Partial<Record<PartId, string>> = {};
  private labelsOn = true;
  private focusOn = true;
  private bodyMode: BodyMode = 'xray';
  private explodeTarget = 0;
  private explodeK = 0;
  private flowBuiltK = -1;
  private focusTarget = DEFAULT_TARGET.clone();
  private wheelAngle = 0;
  private lastMs = performance.now();
  private elapsed = 0;
  private active = true;
  private downPos: { x: number; y: number } | null = null;
  /** Kullanıcı Ctrl+tekerlekle yakınlaştırdıysa otomatik sığdırma durur (Görünümü sıfırla ile geri gelir). */
  private userZoomed = false;
  private fitCam = new THREE.PerspectiveCamera();

  onSelect: (part: PartId | null) => void = () => undefined;
  /** Her karede çağrılır (dt saniye). */
  onFrame: (dt: number) => void = () => undefined;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.camera = new THREE.PerspectiveCamera(34, 2, 0.1, 100);
    this.camera.position.copy(DEFAULT_CAMERA);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = true;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 14;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    // Fare tekerleği sayfayı kaydırsın; yakınlaştırma yalnız Ctrl (Mac: Cmd) + tekerlek ile.
    this.controls.enableZoom = false;
    this.controls.update();
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const dir = this.camera.position.clone().sub(this.controls.target);
        const len = THREE.MathUtils.clamp(dir.length() * Math.exp(e.deltaY * 0.0015), this.controls.minDistance, this.controls.maxDistance);
        this.camera.position.copy(this.controls.target).add(dir.setLength(len));
        this.userZoomed = true;
      },
      { passive: false },
    );

    const host = canvas.parentElement;
    if (host) {
      const el = this.labelRenderer.domElement;
      el.className = 'label-layer';
      host.appendChild(el);
    }

    this.scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x1a2230, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(4, 7, 5);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x8fb8ff, 0.6);
    rim.position.set(-5, 3, -4);
    this.scene.add(rim);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(5.5, 48),
      new THREE.MeshStandardMaterial({ color: 0x121a24, roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.002;
    this.scene.add(ground);
    const grid = new THREE.GridHelper(11, 22, 0x2a3647, 0x1a2430);
    this.scene.add(grid);

    this.buildChassis();
    this.buildBattery();
    this.buildPowertrain();
    this.buildCooling();
    this.buildWheelsAndBrakes();
    this.buildBody();
    this.buildFlows();

    canvas.addEventListener('pointerdown', (e) => {
      this.downPos = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!this.downPos) return;
      const moved = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y);
      this.downPos = null;
      if (moved < 5) this.pick(e.clientX, e.clientY);
    });
    const ro = new ResizeObserver(() => this.resize());
    if (host) ro.observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------------ yapı

  private rec(id: PartId): PartRec {
    let r = this.parts.get(id);
    if (!r) {
      const labelEl = document.createElement('div');
      labelEl.className = 'lbl';
      labelEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      labelEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onSelect(id);
      });
      const label = new CSS2DObject(labelEl);
      label.center.set(0.5, 1);
      label.position.set(...LABEL_ANCHORS[id]);
      r = { id, pieces: [], meshes: [], label, labelEl };
      this.parts.set(id, r);
    }
    return r;
  }

  private addPiece(id: PartId, pos: THREE.Vector3, offset: THREE.Vector3): Piece {
    const obj = new THREE.Group();
    obj.position.copy(pos);
    this.scene.add(obj);
    const piece: Piece = { obj, base: pos.clone(), offset };
    const r = this.rec(id);
    r.pieces.push(piece);
    if (r.pieces.length === 1) obj.add(r.label);
    return piece;
  }

  private addMesh(
    id: PartId,
    piece: Piece,
    geom: THREE.BufferGeometry,
    color: number,
    pos: [number, number, number],
    opts: { metal?: number; rough?: number; opacity?: number; emissive?: number; parent?: THREE.Object3D; transparent?: boolean } = {},
  ): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({
      color,
      metalness: opts.metal ?? 0.25,
      roughness: opts.rough ?? 0.55,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      emissive: new THREE.Color(opts.emissive ?? 0x000000),
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(...pos);
    (opts.parent ?? piece.obj).add(mesh);
    const info: MeshInfo = {
      part: id,
      baseColor: new THREE.Color(color),
      baseOpacity: opts.opacity ?? 1,
      alwaysTransparent: opts.transparent ?? false,
      glow: opts.emissive ?? null,
    };
    mesh.userData = info as unknown as Record<string, unknown>;
    this.rec(id).meshes.push(mesh);
    this.pickables.push(mesh);
    return mesh;
  }

  private buildChassis(): void {
    const p = this.addPiece('chassis', new THREE.Vector3(), new THREE.Vector3(0, -0.02, 0));
    this.addMesh('chassis', p, new THREE.BoxGeometry(4.0, 0.04, 1.36), 0x3a4656, [0, 0.19, 0]);
    this.addMesh('chassis', p, new THREE.BoxGeometry(4.0, 0.1, 0.07), 0x4a5a70, [0, 0.24, 0.66]);
    this.addMesh('chassis', p, new THREE.BoxGeometry(4.0, 0.1, 0.07), 0x4a5a70, [0, 0.24, -0.66]);
    this.addMesh('chassis', p, new THREE.BoxGeometry(0.07, 0.1, 1.32), 0x4a5a70, [1.0, 0.24, 0]);
    this.addMesh('chassis', p, new THREE.BoxGeometry(0.07, 0.1, 1.32), 0x4a5a70, [-1.95, 0.24, 0]);
  }

  private buildBattery(): void {
    const p = this.addPiece('battery', new THREE.Vector3(), new THREE.Vector3(-0.15, -0.05, 0));
    this.addMesh('battery', p, new THREE.BoxGeometry(2.05, 0.15, 1.2), 0x2f8f5b, [-0.1, 0.3, 0]);
    // Modül ayrımları (görsel)
    for (let i = 0; i < 6; i++) {
      this.addMesh('battery', p, new THREE.BoxGeometry(0.012, 0.02, 1.12), 0x1f5f3c, [-1.02 + i * 0.37 + 0.18, 0.38, 0]);
    }
    this.addMesh('battery', p, new THREE.BoxGeometry(0.12, 0.08, 0.16), 0xff8a1f, [0.95, 0.36, -0.3]);
  }

  private buildPowertrain(): void {
    const inv = this.addPiece('inverter', new THREE.Vector3(), new THREE.Vector3(0, 0.5, 0.05));
    this.addMesh('inverter', inv, new THREE.BoxGeometry(0.48, 0.13, 0.4), 0x4f7fd1, [FX, 0.78, -0.14]);
    this.addMesh('inverter', inv, new THREE.BoxGeometry(0.44, 0.02, 0.36), 0x6e9be6, [FX, 0.855, -0.14]);
    for (const dz of [-0.26, -0.14, -0.02]) {
      const c = new THREE.CylinderGeometry(0.02, 0.02, 0.06, 10);
      c.rotateX(Math.PI / 2);
      this.addMesh('inverter', inv, c, 0xff8a1f, [FX + 0.27, 0.76, dz]);
    }

    const mot = this.addPiece('motor', new THREE.Vector3(), new THREE.Vector3(0.05, 0.12, -0.42));
    const body = new THREE.CylinderGeometry(0.19, 0.19, 0.38, 32);
    body.rotateX(Math.PI / 2);
    this.addMesh('motor', mot, body, 0x8894a6, [FX, 0.47, -0.22], { metal: 0.55 });
    for (const dz of [-0.42, -0.02]) {
      const cap = new THREE.CylinderGeometry(0.17, 0.17, 0.04, 32);
      cap.rotateX(Math.PI / 2);
      this.addMesh('motor', mot, cap, 0x5f6b7d, [FX, 0.47, dz], { metal: 0.6 });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.addMesh('motor', mot, new THREE.BoxGeometry(0.03, 0.03, 0.34), 0x6d7a8d, [FX + Math.cos(a) * 0.195, 0.47 + Math.sin(a) * 0.195, -0.22], {
        metal: 0.5,
      });
    }

    const gb = this.addPiece('gearbox', new THREE.Vector3(), new THREE.Vector3(0, 0.12, 0.3));
    this.addMesh('gearbox', gb, new THREE.BoxGeometry(0.3, 0.36, 0.2), 0x6d7b8f, [FX, 0.43, 0.1], { metal: 0.5 });
    const gear = new THREE.CylinderGeometry(0.12, 0.12, 0.03, 24);
    gear.rotateX(Math.PI / 2);
    this.addMesh('gearbox', gb, gear, 0x9aa7b8, [FX, 0.5, 0.215], { metal: 0.7 });

    const dif = this.addPiece('differential', new THREE.Vector3(), new THREE.Vector3(0, -0.02, 0.3));
    this.addMesh('differential', dif, new THREE.SphereGeometry(0.125, 24, 16), 0xb08d57, [FX, R, 0.1], { metal: 0.6 });
    const shaft = new THREE.CylinderGeometry(0.022, 0.022, 1.32, 10);
    shaft.rotateX(Math.PI / 2);
    this.addMesh('differential', dif, shaft, 0xb08d57, [FX, R, 0], { metal: 0.6 });
  }

  private buildCooling(): void {
    const p = this.addPiece('cooling', new THREE.Vector3(), new THREE.Vector3(0.5, 0.05, 0));
    this.addMesh('cooling', p, new THREE.BoxGeometry(0.06, 0.38, 1.05), 0x3a9ec2, [2.0, 0.52, 0]);
    for (let i = 0; i < 9; i++) {
      this.addMesh('cooling', p, new THREE.BoxGeometry(0.065, 0.36, 0.008), 0x2b7d9c, [2.0, 0.52, -0.48 + i * 0.12]);
    }
    const fan = new THREE.CylinderGeometry(0.16, 0.16, 0.04, 24);
    fan.rotateZ(Math.PI / 2);
    this.addMesh('cooling', p, fan, 0x2a3647, [1.94, 0.52, 0.18]);
  }

  private buildWheelsAndBrakes(): void {
    const hubs: Array<[number, number]> = [
      [FX, HALF_TRACK],
      [FX, -HALF_TRACK],
      [RX, HALF_TRACK],
      [RX, -HALF_TRACK],
    ];
    for (const [x, z] of hubs) {
      const s = Math.sign(z);
      const p = this.addPiece('wheels', new THREE.Vector3(x, R, z), new THREE.Vector3(0, 0, s * 0.55));
      // Dönen kısım ayrı grupta: etiket tekerle birlikte dönmesin.
      const spin = new THREE.Group();
      p.obj.add(spin);
      this.wheelSpins.push(spin);
      const tire = new THREE.CylinderGeometry(R, R, 0.215, 40);
      tire.rotateX(Math.PI / 2);
      this.addMesh('wheels', p, tire, 0x1b1f26, [0, 0, 0], { metal: 0.05, rough: 0.9, parent: spin });
      const side = new THREE.TorusGeometry(R - 0.03, 0.03, 10, 40);
      this.addMesh('wheels', p, side, 0x22272f, [0, 0, s * 0.1], { metal: 0.05, rough: 0.9, parent: spin });
      const rim = new THREE.CylinderGeometry(0.2, 0.2, 0.222, 28);
      rim.rotateX(Math.PI / 2);
      this.addMesh('wheels', p, rim, 0x9aa7b8, [0, 0, 0], { metal: 0.75, rough: 0.35, parent: spin });
      for (let i = 0; i < 5; i++) {
        const spoke = new THREE.BoxGeometry(0.36, 0.045, 0.03);
        const m = this.addMesh('wheels', p, spoke, 0xd5dde8, [0, 0, s * 0.113], { metal: 0.8, rough: 0.3, parent: spin });
        m.rotation.z = (i / 5) * Math.PI;
      }
    }
    // Frenler: ilk parça sol arka (kameraya bakan taraf) — etiketi orada durur.
    const brakeHubs: Array<[number, number]> = [
      [RX, HALF_TRACK],
      [FX, HALF_TRACK],
      [FX, -HALF_TRACK],
      [RX, -HALF_TRACK],
    ];
    for (const [x, z] of brakeHubs) {
      const s = Math.sign(z);
      const p = this.addPiece('brakes', new THREE.Vector3(x, R, z - s * 0.15), new THREE.Vector3(0, 0, s * 0.3));
      const disc = new THREE.CylinderGeometry(0.15, 0.15, 0.03, 28);
      disc.rotateX(Math.PI / 2);
      this.addMesh('brakes', p, disc, 0x8a8f98, [0, 0, 0], { metal: 0.85, rough: 0.35 });
      this.addMesh('brakes', p, new THREE.BoxGeometry(0.09, 0.13, 0.07), 0xc0392b, [-0.11, 0.07, 0]);
    }
  }

  private buildBody(): void {
    const p = this.addPiece('body', new THREE.Vector3(), new THREE.Vector3(0, 1.05, 0));

    // Alt gövde: yan profil (teker kemerleri dahil), yuvarlatılmış kenarlarla ekstrüzyon.
    const yb = 0.24;
    const ar = 0.43;
    const th = Math.asin((yb - R) / ar);
    const s = new THREE.Shape();
    s.moveTo(-2.16, yb + 0.06);
    s.quadraticCurveTo(-2.17, yb, -2.05, yb);
    s.lineTo(RX - ar * Math.cos(th), yb);
    s.absarc(RX, R, ar, Math.PI - th, th, true);
    s.lineTo(FX - ar * Math.cos(th), yb);
    s.absarc(FX, R, ar, Math.PI - th, th, true);
    s.lineTo(2.05, yb);
    s.quadraticCurveTo(2.2, yb, 2.22, yb + 0.12);
    s.lineTo(2.25, 0.55);
    s.quadraticCurveTo(2.24, 0.74, 2.05, 0.8);
    s.quadraticCurveTo(1.55, 0.88, 1.05, 0.98);
    s.lineTo(-1.95, 1.02);
    s.quadraticCurveTo(-2.2, 1.0, -2.24, 0.82);
    s.lineTo(-2.2, 0.45);
    s.quadraticCurveTo(-2.18, yb + 0.1, -2.16, yb + 0.06);
    const shellGeom = new THREE.ExtrudeGeometry(s, {
      depth: 1.6,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 3,
      curveSegments: 24,
    });
    shellGeom.translate(0, 0, -0.8);
    const shell = this.addMesh('body', p, shellGeom, 0x7db4ff, [0, 0, 0], { opacity: 0.12, transparent: true, rough: 0.3 });
    shell.renderOrder = 2;
    this.shellMeshes.push(shell);

    // Kabin camı
    const c = new THREE.Shape();
    c.moveTo(1.05, 0.98);
    c.quadraticCurveTo(0.55, 1.38, 0.15, 1.5);
    c.lineTo(-1.45, 1.49);
    c.quadraticCurveTo(-1.85, 1.47, -2.0, 1.02);
    c.lineTo(1.05, 0.98);
    const glassGeom = new THREE.ExtrudeGeometry(c, {
      depth: 1.36,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 3,
      curveSegments: 20,
    });
    glassGeom.translate(0, 0, -0.68);
    const glass = this.addMesh('body', p, glassGeom, 0x6fa8dc, [0, 0, 0], { opacity: 0.16, transparent: true, rough: 0.1, metal: 0.1 });
    glass.renderOrder = 3;
    this.glassMeshes.push(glass);

    // Tavan, farlar, stoplar, aynalar
    const roof = this.addMesh('body', p, new THREE.BoxGeometry(1.5, 0.035, 1.38), 0x7db4ff, [-0.66, 1.53, 0], { opacity: 0.12, transparent: true });
    roof.renderOrder = 2;
    this.shellMeshes.push(roof);
    for (const z of [0.55, -0.55]) {
      this.addMesh('body', p, new THREE.BoxGeometry(0.06, 0.08, 0.34), 0xffffff, [2.23, 0.66, z], { emissive: 0xbfd9ff });
      this.addMesh('body', p, new THREE.BoxGeometry(0.05, 0.08, 0.3), 0xff3b3b, [-2.24, 0.86, z * 1.08], { emissive: 0x801010 });
      const mirror = this.addMesh('body', p, new THREE.BoxGeometry(0.1, 0.07, 0.15), 0x7db4ff, [0.95, 1.06, z * 1.7], { opacity: 0.12, transparent: true });
      this.shellMeshes.push(mirror);
    }

    this.bodyEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(shellGeom, 22),
      new THREE.LineBasicMaterial({ color: 0x7fb2ff, transparent: true, opacity: 0.45 }),
    );
    p.obj.add(this.bodyEdges);

    // Aerodinamik eklentiler (kademeye göre görünür)
    const aero = 0xf5a524;
    const blade = this.addMesh('body', p, new THREE.BoxGeometry(0.3, 0.03, 1.55), aero, [-2.05, 1.7, 0], { parent: this.wing, emissive: 0x4a3000 });
    blade.rotation.z = 0.12;
    for (const z of [0.45, -0.45]) this.addMesh('body', p, new THREE.BoxGeometry(0.05, 0.22, 0.03), aero, [-2.0, 1.58, z], { parent: this.wing });
    this.addMesh('body', p, new THREE.BoxGeometry(0.34, 0.02, 1.7), aero, [2.26, 0.22, 0], { parent: this.wing, emissive: 0x4a3000 });
    p.obj.add(this.wing);
    this.underbody = this.addMesh('body', p, new THREE.BoxGeometry(3.6, 0.012, 1.38), 0x1f8fb8, [0, 0.16, 0]);
  }

  // --------------------------------------------------------------- akışlar

  private buildFlows(): void {
    const a = (part: PartId, piece: number, x: number, y: number, z: number): Anchor => ({ part, piece, local: new THREE.Vector3(x, y, z) });
    const defs: Array<[FlowKind, Anchor[], number]> = [
      ['dc', [a('battery', 0, 0.95, 0.4, -0.3), a('battery', 0, 1.12, 0.46, -0.3), a('inverter', 0, 1.2, 0.72, -0.24)], 8],
      ['ac', [a('inverter', 0, FX, 0.71, -0.2), a('motor', 0, FX, 0.66, -0.22)], 3],
      ['mech', [a('motor', 0, FX, 0.47, -0.02), a('gearbox', 0, FX, 0.43, 0.1), a('differential', 0, FX, R, 0.1), a('wheels', 0, 0, 0, -0.12)], 8],
      ['mech', [a('differential', 0, FX, R, 0.1), a('wheels', 1, 0, 0, 0.12)], 6],
      ['heatMotor', [a('motor', 0, FX + 0.2, 0.47, -0.22), a('cooling', 0, 1.78, 0.45, -0.25), a('cooling', 0, 1.97, 0.45, -0.25)], 5],
      ['heatInverter', [a('inverter', 0, FX + 0.25, 0.8, -0.1), a('cooling', 0, 1.78, 0.8, 0.05), a('cooling', 0, 1.97, 0.64, 0.15)], 5],
      ['heatBattery', [a('battery', 0, 0.93, 0.32, 0.42), a('cooling', 0, 1.5, 0.3, 0.45), a('cooling', 0, 1.97, 0.4, 0.42)], 6],
    ];
    const pGeom = new THREE.SphereGeometry(0.034, 12, 10);
    for (const [kind, anchors, count] of defs) {
      const tube = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshBasicMaterial({ color: FLOW_COLORS[kind], transparent: true, opacity: 0.3, depthWrite: false }),
      );
      tube.renderOrder = 4;
      this.scene.add(tube);
      const particles: THREE.Mesh[] = [];
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(pGeom, new THREE.MeshBasicMaterial({ color: FLOW_COLORS[kind], transparent: true, opacity: 0.95 }));
        m.renderOrder = 5;
        this.scene.add(m);
        particles.push(m);
      }
      this.flows.push({ kind, anchors, tube, particles, offset: 0, pts: [], lengths: [], total: 1 });
    }
  }

  private anchorWorld(an: Anchor): THREE.Vector3 {
    const piece = this.parts.get(an.part)?.pieces[an.piece];
    if (!piece) return an.local.clone();
    return piece.obj.localToWorld(an.local.clone());
  }

  private rebuildFlowGeometry(): void {
    for (const f of this.flows) {
      f.pts = f.anchors.map((an) => this.anchorWorld(an));
      f.lengths = [];
      f.total = 0;
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 1; i < f.pts.length; i++) {
        const d = f.pts[i].distanceTo(f.pts[i - 1]);
        f.lengths.push(d);
        f.total += d;
        path.add(new THREE.LineCurve3(f.pts[i - 1], f.pts[i]));
      }
      f.total = Math.max(f.total, 1e-6);
      f.tube.geometry.dispose();
      f.tube.geometry = new THREE.TubeGeometry(path, 12 * (f.pts.length - 1), f.kind === 'mech' || f.kind === 'dc' ? 0.026 : 0.018, 8, false);
    }
  }

  private pointOn(f: Flow, u: number): THREE.Vector3 {
    let d = (((u % 1) + 1) % 1) * f.total;
    for (let i = 0; i < f.lengths.length; i++) {
      if (d <= f.lengths[i]) return f.pts[i].clone().lerp(f.pts[i + 1], f.lengths[i] > 0 ? d / f.lengths[i] : 0);
      d -= f.lengths[i];
    }
    return f.pts[f.pts.length - 1].clone();
  }

  // ------------------------------------------------------------ dış arayüz

  setActive(on: boolean): void {
    this.active = on;
    this.labelRenderer.domElement.style.display = on ? '' : 'none';
  }

  setVehicle(veh: VehicleConfig, stock: VehicleConfig): void {
    this.wing.visible = veh.aero.liftCoeffRear < -0.1;
    if (this.underbody) this.underbody.visible = veh.aero.cd < stock.aero.cd - 0.005 || this.wing.visible;
    this.liquidBatteryCooling = veh.cooling.battConductanceWPerK > stock.cooling.battConductanceWPerK * 2;
  }

  setSelected(part: PartId | null): void {
    this.selected = part;
    if (part) {
      const c = this.partCenter(part);
      if (c) this.focusTarget.copy(c);
    } else {
      this.focusTarget.copy(DEFAULT_TARGET);
    }
  }

  setLive(live: SceneLive): void {
    this.live = live;
  }

  setLabels(texts: Partial<Record<PartId, string>>): void {
    this.labelTexts = texts;
    for (const [id, r] of this.parts) {
      const t = texts[id];
      const html = t ? `<b>${PART_LABELS[id]}</b>${t}` : '';
      if (r.labelEl.innerHTML !== html) r.labelEl.innerHTML = html;
    }
  }

  setLabelsVisible(on: boolean): void {
    this.labelsOn = on;
  }

  setFocusMode(on: boolean): void {
    this.focusOn = on;
  }

  setExploded(on: boolean): void {
    this.explodeTarget = on ? 1 : 0;
  }

  setBodyMode(mode: BodyMode): void {
    this.bodyMode = mode;
    for (const m of this.shellMeshes) {
      const info = m.userData as unknown as MeshInfo;
      info.baseColor.setHex(mode === 'solid' ? 0xc9d2de : 0x7db4ff);
      info.baseOpacity = mode === 'solid' ? 1 : 0.12;
      info.alwaysTransparent = mode !== 'solid';
    }
    for (const m of this.glassMeshes) {
      const info = m.userData as unknown as MeshInfo;
      info.baseColor.setHex(mode === 'solid' ? 0x22364d : 0x6fa8dc);
      info.baseOpacity = mode === 'solid' ? 0.7 : 0.16;
    }
    if (this.bodyEdges) this.bodyEdges.visible = mode === 'xray';
  }

  resetView(): void {
    this.selected = null;
    this.userZoomed = false;
    this.focusTarget.copy(DEFAULT_TARGET);
    this.camera.position.copy(DEFAULT_CAMERA);
    this.controls.target.copy(DEFAULT_TARGET);
    this.camera.position.copy(DEFAULT_TARGET).add(DEFAULT_CAMERA.clone().sub(DEFAULT_TARGET).setLength(this.fitDistance()));
    this.controls.update();
  }

  /**
   * Aracın tamamını (patlatılmış görünümde ayrılan parçalar dahil) o anki bakış açısı ve ekran
   * oranıyla görüntüye sığdıran kamera uzaklığı. Aracın kutusunun 8 köşesi ekrana yansıtılır;
   * en dıştaki köşe kenara %10 pay kalacak şekilde uzaklık ayarlanır.
   */
  private fitDistance(): number {
    const k = this.explodeK;
    const min = new THREE.Vector3(-2.32, 0, -0.95 - 0.55 * k);
    const max = new THREE.Vector3(2.32 + 0.5 * k, 1.75 + 1.05 * k, 0.95 + 0.55 * k);
    const target = this.controls.target;
    const dir = this.camera.position.clone().sub(target).normalize();
    const cam = this.fitCam;
    cam.fov = this.camera.fov;
    cam.aspect = this.camera.aspect;
    cam.near = this.camera.near;
    cam.far = this.camera.far;
    cam.updateProjectionMatrix();
    let d = this.camera.position.distanceTo(target);
    const corner = new THREE.Vector3();
    for (let it = 0; it < 6; it++) {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      let m = 0;
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(cam);
        m = Math.max(m, Math.abs(corner.x), Math.abs(corner.y));
      }
      d *= Math.min(2, Math.max(0.5, m / 0.9));
    }
    return THREE.MathUtils.clamp(d, this.controls.minDistance, this.controls.maxDistance);
  }

  get selectedPart(): PartId | null {
    return this.selected;
  }

  /** Bir parçanın (ilk gövdesinin) ekran koordinatı — test ve otomatik deneme için. */
  screenPosition(part: PartId): { x: number; y: number } | null {
    const r = this.parts.get(part);
    if (!r || r.meshes.length === 0) return null;
    const c = new THREE.Box3().expandByObject(r.meshes[0]).getCenter(new THREE.Vector3()).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((c.x + 1) / 2) * rect.width, y: rect.top + ((1 - c.y) / 2) * rect.height };
  }

  // -------------------------------------------------------------- yardımcı

  private partCenter(part: PartId): THREE.Vector3 | null {
    const r = this.parts.get(part);
    if (!r || r.meshes.length === 0) return null;
    this.scene.updateMatrixWorld();
    const box = new THREE.Box3();
    for (const m of r.meshes) if (m.visible && m.parent?.visible !== false) box.expandByObject(m);
    if (box.isEmpty()) return null;
    return box.getCenter(new THREE.Vector3());
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w === 0 || h === 0) return;
    // Tarayıcı yakınlaştırması ya da başka ekrana geçiş piksel oranını değiştirebilir; çizim tamponu keskin kalsın.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.labelRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private pick(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false).filter((h) => {
      let o: THREE.Object3D | null = h.object;
      while (o) {
        if (!o.visible) return false;
        o = o.parent;
      }
      return true;
    });
    if (hits.length === 0) {
      this.onSelect(null);
      return;
    }
    // Saydam gövdenin arkasındaki iç parçayı tercih et (katı gövdede gövdenin kendisi seçilir).
    const inner = this.bodyMode === 'solid' ? null : hits.find((h) => (h.object.userData as unknown as MeshInfo).part !== 'body');
    const part = ((inner ?? hits[0]).object.userData as unknown as MeshInfo).part;
    this.onSelect(part);
  }

  private setOpacity(mat: THREE.MeshStandardMaterial, op: number, forceTransparent: boolean): void {
    const transparent = forceTransparent || op < 0.999;
    if (mat.transparent !== transparent) {
      mat.transparent = transparent;
      mat.needsUpdate = true;
    }
    mat.opacity = op;
    mat.depthWrite = !transparent;
  }

  private applyVisuals(time: number): void {
    const live = this.live;
    const pulse = 0.4 + 0.35 * Math.sin(time * 6);
    const tempFrac: Partial<Record<PartId, number>> = live
      ? { motor: live.motorTemp, inverter: live.inverterTemp, battery: live.batteryTemp, brakes: live.brakeTemp }
      : {};
    const fading = this.focusOn && this.selected != null;
    for (const [id, r] of this.parts) {
      const faded = fading && id !== this.selected;
      const isSel = id === this.selected;
      const isLim = live?.limiting === id;
      const tf = Math.min(1, Math.max(0, tempFrac[id] ?? 0));
      for (const m of r.meshes) {
        const info = m.userData as unknown as MeshInfo;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (tempFrac[id] != null && info.baseColor.getHex() !== 0xff8a1f) mat.color.copy(info.baseColor).lerp(HOT, tf * 0.85);
        else mat.color.copy(info.baseColor);
        this.setOpacity(mat, info.baseOpacity * (faded ? 0.14 : 1), info.alwaysTransparent || faded);
        if (isLim) {
          mat.emissive.setHex(0xff2d2d);
          mat.emissiveIntensity = pulse;
        } else if (isSel) {
          mat.emissive.copy(SELECT);
          mat.emissiveIntensity = 0.32;
        } else if (info.glow != null) {
          mat.emissive.setHex(info.glow);
          mat.emissiveIntensity = 0.7;
        } else {
          mat.emissiveIntensity = 0;
        }
      }
      // Seçili parça hafifçe büyür.
      const targetScale = isSel && id !== 'body' && id !== 'chassis' ? 1.07 : 1;
      for (const p of r.pieces) {
        const s = p.obj.scale.x + (targetScale - p.obj.scale.x) * 0.15;
        p.obj.scale.setScalar(s);
      }
      // Etiketler
      const text = this.labelTexts[id];
      const wanted = isSel || isLim || (!fading && DEFAULT_LABELS.has(id));
      const showLabel = this.labelsOn && !!text && !(id === 'body' && this.bodyMode === 'hidden') && wanted;
      r.label.visible = showLabel;
      r.labelEl.classList.toggle('sel', isSel);
      r.labelEl.classList.toggle('lim', !!isLim);
    }
    const bodyVisible = this.bodyMode !== 'hidden';
    const body = this.parts.get('body');
    if (body) for (const p of body.pieces) p.obj.visible = bodyVisible;
  }

  private frame(): void {
    const now = performance.now();
    const dt = Math.min((now - this.lastMs) / 1000, 0.1);
    this.lastMs = now;
    if (!this.active) return;
    this.elapsed += dt;
    this.onFrame(dt);
    const live = this.live;

    // Patlatılmış görünüm
    this.explodeK += (this.explodeTarget - this.explodeK) * Math.min(1, dt * 5);
    if (Math.abs(this.explodeTarget - this.explodeK) < 1e-4) this.explodeK = this.explodeTarget;
    for (const r of this.parts.values()) {
      for (const p of r.pieces) p.obj.position.copy(p.base).addScaledVector(p.offset, this.explodeK);
    }
    // Teker dönüşü
    if (live) {
      this.wheelAngle += (live.speedMps / R) * dt;
      for (const spin of this.wheelSpins) spin.rotation.z = -this.wheelAngle;
    }
    // Kamera seçili parçaya yumuşakça döner (bakış açısı korunur).
    if (this.selected) {
      const c = this.partCenter(this.selected);
      if (c) this.focusTarget.copy(c);
    }
    const before = this.controls.target.clone();
    this.controls.target.lerp(this.focusTarget, Math.min(1, dt * 4));
    this.camera.position.add(this.controls.target.clone().sub(before));
    // Araç her ekran boyutunda görüntüye sığsın (seçim yoksa ve kullanıcı yakınlaştırmadıysa).
    if (!this.userZoomed && !this.selected) {
      const off = this.camera.position.clone().sub(this.controls.target);
      const want = this.fitDistance();
      off.setLength(off.length() + (want - off.length()) * Math.min(1, dt * 6));
      this.camera.position.copy(this.controls.target).add(off);
    }

    this.scene.updateMatrixWorld();
    if (Math.abs(this.explodeK - this.flowBuiltK) > 1e-3) {
      this.rebuildFlowGeometry();
      this.flowBuiltK = this.explodeK;
    }
    const fading = this.focusOn && this.selected != null;
    for (const f of this.flows) {
      let v = 0;
      if (live) {
        if (f.kind === 'dc' || f.kind === 'ac') v = live.dcFlow;
        else if (f.kind === 'mech') v = live.mechFlow;
        else if (f.kind === 'heatMotor') v = live.motorHeat;
        else if (f.kind === 'heatInverter') v = live.inverterHeat;
        else v = live.batteryHeat;
      }
      const hidden = f.kind === 'heatBattery' && !this.liquidBatteryCooling;
      const mag = Math.min(1, Math.abs(v));
      const regen = v < 0 && (f.kind === 'dc' || f.kind === 'ac' || f.kind === 'mech');
      const color = regen ? REGEN_COLOR : FLOW_COLORS[f.kind];
      const tubeMat = f.tube.material as THREE.MeshBasicMaterial;
      tubeMat.color.setHex(color);
      tubeMat.opacity = (fading ? 0.12 : 1) * (0.12 + 0.4 * mag);
      f.tube.visible = !hidden;
      f.offset += Math.sign(v) * (0.2 + 1.4 * mag) * dt;
      f.particles.forEach((p, i) => {
        const show = !hidden && mag > 0.015;
        p.visible = show;
        if (!show) return;
        p.position.copy(this.pointOn(f, f.offset + i / f.particles.length));
        p.scale.setScalar(0.6 + 1.3 * mag);
        const mat = p.material as THREE.MeshBasicMaterial;
        mat.color.setHex(color);
        mat.opacity = fading ? 0.25 : 0.95;
      });
    }
    this.applyVisuals(this.elapsed);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
  }
}
