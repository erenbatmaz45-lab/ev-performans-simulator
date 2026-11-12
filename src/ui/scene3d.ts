/**
 * Şematik 3D araç (Three.js): kutular ve silindirler.
 *
 * - Parçalar tıklanabilir (ışın izleme). Saydam gövdeye tıklandığında, ışının altında bir iç
 *   parça varsa o seçilir; yoksa gövde seçilir.
 * - Enerji akışı: batarya → inverter → motor → dişli → diferansiyel → tekerlekler boyunca
 *   hareket eden parçacıklar; hız ve boyut o andaki güçle orantılı, rejenerasyonda yön tersine döner.
 *   Kayıp ısısı motor/inverter → radyatör yönünde kırmızı parçacıklarla gösterilir.
 * - Bütün değerler dışarıdan verilen tek `FullResult` nesnesinden gelir; sahne hesap yapmaz.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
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

/** Canlı oynatmanın sahneye verdiği anlık değerler. */
export interface SceneLive {
  speedMps: number;
  /** −1..1: güç akışı (negatif = rejenerasyon). */
  dcFlow: number;
  mechFlow: number;
  /** 0..1: ısı akışı. */
  motorHeat: number;
  inverterHeat: number;
  batteryHeat: number;
  /** 0..1: sıcaklık renklendirmesi. */
  motorTemp: number;
  inverterTemp: number;
  batteryTemp: number;
  brakeTemp: number;
  limiting: PartId | null;
}

interface FlowPath {
  points: THREE.Vector3[];
  lengths: number[];
  total: number;
  particles: THREE.Mesh[];
  offset: number;
  kind: 'dc' | 'ac' | 'mech' | 'heatMotor' | 'heatInverter' | 'heatBattery';
}

const HOT = new THREE.Color(0xff3b30);

export class Scene3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pickables: THREE.Object3D[] = [];
  private partMeshes = new Map<PartId, THREE.Mesh[]>();
  private baseColors = new Map<THREE.Mesh, THREE.Color>();
  private wheels: THREE.Group[] = [];
  private flows: FlowPath[] = [];
  private selectionBox: THREE.Box3Helper | null = null;
  private selected: PartId | null = null;
  private live: SceneLive | null = null;
  private wing = new THREE.Group();
  private underbody: THREE.Mesh | null = null;
  private battPipes: THREE.Mesh | null = null;
  private lastMs = performance.now();
  private elapsed = 0;
  private active = true;
  private wheelAngle = 0;
  private downPos: { x: number; y: number } | null = null;

  onSelect: (part: PartId) => void = () => undefined;
  /** Her karede çağrılır (dt saniye). */
  onFrame: (dt: number) => void = () => undefined;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.camera = new THREE.PerspectiveCamera(36, 2, 0.1, 100);
    this.camera.position.set(4.9, 3.0, 5.4);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0.1, 0.55, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 14;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.update();

    this.scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x1a2230, 1.25));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(4, 7, 5);
    this.scene.add(sun);
    const grid = new THREE.GridHelper(14, 28, 0x2c394b, 0x1a232e);
    this.scene.add(grid);

    this.build();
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
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  setActive(on: boolean): void {
    this.active = on;
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private addPart(id: PartId, geom: THREE.BufferGeometry, color: number, pos: [number, number, number], opts: { parent?: THREE.Object3D; metal?: number } = {}): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({ color, metalness: opts.metal ?? 0.25, roughness: 0.55 });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(...pos);
    mesh.userData.part = id;
    (opts.parent ?? this.scene).add(mesh);
    this.pickables.push(mesh);
    const list = this.partMeshes.get(id) ?? [];
    list.push(mesh);
    this.partMeshes.set(id, list);
    this.baseColors.set(mesh, new THREE.Color(color));
    return mesh;
  }

  private tube(points: Array<[number, number, number]>, radius: number): THREE.TubeGeometry {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return new THREE.TubeGeometry(curve, 24, radius, 8, false);
  }

  private build(): void {
    const FX = 1.35; // ön aks x
    const RX = -1.35;
    const R = 0.3165;
    const HALF_TRACK = 0.77;

    // Şasi
    this.addPart('chassis', new THREE.BoxGeometry(4.1, 0.05, 1.45), 0x3a4656, [0, 0.19, 0]);
    this.addPart('chassis', new THREE.BoxGeometry(4.1, 0.1, 0.07), 0x465468, [0, 0.24, 0.7]);
    this.addPart('chassis', new THREE.BoxGeometry(4.1, 0.1, 0.07), 0x465468, [0, 0.24, -0.7]);

    // Batarya (zemin altı paket)
    this.addPart('battery', new THREE.BoxGeometry(2.05, 0.15, 1.2), 0x2f8f5b, [-0.1, 0.3, 0]);

    // Motor (enine silindir), dişli kutusu, diferansiyel, akslar
    const motorGeom = new THREE.CylinderGeometry(0.19, 0.19, 0.38, 28);
    motorGeom.rotateX(Math.PI / 2);
    this.addPart('motor', motorGeom, 0x8894a6, [FX, 0.47, -0.22], { metal: 0.5 });
    this.addPart('gearbox', new THREE.BoxGeometry(0.3, 0.36, 0.2), 0x6d7b8f, [FX, 0.43, 0.1], { metal: 0.5 });
    this.addPart('differential', new THREE.SphereGeometry(0.125, 20, 14), 0xb08d57, [FX, R, 0.1], { metal: 0.6 });
    const shaft = new THREE.CylinderGeometry(0.022, 0.022, 1.3, 10);
    shaft.rotateX(Math.PI / 2);
    this.addPart('differential', shaft, 0xb08d57, [FX, R, 0], { metal: 0.6 });

    // Inverter (motorun üstünde)
    this.addPart('inverter', new THREE.BoxGeometry(0.48, 0.13, 0.4), 0x4f7fd1, [FX, 0.78, -0.14]);

    // Soğutma: radyatör + borular
    this.addPart('cooling', new THREE.BoxGeometry(0.06, 0.36, 1.05), 0x3a9ec2, [2.0, 0.52, 0]);
    this.addPart('cooling', this.tube([[1.97, 0.62, 0.15], [1.75, 0.8, 0.05], [1.58, 0.78, -0.1]], 0.018), 0x3a9ec2, [0, 0, 0]);
    this.addPart('cooling', this.tube([[1.97, 0.45, -0.25], [1.75, 0.45, -0.25], [1.55, 0.47, -0.22]], 0.018), 0x3a9ec2, [0, 0, 0]);
    this.battPipes = this.addPart('cooling', this.tube([[1.97, 0.4, 0.42], [1.5, 0.3, 0.45], [0.92, 0.3, 0.42]], 0.018), 0x3a9ec2, [0, 0, 0]);

    // Yüksek gerilim kablosu (seçilemez süs)
    const cable = new THREE.Mesh(
      this.tube([[0.93, 0.36, -0.3], [1.1, 0.55, -0.28], [1.2, 0.76, -0.2]], 0.022),
      new THREE.MeshStandardMaterial({ color: 0xff8a1f, roughness: 0.6 }),
    );
    this.scene.add(cable);

    // Tekerlekler ve frenler
    const positions: Array<[number, number]> = [
      [FX, HALF_TRACK],
      [FX, -HALF_TRACK],
      [RX, HALF_TRACK],
      [RX, -HALF_TRACK],
    ];
    for (const [x, z] of positions) {
      const g = new THREE.Group();
      g.position.set(x, R, z);
      this.scene.add(g);
      const tire = new THREE.CylinderGeometry(R, R, 0.215, 32);
      tire.rotateX(Math.PI / 2);
      this.addPart('wheels', tire, 0x1b1f26, [0, 0, 0], { parent: g, metal: 0.05 });
      const rim = new THREE.CylinderGeometry(0.2, 0.2, 0.225, 20);
      rim.rotateX(Math.PI / 2);
      this.addPart('wheels', rim, 0x9aa7b8, [0, 0, 0], { parent: g, metal: 0.7 });
      this.addPart('wheels', new THREE.BoxGeometry(0.39, 0.05, 0.235), 0xd5dde8, [0, 0, 0], { parent: g, metal: 0.7 });
      this.addPart('wheels', new THREE.BoxGeometry(0.05, 0.39, 0.235), 0xd5dde8, [0, 0, 0], { parent: g, metal: 0.7 });
      this.wheels.push(g);
      const disc = new THREE.CylinderGeometry(0.15, 0.15, 0.03, 24);
      disc.rotateX(Math.PI / 2);
      this.addPart('brakes', disc, 0x8a8f98, [x, R, z - Math.sign(z) * 0.15], { metal: 0.8 });
      this.addPart('brakes', new THREE.BoxGeometry(0.09, 0.13, 0.07), 0xc0392b, [x - 0.11, R + 0.07, z - Math.sign(z) * 0.15]);
    }

    // Aerodinamik gövde (saydam kabuk, yan profilin ekstrüzyonu)
    const shape = new THREE.Shape();
    const profile: Array<[number, number]> = [
      [-2.2, 0.28],
      [-2.26, 0.78],
      [-2.05, 1.02],
      [-1.72, 1.46],
      [0.15, 1.53],
      [1.12, 1.03],
      [2.05, 0.84],
      [2.24, 0.55],
      [2.2, 0.28],
    ];
    shape.moveTo(profile[0][0], profile[0][1]);
    for (let i = 1; i < profile.length; i++) shape.lineTo(profile[i][0], profile[i][1]);
    shape.closePath();
    const bodyGeom = new THREE.ExtrudeGeometry(shape, { depth: 1.76, bevelEnabled: false });
    bodyGeom.translate(0, 0, -0.88);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x7db4ff,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.3,
    });
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    body.userData.part = 'body';
    body.renderOrder = 2;
    this.scene.add(body);
    this.pickables.push(body);
    this.partMeshes.set('body', [body]);
    this.baseColors.set(body, new THREE.Color(0x7db4ff));
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeom, 20),
      new THREE.LineBasicMaterial({ color: 0x6fa6e6, transparent: true, opacity: 0.55 }),
    );
    this.scene.add(edges);

    // Aerodinamik eklentiler (kademeye göre görünür)
    const aeroMat = (): THREE.MeshStandardMaterial =>
      new THREE.MeshStandardMaterial({ color: 0xf5a524, roughness: 0.45, emissive: 0x5a3a00, emissiveIntensity: 0.6 });
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 1.55), aeroMat());
    wingBlade.position.set(-2.05, 1.68, 0);
    const standL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.03), aeroMat());
    standL.position.set(-2.02, 1.56, 0.45);
    const standR = standL.clone();
    standR.position.z = -0.45;
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 1.7), aeroMat());
    splitter.position.set(2.24, 0.22, 0);
    this.wing.add(wingBlade, standL, standR, splitter);
    for (const m of this.wing.children) {
      m.userData.part = 'body';
      this.pickables.push(m);
    }
    this.scene.add(this.wing);
    this.underbody = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.012, 1.42), new THREE.MeshStandardMaterial({ color: 0x1f6f8f, roughness: 0.5 }));
    this.underbody.position.set(0, 0.14, 0);
    this.underbody.userData.part = 'body';
    this.pickables.push(this.underbody);
    this.scene.add(this.underbody);
  }

  private makeFlow(kind: FlowPath['kind'], pts: Array<[number, number, number]>, color: number, count: number): void {
    const points = pts.map((p) => new THREE.Vector3(...p));
    const lengths: number[] = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      const d = points[i].distanceTo(points[i - 1]);
      lengths.push(d);
      total += d;
    }
    const particles: THREE.Mesh[] = [];
    const geom = new THREE.SphereGeometry(0.03, 10, 8);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }));
      m.renderOrder = 3;
      this.scene.add(m);
      particles.push(m);
    }
    this.flows.push({ points, lengths, total, particles, offset: 0, kind });
  }

  private buildFlows(): void {
    const R = 0.3165;
    this.makeFlow('dc', [[0.93, 0.4, -0.3], [1.1, 0.58, -0.28], [1.22, 0.8, -0.2]], 0xffc247, 6);
    this.makeFlow('ac', [[1.35, 0.72, -0.18], [1.35, 0.62, -0.22]], 0xff8a3d, 2);
    this.makeFlow('mech', [[1.35, 0.47, -0.02], [1.35, 0.43, 0.1], [1.35, R, 0.1], [1.35, R, 0.66]], 0x4fe08f, 6);
    this.makeFlow('mech', [[1.35, R, 0.1], [1.35, R, -0.66]], 0x4fe08f, 5);
    this.makeFlow('heatMotor', [[1.55, 0.47, -0.22], [1.75, 0.45, -0.25], [1.97, 0.45, -0.25]], 0xff5a5a, 4);
    this.makeFlow('heatInverter', [[1.58, 0.78, -0.1], [1.75, 0.8, 0.05], [1.97, 0.62, 0.15]], 0xff5a5a, 4);
    this.makeFlow('heatBattery', [[0.92, 0.3, 0.42], [1.5, 0.3, 0.45], [1.97, 0.4, 0.42]], 0xff5a5a, 6);
  }

  private pointOn(f: FlowPath, u: number): THREE.Vector3 {
    let d = (((u % 1) + 1) % 1) * f.total;
    for (let i = 0; i < f.lengths.length; i++) {
      if (d <= f.lengths[i]) return f.points[i].clone().lerp(f.points[i + 1], d / f.lengths[i]);
      d -= f.lengths[i];
    }
    return f.points[f.points.length - 1].clone();
  }

  /** Araç yapılandırmasına bağlı görsel öğeler (kanat, alt kaplama, batarya soğutma borusu). */
  setVehicle(veh: VehicleConfig, stock: VehicleConfig): void {
    this.wing.visible = veh.aero.liftCoeffRear < -0.1;
    if (this.underbody) this.underbody.visible = veh.aero.cd < stock.aero.cd - 0.005 || veh.aero.liftCoeffRear < -0.1;
    if (this.battPipes) this.battPipes.visible = veh.cooling.battConductanceWPerK > stock.cooling.battConductanceWPerK * 2;
    const flowBatt = this.flows.find((f) => f.kind === 'heatBattery');
    if (flowBatt) for (const p of flowBatt.particles) p.visible = this.battPipes?.visible ?? false;
  }

  setSelected(part: PartId | null): void {
    this.selected = part;
    if (this.selectionBox) {
      this.scene.remove(this.selectionBox);
      this.selectionBox.dispose();
      this.selectionBox = null;
    }
    if (!part) return;
    const meshes = this.partMeshes.get(part);
    if (!meshes || meshes.length === 0) return;
    const box = new THREE.Box3();
    for (const m of meshes) box.expandByObject(m);
    box.expandByScalar(0.02);
    this.selectionBox = new THREE.Box3Helper(box, new THREE.Color(0x3fb6ff));
    this.scene.add(this.selectionBox);
  }

  setLive(live: SceneLive): void {
    this.live = live;
  }

  private pick(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false).filter((h) => h.object.visible);
    if (hits.length === 0) return;
    // Saydam gövdenin arkasındaki iç parçayı tercih et.
    const inner = hits.find((h) => h.object.userData.part !== 'body');
    const part = (inner ?? hits[0]).object.userData.part as PartId;
    this.onSelect(part);
  }

  /** Bir parçanın (ilk gövdesinin) ekran koordinatı — test ve etiketleme için. */
  screenPosition(part: PartId): { x: number; y: number } | null {
    const meshes = this.partMeshes.get(part);
    if (!meshes || meshes.length === 0) return null;
    const box = new THREE.Box3().expandByObject(meshes[0]);
    const c = box.getCenter(new THREE.Vector3()).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((c.x + 1) / 2) * rect.width, y: rect.top + ((1 - c.y) / 2) * rect.height };
  }

  private tint(part: PartId, frac: number): void {
    const meshes = this.partMeshes.get(part);
    if (!meshes) return;
    const f = Math.min(1, Math.max(0, frac));
    for (const m of meshes) {
      const base = this.baseColors.get(m);
      const mat = m.material as THREE.MeshStandardMaterial;
      if (base) mat.color.copy(base).lerp(HOT, f * 0.85);
    }
  }

  private frame(): void {
    const now = performance.now();
    const dt = Math.min((now - this.lastMs) / 1000, 0.1);
    this.lastMs = now;
    if (!this.active) return;
    this.elapsed += dt;
    this.onFrame(dt);
    const live = this.live;
    const time = this.elapsed;
    if (live) {
      // Tekerlek dönüşü
      this.wheelAngle += (live.speedMps / 0.3165) * dt;
      for (const w of this.wheels) w.rotation.z = -this.wheelAngle;
      // Sıcaklık renkleri
      this.tint('motor', live.motorTemp);
      this.tint('inverter', live.inverterTemp);
      this.tint('battery', live.batteryTemp);
      this.tint('brakes', live.brakeTemp);
      // Darboğaz vurgusu (kırmızı nabız)
      const pulse = 0.35 + 0.3 * Math.sin(time * 6);
      for (const [id, meshes] of this.partMeshes) {
        for (const m of meshes) {
          const mat = m.material as THREE.MeshStandardMaterial;
          if (id === live.limiting) {
            mat.emissive.setHex(0xff2d2d);
            mat.emissiveIntensity = pulse;
          } else {
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }
        }
      }
      // Enerji ve ısı akışı
      for (const f of this.flows) {
        let v = 0;
        if (f.kind === 'dc' || f.kind === 'ac') v = live.dcFlow;
        else if (f.kind === 'mech') v = live.mechFlow;
        else if (f.kind === 'heatMotor') v = live.motorHeat;
        else if (f.kind === 'heatInverter') v = live.inverterHeat;
        else v = live.batteryHeat;
        const mag = Math.abs(v);
        f.offset += Math.sign(v) * (0.25 + 1.5 * mag) * dt;
        const hiddenByConfig = f.kind === 'heatBattery' && !(this.battPipes?.visible ?? false);
        f.particles.forEach((p, i) => {
          const show = mag > 0.015 && !hiddenByConfig;
          p.visible = show;
          if (!show) return;
          p.position.copy(this.pointOn(f, f.offset + i / f.particles.length));
          const s = 0.55 + 1.1 * Math.min(1, mag);
          p.scale.setScalar(s);
          if (f.kind === 'mech' || f.kind === 'dc' || f.kind === 'ac') {
            const mat = p.material as THREE.MeshBasicMaterial;
            if (v < 0) mat.color.setHex(0x58a6ff);
            else mat.color.setHex(f.kind === 'mech' ? 0x4fe08f : f.kind === 'dc' ? 0xffc247 : 0xff8a3d);
          }
        });
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  get selectedPart(): PartId | null {
    return this.selected;
  }
}
