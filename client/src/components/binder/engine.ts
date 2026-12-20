// The notebook in WebGL: card covers and pages on a wire coil, pages that bend as they turn,
// and the modes that act on them (turn, stick, orbit, fan).

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  BinderStore,
  COIL_PITCH,
  COVER_D,
  COVER_T,
  DZ,
  GUT,
  MARGIN,
  PAGE_COUNT,
  PAGE_H,
  PAGE_W,
  PIVOT_Z,
  RING_R,
  SECTION_START,
  SIDE_COUNT,
  TAB_OUT,
  newId,
  sectionOfSide,
  type LayoutSource,
  type Scrap,
} from "./model";
import { PAPER } from "@/components/landing/PaperObjects";
import { getDef, rng } from "./scraps";
import { COVER_HOLE_IN, HOLE_YS, SURFACE_H, SURFACE_W, Surface, hitTest, uvToSide, type Hit } from "./surface";

export type Mode = "turn" | "stick" | "orbit";

export interface EngineState {
  mode: Mode;
  closed: boolean;
  fanned: boolean;
  selectedId: string | null;
  section: number;
  canUndo: boolean;
}

export type ScrapOp = "rotL" | "rotR" | "smaller" | "larger" | "forward" | "backward" | "remove";

// ---------- layout constants ----------

const SEG = 44;
/** The covers start where the pages do and stand a little proud of them on the other three sides. */
const COVER_LEFT = GUT;
const COVER_RIGHT = GUT + PAGE_W + 0.025;
const COVER_W = COVER_RIGHT - COVER_LEFT;
const COVER_H = PAGE_H + 0.04;
/** The coil's axis runs through the middle of the closed book; everything turns around it. */
const AXIS_Z = COVER_D - COVER_T / 2;
const COVER_CLOSED_Z = AXIS_Z + COVER_D;
const WIRE_R = 0.0026;
/** How far a point on the coil drops for each radian it goes round. */
const COIL_DROP = COIL_PITCH / (Math.PI * 2);
/** A turned page has slid this far down the coil. */
const LEFT_DROP = COIL_DROP * Math.PI;
/** The covers' holes sit this far round the coil from the pages' plane. */
const COVER_HOLE_A = Math.atan2(COVER_D, COVER_HOLE_IN + GUT);
const PAGE_REACH = GUT + PAGE_W;
const FOV = 28;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** The other face of the same sheet: sides 1 and 2 are page 0, and so on. Covers have none. */
const oppositeSide = (side: number) => (side <= 0 || side >= SIDE_COUNT - 1 ? null : side % 2 === 1 ? side + 1 : side - 1);

// ---------- materials ----------

/** Kraft board for the covers: warm card with fibres and an uneven tone, punched for the coil. */
function coverTexture(label: boolean): HTMLCanvasElement {
  const P = 900;
  const c = document.createElement("canvas");
  c.width = Math.round(COVER_W * P);
  c.height = Math.round(COVER_H * P);
  const ctx = c.getContext("2d")!;
  const W = c.width;
  const H = c.height;
  const r = rng(label ? 17 : 29);
  ctx.fillStyle = "#b38c58";
  ctx.fillRect(0, 0, W, H);
  // Uneven tone: big soft blotches, lighter and darker.
  for (let i = 0; i < 40; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = (0.08 + r() * 0.25) * W;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const tone = r() < 0.5 ? "255,236,200" : "90,60,25";
    g.addColorStop(0, `rgba(${tone},${0.03 + r() * 0.05})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // Fibres.
  for (let i = 0; i < 5200; i++) {
    const x = r() * W;
    const y = r() * H;
    const a = r() * Math.PI;
    const len = 3 + r() * 14;
    ctx.strokeStyle = r() < 0.6 ? `rgba(70,45,15,${0.06 + r() * 0.1})` : `rgba(255,240,210,${0.08 + r() * 0.12})`;
    ctx.lineWidth = 0.6 + r() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  // Scuffed, slightly darker edges.
  const e = 0.03 * W;
  for (const [x0, y0, x1, y1] of [
    [0, 0, 0, e],
    [0, H, 0, H - e],
    [W, 0, W - e, 0],
  ]) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(60,38,12,0.22)");
    g.addColorStop(1, "rgba(60,38,12,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  if (label) {
    // A plain paper label, stuck on a touch crooked.
    const lw = 0.5 * W;
    const lh = 0.17 * H;
    ctx.save();
    ctx.translate(0.56 * W, 0.2 * H);
    ctx.rotate(-0.008);
    ctx.shadowColor = "rgba(40,25,5,0.35)";
    ctx.shadowBlur = 0.006 * W;
    ctx.shadowOffsetY = 0.002 * W;
    ctx.fillStyle = "#f1eee6";
    ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(29,29,27,0.75)";
    ctx.lineWidth = 0.0025 * W;
    ctx.strokeRect(-lw / 2 + 0.018 * W, -lh / 2 + 0.018 * W, lw - 0.036 * W, lh - 0.036 * W);
    // The 1Lab mark.
    const s = 0.0026 * W;
    const mx = -lw / 2 + 0.05 * W;
    const my = -lh / 2 + 0.05 * W;
    ctx.fillStyle = "#1d1d1f";
    ctx.fillRect(mx, my, 32 * s, 32 * s);
    ctx.fillStyle = "#f1eee6";
    ctx.fillRect(mx + 14 * s, my + 6 * s, 7 * s, 20 * s);
    ctx.fillStyle = PAPER.vermilion;
    ctx.beginPath();
    ctx.moveTo(mx + 14 * s, my + 6 * s);
    ctx.lineTo(mx + 14 * s, my + 13.5 * s);
    ctx.lineTo(mx + 7.5 * s, my + 13.5 * s);
    ctx.fill();
    ctx.fillStyle = "#1d1d1f";
    ctx.textBaseline = "alphabetic";
    ctx.font = `700 ${0.04 * W}px Inter, sans-serif`;
    ctx.fillText("FIELD ARCHIVE", mx + 40 * s, my + 29 * s);
    ctx.font = `500 ${0.022 * W}px Inter, sans-serif`;
    ctx.fillStyle = "rgba(29,29,27,0.7)";
    const baseY = lh / 2 - 0.05 * W;
    ctx.fillText("NO.", mx, baseY);
    ctx.fillText("KEPT BY", mx + 0.16 * W, baseY);
    ctx.strokeStyle = "rgba(29,29,27,0.45)";
    ctx.lineWidth = 0.0015 * W;
    ctx.beginPath();
    ctx.moveTo(mx + 0.055 * W, baseY + 0.004 * W);
    ctx.lineTo(mx + 0.13 * W, baseY + 0.004 * W);
    ctx.moveTo(mx + 0.28 * W, baseY + 0.004 * W);
    ctx.lineTo(lw / 2 - 0.05 * W, baseY + 0.004 * W);
    ctx.stroke();
    // Handwritten number.
    ctx.fillStyle = "#26324a";
    ctx.font = `italic 500 ${0.04 * W}px Georgia, serif`;
    ctx.fillText("07", mx + 0.07 * W, baseY - 0.002 * W);
    ctx.restore();
  }

  // Holes for the coil.
  const hx = COVER_HOLE_IN * P;
  const top = (COVER_H - PAGE_H) / 2;
  ctx.save();
  for (const hy of HOLE_YS) {
    const y = (top + hy) * P;
    const g = ctx.createRadialGradient(hx, y, 0.008 * P, hx, y, 0.014 * P);
    g.addColorStop(0, "rgba(50,30,8,0.35)");
    g.addColorStop(1, "rgba(50,30,8,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(hx, y, 0.014 * P, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "destination-out";
  for (const hy of HOLE_YS) {
    ctx.beginPath();
    ctx.arc(hx, (top + hy) * P, 0.008 * P, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return c;
}

/** A helix around the coil's axis: one turn per hole, crossing the pages' plane at each hole. */
class CoilCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private a0: number,
    private a1: number,
    private y0: number,
  ) {
    super();
  }
  getPoint(t: number, target = new THREE.Vector3()) {
    const a = this.a0 + (this.a1 - this.a0) * t;
    return target.set(RING_R * Math.cos(a), this.y0 - COIL_DROP * a, AXIS_Z + RING_R * Math.sin(a));
  }
}

// ---------- page geometry ----------

const ROWS = 12;
// Near the coil the paper eases down to the stack: its angle starts at -DRAPE_A and eases to flat.
const DRAPE_A = 0.02;
const DRAPE_L = 0.16;
/** How far the drape lowers a lying page. */
const DRAPE_DROP = (DRAPE_A * DRAPE_L) / 3;
// Paper cockle: a faint shared wave, so stacked pages stay parallel. Zero at the edges, where pages line up.
const COCKLE = 0.0016;

function pageGeometry() {
  const g = new THREE.PlaneGeometry(SURFACE_W, SURFACE_H, SEG, ROWS);
  g.translate(SURFACE_W / 2 + GUT, 0, 0);
  return g;
}

function smoothEdge(d: number, w: number) {
  const t = clamp(d / w, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Height of the paper's wave at distance `s` from the coil's axis and height `y`. */
function cockle(s: number, y: number) {
  const edge =
    smoothEdge(GUT + PAGE_W - s, 0.09) * smoothEdge(PAGE_H / 2 - Math.abs(y), 0.09) * smoothEdge(s - GUT - DRAPE_L, 0.1);
  if (edge <= 0) return 0;
  const w = Math.sin(7.3 * s + 4.1 * y + 1.3) * 0.55 + Math.sin(11.7 * y - 5.2 * s + 0.4) * 0.3 + Math.sin(17 * s + 13 * y) * 0.15;
  return COCKLE * edge * w;
}

/**
 * Bends a page lying along +x from the coil's axis. `theta` turns it over; `bend` curls its free edge;
 * `twist` lets one corner lead (positive: the top corner turns ahead). Lying pages also drape from
 * the coil and carry the cockle; both fade out as the page stands up.
 */
function bendGeometry(g: THREE.BufferGeometry, theta: number, bend: number, offset: number, twist: number) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const ds = SURFACE_W / SEG;
  const L = GUT + SURFACE_W;
  const halfH = SURFACE_H / 2;
  const lie = Math.cos(theta);
  const phiAt = (s: number, v: number) => {
    const u = s / L;
    const d = (s - GUT) / DRAPE_L;
    const drape = d < 1 ? -DRAPE_A * (1 - d) * (1 - d) : 0;
    return theta - bend * Math.pow(u, 1.7) + twist * v * Math.pow(u, 1.4) + lie * drape;
  };
  for (let row = 0; row <= ROWS; row++) {
    const y = pos.getY(row * (SEG + 1));
    const v = y / halfH;
    let x = Math.cos(theta) * GUT;
    let z = Math.sin(theta) * GUT;
    let prevPhi = phiAt(GUT, v);
    for (let i = 0; i <= SEG; i++) {
      const s = GUT + i * ds;
      const phi = phiAt(s, v);
      if (i > 0) {
        const mid = (phi + prevPhi) / 2;
        x += Math.cos(mid) * ds;
        z += Math.sin(mid) * ds;
      }
      prevPhi = phi;
      const off = offset + lie * cockle(s, y);
      const idx = row * (SEG + 1) + i;
      pos.setX(idx, x - Math.sin(phi) * off);
      pos.setZ(idx, z + Math.cos(phi) * off);
    }
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
}

/** A tileable paper-tooth normal map: blurred noise with a few fibres, turned into normals. */
function paperNormalMap(): THREE.CanvasTexture {
  const N = 256;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const ctx = c.getContext("2d")!;
  const r = rng(91);
  const h = new Float32Array(N * N);
  for (let i = 0; i < h.length; i++) h[i] = r();
  // Two box blurs (wrapping) soften the noise into tooth.
  const blur = (src: Float32Array) => {
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let sum = 0;
        for (let k = -1; k <= 1; k++)
          for (let j = -1; j <= 1; j++) sum += src[((y + k + N) % N) * N + ((x + j + N) % N)];
        out[y * N + x] = sum / 9;
      }
    return out;
  };
  let f = blur(blur(h));
  // Fibres: short, faint, mostly along one direction, as in machine-made paper.
  for (let n = 0; n < 260; n++) {
    let fx = r() * N;
    let fy = r() * N;
    const a = (r() - 0.5) * 0.9;
    const len = 6 + r() * 22;
    for (let t = 0; t < len; t++) {
      fx += Math.cos(a);
      fy += Math.sin(a);
      const ix = ((Math.round(fx) % N) + N) % N;
      const iy = ((Math.round(fy) % N) + N) % N;
      f[iy * N + ix] += 0.35;
    }
  }
  f = blur(f);
  const img = ctx.createImageData(N, N);
  const strength = 2.2;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = f[y * N + ((x + 1) % N)] - f[y * N + ((x - 1 + N) % N)];
      const dy = f[((y + 1) % N) * N + x] - f[((y - 1 + N) % N) * N + x];
      let nx = -dx * strength;
      let ny = -dy * strength;
      const len = Math.hypot(nx, ny, 1);
      nx /= len;
      ny /= len;
      const i = (y * N + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len) * 0.5 * 255 + 127;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 12);
  return t;
}

interface PageRig {
  index: number;
  geometry: THREE.BufferGeometry;
  front: THREE.Mesh;
  back: THREE.Mesh;
  angle: number;
  target: number;
  vel: number;
  dragging: boolean;
  fanBend: number;
  /** Corner lead: positive turns the top corner ahead. Eases toward its goal each frame. */
  twist: number;
  /** While dragged: where the page was grabbed, from -1 (bottom) to 1 (top), and the turn's direction. */
  grabV: number;
  dragDir: 1 | -1;
}

interface DragState {
  kind: "cover" | "page" | "scrap" | "pan" | "orbit" | "none";
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
  page?: PageRig;
  pageDir?: 1 | -1;
  scrapId?: string;
  grab?: { dx: number; dy: number };
  tab?: number | null;
  sideHit?: number;
}

// ---------- the engine ----------

export class BinderEngine {
  readonly store: BinderStore;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private pages: PageRig[] = [];
  private surfaces: Surface[] = [];
  private textures: THREE.CanvasTexture[] = [];
  private dirty = new Set<number>();
  private coverPivot = new THREE.Group();
  private coverAngle = 0;
  private coverTarget = 0;
  private coverVel = 0;
  private coverDragging = false;
  private pickables: THREE.Object3D[] = [];
  private coverMeshes = new Set<THREE.Object3D>();
  private mode: Mode = "turn";
  private fanned = false;
  private fanReturn = 0;
  private selectedId: string | null = null;
  private drag: DragState | null = null;
  /** Pointers currently down, for two-finger pinch and pan. */
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; zoom: number; midX: number; midY: number } | null = null;
  private raf = 0;
  private last = performance.now();
  private reduce: boolean;
  private timers: number[] = [];
  private disposed = false;
  private insets = { top: 0, bottom: 0 };
  // Camera: current values ease toward goals.
  private cam = { az: 0, pol: Math.PI / 2, zoom: 1, panX: 0, panY: 0 };
  private camGoal = { az: 0, pol: Math.PI / 2, zoom: 1, panX: 0, panY: 0 };
  private disposables: { dispose(): void }[] = [];
  private onState: (s: EngineState) => void;
  private unsub: () => void;

  constructor(
    private host: HTMLElement,
    opts: { onState: (s: EngineState) => void; reduceMotion: boolean; layout?: LayoutSource },
  ) {
    this.onState = opts.onState;
    this.reduce = opts.reduceMotion;
    this.store = new BinderStore(opts.layout);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    host.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();
    this.disposables.push(env);

    this.buildLights();
    this.buildCovers();
    this.buildCoil();
    this.buildPages();

    this.unsub = this.store.subscribe((c) => {
      if (c === "all") this.surfaces.forEach((s) => this.dirty.add(s.side));
      else c.forEach((s) => this.dirty.add(s));
      if (this.selectedId && !this.store.find(this.selectedId)) this.selectedId = null;
      this.emit();
    });

    this.surfaces.forEach((s) => this.dirty.add(s.side));
    this.flushSurfaces();

    this.resize();
    this.snapCamera();
    this.bindEvents();
    this.loop();
    this.emit();
  }

  // ---------- scene building ----------

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a2a, 0.55));
    const key = new THREE.DirectionalLight(0xfff6ea, 2.1);
    key.position.set(-2.2, 2.6, 5.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -2.2;
    sc.right = 2.2;
    sc.top = 1.8;
    sc.bottom = -1.8;
    sc.near = 1;
    sc.far = 12;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 5;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xdfe8ff, 0.5);
    rim.position.set(3, -1, 2);
    this.scene.add(rim);

    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.55 }));
    // The table: the coil, which wraps under the back cover, rests on it.
    catcher.position.z = Math.min(-COVER_T, AXIS_Z - RING_R - WIRE_R) - 0.001;
    catcher.receiveShadow = true;
    this.scene.add(catcher);
    this.disposables.push(catcher.geometry, catcher.material as THREE.Material);
  }

  private wireMaterial() {
    const m = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.3 });
    this.disposables.push(m);
    return m;
  }

  private surfaceMaterial(side: number, mirrored: boolean, threeSide: THREE.Side) {
    const tex = this.textures[side];
    const m = new THREE.MeshPhysicalMaterial({
      map: tex,
      alphaTest: 0.5,
      side: threeSide,
      roughness: 0.86,
      metalness: 0,
      // Paper tooth catches the key light; a little sheen lifts it at grazing angles.
      normalMap: this.paperNormal,
      normalScale: new THREE.Vector2(0.22, 0.22),
      sheen: 0.35,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color(0xffffff),
    });
    if (mirrored) {
      // The same texture object can carry only one uv transform, so mirrored faces get their own copy.
      const t = tex.clone();
      t.repeat.x = -1;
      t.offset.x = 1;
      t.needsUpdate = true;
      m.map = t;
      this.mirrorTex.set(side, t);
      this.disposables.push(t);
    }
    this.disposables.push(m);
    return m;
  }
  private mirrorTex = new Map<number, THREE.Texture>();
  private paperNormal = paperNormalMap();
  /** The edges of each stack of lying pages, so the binder shows its paper's thickness. */
  private stacks: { right: THREE.Mesh; left: THREE.Mesh } | null = null;

  private depthMaterial(map: THREE.Texture) {
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
    this.disposables.push(d);
    return d;
  }

  private makeSurfaces() {
    const ppu = Math.min(window.innerWidth, window.innerHeight) < 700 ? 560 : 820;
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    for (let side = 0; side < SIDE_COUNT; side++) {
      const s = new Surface(side, ppu);
      this.surfaces.push(s);
      const t = new THREE.CanvasTexture(s.canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, aniso);
      this.textures.push(t);
      this.disposables.push(t);
    }
  }

  private coverMaterial(label: boolean, side: THREE.Side) {
    const tex = new THREE.CanvasTexture(coverTexture(label));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const m = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.5,
      side,
      roughness: 0.9,
      metalness: 0,
      normalMap: this.paperNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
    });
    this.disposables.push(tex, m);
    return m;
  }

  private buildCovers() {
    this.makeSurfaces();
    const edge = new THREE.MeshStandardMaterial({ color: 0x8a6436, roughness: 0.95, metalness: 0 });
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(edge, hidden);
    // Each board is an edge box with its faces left off, so the punched holes show through.
    const boardGeo = new THREE.BoxGeometry(COVER_W, COVER_H, COVER_T);
    const faceGeo = new THREE.PlaneGeometry(COVER_W, COVER_H);
    this.disposables.push(boardGeo, faceGeo);
    const midX = COVER_LEFT + COVER_W / 2;

    // Back cover, fixed. It sits below the coil's axis, so its holes are a little way round the coil.
    const backY = COIL_DROP * COVER_HOLE_A;
    const back = new THREE.Mesh(boardGeo, [edge, edge, edge, edge, hidden, hidden]);
    back.position.set(midX, backY, -COVER_T / 2);
    back.castShadow = back.receiveShadow = true;
    const plain = this.coverMaterial(false, THREE.BackSide);
    const plainUp = this.coverMaterial(false, THREE.FrontSide);
    const backOut = new THREE.Mesh(faceGeo, plain);
    backOut.position.set(midX, backY, -COVER_T);
    const backTop = new THREE.Mesh(faceGeo, plainUp);
    backTop.position.set(midX, backY, 0);
    backTop.receiveShadow = true;
    this.scene.add(back, backOut, backTop);

    const lining = pageGeometry();
    const backIn = new THREE.Mesh(lining, this.surfaceMaterial(SIDE_COUNT - 1, false, THREE.FrontSide));
    backIn.position.set(0, backY, 0.0008);
    backIn.receiveShadow = true;
    backIn.castShadow = true;
    backIn.customDepthMaterial = this.depthMaterial(this.textures[SIDE_COUNT - 1]);
    backIn.userData.side = SIDE_COUNT - 1;
    this.scene.add(backIn);
    this.pickables.push(backIn);
    this.disposables.push(lining);

    // Front cover, turning on the coil like a page.
    this.coverPivot.position.set(0, 0, AXIS_Z);
    this.scene.add(this.coverPivot);
    const front = new THREE.Mesh(boardGeo, [edge, edge, edge, edge, hidden, hidden]);
    front.position.set(midX, 0, COVER_D);
    front.castShadow = front.receiveShadow = true;
    this.coverPivot.add(front);
    this.coverMeshes.add(front);
    this.pickables.push(front);

    const outerMat = this.coverMaterial(true, THREE.FrontSide);
    const outer = new THREE.Mesh(faceGeo, outerMat);
    outer.position.set(midX, 0, COVER_D + COVER_T / 2);
    outer.castShadow = outer.receiveShadow = true;
    outer.customDepthMaterial = this.depthMaterial(outerMat.map!);
    this.coverPivot.add(outer);
    this.coverMeshes.add(outer);
    this.pickables.push(outer);

    const boardIn = new THREE.Mesh(faceGeo, plain);
    boardIn.position.set(midX, 0, COVER_D - COVER_T / 2);
    boardIn.receiveShadow = true;
    this.coverPivot.add(boardIn);
    this.coverMeshes.add(boardIn);

    const innerGeo = new THREE.PlaneGeometry(SURFACE_W, SURFACE_H);
    innerGeo.translate(GUT + SURFACE_W / 2, 0, 0);
    const inner = new THREE.Mesh(innerGeo, this.surfaceMaterial(0, true, THREE.BackSide));
    inner.position.z = COVER_D - COVER_T / 2 - 0.0008;
    inner.receiveShadow = true;
    inner.userData.side = 0;
    this.coverPivot.add(inner);
    this.pickables.push(inner);
    this.disposables.push(innerGeo);
  }

  private buildCoil() {
    const wire = this.wireMaterial();
    const n = HOLE_YS.length;
    const a0 = -0.8 * Math.PI;
    const a1 = (n - 1) * Math.PI * 2 + 0.8 * Math.PI;
    const curve = new CoilCurve(a0, a1, PAGE_H / 2 - HOLE_YS[0]);
    const geo = new THREE.TubeGeometry(curve, Math.round((a1 - a0) / (Math.PI * 2)) * 36, WIRE_R, 8, false);
    const coil = new THREE.Mesh(geo, wire);
    coil.castShadow = true;
    coil.receiveShadow = true;
    this.scene.add(coil);
    // Rounded ends where the wire is cut.
    const capGeo = new THREE.SphereGeometry(WIRE_R, 10, 8);
    for (const t of [0, 1]) {
      const cap = new THREE.Mesh(capGeo, wire);
      cap.position.copy(curve.getPoint(t));
      this.scene.add(cap);
    }
    this.disposables.push(geo, capGeo);
  }

  private buildPages() {
    for (let i = 0; i < PAGE_COUNT; i++) {
      const geometry = pageGeometry();
      const frontSide = 1 + i * 2;
      const backSide = 2 + i * 2;
      const front = new THREE.Mesh(geometry, this.surfaceMaterial(frontSide, false, THREE.FrontSide));
      const back = new THREE.Mesh(geometry, this.surfaceMaterial(backSide, true, THREE.BackSide));
      front.customDepthMaterial = this.depthMaterial(this.textures[frontSide]);
      front.castShadow = true;
      front.receiveShadow = back.receiveShadow = true;
      front.userData.side = frontSide;
      back.userData.side = backSide;
      front.position.z = back.position.z = AXIS_Z;
      this.scene.add(front, back);
      this.pickables.push(front, back);
      this.disposables.push(geometry);
      const rig: PageRig = {
        index: i,
        geometry,
        front,
        back,
        angle: 0,
        target: 0,
        vel: 0,
        dragging: false,
        fanBend: 0,
        twist: 0,
        grabV: 0,
        dragDir: 1,
      };
      this.pages.push(rig);
      this.applyPage(rig);
    }
    this.disposables.push(this.paperNormal);
    this.buildStacks();
  }

  private buildStacks() {
    // Boxes whose outer, top and bottom faces show the page edges; the faces under and between pages are hidden.
    const start = GUT + DRAPE_L + 0.04;
    const width = GUT + PAGE_W - start - 0.002;
    const geo = new THREE.BoxGeometry(width, PAGE_H - 0.004, 1);
    const edge = new THREE.MeshStandardMaterial({ color: 0xe9e3d6, roughness: 0.95, metalness: 0 });
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(geo, edge, hidden);
    // Box face order: +x, -x, +y, -y, +z, -z.
    const right = new THREE.Mesh(geo, [edge, hidden, edge, edge, hidden, hidden]);
    const left = new THREE.Mesh(geo, [hidden, edge, edge, edge, hidden, hidden]);
    right.position.x = start + width / 2;
    left.position.x = -(start + width / 2);
    for (const m of [right, left]) {
      m.receiveShadow = true;
      this.scene.add(m);
    }
    this.stacks = { right, left };
    this.updateStacks();
  }

  private updateStacks() {
    if (!this.stacks) return;
    let lying = 0;
    for (const rig of this.pages) lying += 1 - smooth(clamp(rig.angle / Math.PI, 0, 1));
    const turned = PAGE_COUNT - lying;
    // Lying page n (from the bottom) sits n * DZ above the ring centre, less the drape.
    const place = (m: THREE.Mesh, n: number) => {
      const h = (n - 0.45) * DZ;
      m.visible = h > DZ * 0.2;
      m.scale.z = Math.max(h, 1e-5);
      m.position.z = PIVOT_Z - DRAPE_DROP + 0.35 * DZ + h / 2;
    };
    place(this.stacks.right, lying);
    place(this.stacks.left, turned);
    this.stacks.left.position.y = -LEFT_DROP;
  }

  // ---------- per-frame state ----------

  private pageOffset(rig: PageRig) {
    const t = smooth(clamp(rig.angle / Math.PI, 0, 1));
    // Lying pages stack up from PIVOT_Z on either side; the offset is measured from the coil's axis.
    const lift = AXIS_Z - PIVOT_Z;
    const up = (PAGE_COUNT - rig.index) * DZ - lift;
    const down = (rig.index + 1) * DZ - lift;
    return up * (1 - t) - down * t;
  }

  private applyPage(rig: PageRig) {
    const dragBend = rig.dragging ? -0.32 * Math.sin(rig.angle) * Math.sign(rig.vel || 1) : 0;
    const swing = clamp(rig.vel * 0.07, -0.7, 0.7) * Math.sin(rig.angle);
    const bend = (rig.dragging ? dragBend : swing) + rig.fanBend * Math.sin(rig.angle);
    const offset = this.pageOffset(rig);
    bendGeometry(rig.geometry, rig.angle, bend, offset, rig.twist);
    // The holes run along the coil as the page turns, so the sheet slides down by half a turn's rise.
    rig.front.position.y = rig.back.position.y = -COIL_DROP * (rig.angle + Math.atan2(offset, RING_R));
    // Only a lifted page casts a shadow; a flat one would only throw the outline of pieces on its hidden face.
    rig.front.castShadow = rig.angle > 0.04 && rig.angle < Math.PI - 0.04;
  }

  private get turnedCount() {
    return this.pages.filter((p) => p.target > Math.PI / 2).length;
  }

  private get coverOpen01() {
    return clamp(this.coverAngle / Math.PI, 0, 1);
  }

  private step(dt: number) {
    const k = this.reduce ? 1 : 1 - Math.exp(-dt * 14);
    // Cover.
    if (!this.coverDragging) {
      if (this.reduce) {
        this.coverAngle = this.coverTarget;
        this.coverVel = 0;
      } else {
        const acc = (this.coverTarget - this.coverAngle) * 70 - this.coverVel * 15;
        this.coverVel += acc * dt;
        this.coverAngle += this.coverVel * dt;
        if (Math.abs(this.coverTarget - this.coverAngle) < 0.0005 && Math.abs(this.coverVel) < 0.001) this.coverAngle = this.coverTarget;
      }
    } else {
      this.coverAngle += (this.coverTarget - this.coverAngle) * k;
    }
    this.coverPivot.rotation.y = -this.coverAngle;
    // The cover's holes run along the coil as it turns, so the cover slides down by half a turn's rise.
    this.coverPivot.position.y = -COIL_DROP * (this.coverAngle + COVER_HOLE_A);

    // Pages.
    for (const rig of this.pages) {
      const before = rig.angle;
      if (rig.dragging) {
        rig.angle += (rig.target - rig.angle) * k;
        rig.vel = (rig.angle - before) / Math.max(dt, 1e-3);
      } else if (this.reduce) {
        rig.angle = rig.target;
        rig.vel = 0;
      } else {
        const acc = (rig.target - rig.angle) * 55 - rig.vel * 13;
        rig.vel += acc * dt;
        rig.angle += rig.vel * dt;
        if (Math.abs(rig.target - rig.angle) < 0.0005 && Math.abs(rig.vel) < 0.002) {
          rig.angle = rig.target;
          rig.vel = 0;
        }
      }
      const fanGoal = this.fanned ? 0.22 : 0;
      rig.fanBend += (fanGoal - rig.fanBend) * k;
      // The grabbed corner leads a dragged page; a page turning on its own leads with its bottom corner.
      const lift = Math.sin(rig.angle);
      const twistGoal = rig.dragging
        ? 0.5 * rig.dragDir * rig.grabV * lift
        : this.reduce
          ? 0
          : clamp(rig.vel * 0.06, -0.4, 0.4) * -0.6 * lift;
      const twistBefore = rig.twist;
      rig.twist += (twistGoal - rig.twist) * (this.reduce ? 1 : 1 - Math.exp(-dt * 10));
      if (Math.abs(rig.twist) < 1e-5 && twistGoal === 0) rig.twist = 0;
      if (
        rig.angle !== before ||
        rig.dragging ||
        Math.abs(rig.fanBend - fanGoal) > 1e-4 ||
        rig.vel !== 0 ||
        rig.twist !== twistBefore
      )
        this.applyPage(rig);
    }

    this.updateStacks();

    // Camera.
    const ck = this.reduce ? 1 : 1 - Math.exp(-dt * 7);
    (Object.keys(this.cam) as (keyof typeof this.cam)[]).forEach((key) => {
      this.cam[key] += (this.camGoal[key] - this.cam[key]) * ck;
    });
    this.placeCamera();
  }

  private contentBox() {
    const o = smooth(this.coverOpen01);
    const closedW = COVER_W + TAB_OUT + 0.08;
    const openW = (GUT + PAGE_W + MARGIN) * 2 + 0.06;
    const w = closedW + (openW - closedW) * o;
    const h = COVER_H + 0.24;
    const closedX = COVER_LEFT + COVER_W / 2 + 0.03;
    const cx = closedX * (1 - o);
    return { w, h, cx };
  }

  private placeCamera() {
    const W = this.host.clientWidth || 1;
    const H = this.host.clientHeight || 1;
    const freeH = Math.max(120, H - this.insets.top - this.insets.bottom);
    const box = this.contentBox();
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const aspect = W / H;
    const distH = (box.h / 2 / tan) * (H / freeH);
    const distW = box.w / 2 / (tan * aspect);
    // Seen from an angle, the near edge comes closer: step back a little so it stays in frame.
    const tilt = Math.min(1, Math.abs(Math.sin(this.cam.az)) + Math.abs(Math.cos(this.cam.pol)));
    const dist = (Math.max(distH, distW) * 1.06 * (1 + 0.3 * tilt)) / this.cam.zoom;
    const target = new THREE.Vector3(box.cx + this.cam.panX, this.cam.panY, 0.04);
    const { az, pol } = this.cam;
    this.camera.position.set(
      target.x + dist * Math.sin(pol) * Math.sin(az),
      target.y + dist * Math.cos(pol),
      target.z + dist * Math.sin(pol) * Math.cos(az),
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
    this.camera.setViewOffset(W, H, 0, (this.insets.bottom - this.insets.top) / 2, W, H);
  }

  private snapCamera() {
    Object.assign(this.cam, this.camGoal);
    this.placeCamera();
  }

  private flushSurfaces() {
    if (!this.dirty.size) return;
    // A page shows faintly through to its other side, so a change on one face redraws both.
    for (const side of Array.from(this.dirty)) {
      const other = oppositeSide(side);
      if (other !== null) this.dirty.add(other);
    }
    for (const side of Array.from(this.dirty)) {
      const other = oppositeSide(side);
      this.surfaces[side].draw(
        this.store.sides[side],
        this.mode === "stick" ? this.selectedId : null,
        other === null ? [] : this.store.sides[other],
      );
      this.textures[side].needsUpdate = true;
      const m = this.mirrorTex.get(side);
      if (m) m.needsUpdate = true;
    }
    this.dirty.clear();
  }

  private loop = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.step(dt);
    this.flushSurfaces();
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  };

  // ---------- picking ----------

  private ndc(clientX: number, clientY: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }

  /** The first surface under the pointer that is actually solid there (paper, tab or piece). */
  private pick(clientX: number, clientY: number, onlySides?: number[]): { side: number; x: number; y: number; hit: Hit } | { cover: true } | null {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const h of hits) {
      if (this.coverMeshes.has(h.object)) {
        if (onlySides) continue;
        return { cover: true };
      }
      const side = h.object.userData.side as number | undefined;
      if (side === undefined || !h.uv) continue;
      if (onlySides && !onlySides.includes(side)) continue;
      const { x, y } = uvToSide(side, h.uv.x, h.uv.y);
      const hit = hitTest(side, this.store.sides[side], x, y);
      if (hit) return { side, x, y, hit };
    }
    return null;
  }

  /** A point under the pointer on a flat plane at height z, in world units. */
  private planePoint(clientX: number, clientY: number, z: number) {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), p) ? p : null;
  }

  private visibleSides() {
    const t = this.turnedCount;
    return [t * 2, t * 2 + 1];
  }

  // ---------- events ----------

  private bindEvents() {
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", this.onDown);
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerup", this.onUp);
    el.addEventListener("pointercancel", this.onUp);
    el.addEventListener("wheel", this.onWheel, { passive: false });
    window.addEventListener("resize", this.resize);
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.touches.size >= 2) {
      // A second finger turns whatever the first was doing into a pinch.
      this.abandonDrag();
      const [a, b] = Array.from(this.touches.values());
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: this.camGoal.zoom, midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
      return;
    }
    if (this.pinch) return;
    const d: DragState = { kind: "none", startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
    this.drag = d;

    if (this.mode === "orbit" || this.fanned) {
      d.kind = "orbit";
      return;
    }
    const closed = this.coverTarget < Math.PI / 2;
    if (closed) {
      const p = this.pick(e.clientX, e.clientY);
      d.kind = "cover";
      d.tab = p && "hit" in p && p.hit.kind === "tab" ? p.hit.section : null;
      this.coverDragging = true;
      return;
    }

    if (this.mode === "stick") {
      const p = this.pick(e.clientX, e.clientY, this.visibleSides());
      if (p && "hit" in p && p.hit.kind === "scrap") {
        const s = this.store.find(p.hit.id)!.scrap;
        this.store.checkpoint();
        this.select(p.hit.id);
        d.kind = "scrap";
        d.scrapId = p.hit.id;
        d.grab = { dx: s.x - p.x, dy: s.y - p.y };
        d.sideHit = p.side;
      } else {
        this.select(null);
        d.kind = "pan";
      }
      return;
    }

    // Turn mode.
    const p = this.pick(e.clientX, e.clientY);
    if (!p || !("hit" in p)) {
      d.kind = "none";
      return;
    }
    if (p.hit.kind === "tab") {
      d.tab = p.hit.section;
      d.kind = "none";
      return;
    }
    const t = this.turnedCount;
    const right = p.side % 2 === 1;
    // Where the page was grabbed, from -1 (bottom edge) to 1 (top edge), so that corner leads the turn.
    const grabV = clamp(1 - (2 * p.y) / PAGE_H, -1, 1);
    if (right && t < PAGE_COUNT) {
      d.kind = "page";
      d.page = this.pages[t];
      d.pageDir = 1;
      d.page.grabV = grabV;
      d.page.dragDir = 1;
    } else if (!right && t > 0) {
      d.kind = "page";
      d.page = this.pages[t - 1];
      d.pageDir = -1;
      d.page.grabV = grabV;
      d.page.dragDir = -1;
    } else if (!right && t === 0) {
      d.kind = "cover";
      this.coverDragging = true;
    }
  };

  private onMove = (e: PointerEvent) => {
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch) {
      if (this.touches.size < 2) return;
      const [a, b] = Array.from(this.touches.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      this.camGoal.zoom = clamp((this.pinch.zoom * dist) / this.pinch.dist, 0.5, 4);
      this.panBy(midX - this.pinch.midX, midY - this.pinch.midY, true);
      this.pinch.midX = midX;
      this.pinch.midY = midY;
      return;
    }
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 5) d.moved = true;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    if (!d.moved) return;

    if (d.kind === "orbit") {
      this.camGoal.az = clamp(this.camGoal.az - dx * 0.0045, -Math.PI * 0.95, Math.PI * 0.95);
      this.camGoal.pol = clamp(this.camGoal.pol - dy * 0.0045, 0.25, Math.PI - 0.25);
    } else if (d.kind === "cover") {
      const pt = this.planePoint(e.clientX, e.clientY, COVER_CLOSED_Z);
      if (pt) this.coverTarget = Math.acos(clamp(pt.x / COVER_RIGHT, -1, 1));
    } else if (d.kind === "page" && d.page) {
      const pt = this.planePoint(e.clientX, e.clientY, PIVOT_Z);
      if (pt) {
        d.page.dragging = true;
        d.page.target = Math.acos(clamp(pt.x / PAGE_REACH, -1, 1));
      }
    } else if (d.kind === "scrap" && d.scrapId && d.grab) {
      const p = this.pick(e.clientX, e.clientY, this.visibleSides());
      const sides = this.visibleSides();
      let side = d.sideHit!;
      let x: number | null = null;
      let y: number | null = null;
      if (p && "side" in p) {
        side = p.side;
        x = p.x;
        y = p.y;
      } else {
        // Off the paper: keep following on the side it was on.
        const pt = this.planePoint(e.clientX, e.clientY, PIVOT_Z);
        if (pt) {
          const left = side === sides[0];
          x = left ? pt.x + GUT + PAGE_W : pt.x - GUT;
          y = PAGE_H / 2 - pt.y - (left ? LEFT_DROP : 0);
        }
      }
      if (x === null || y === null) return;
      if (side !== d.sideHit) {
        this.store.moveToSide(d.scrapId, side);
        d.sideHit = side;
      }
      this.store.update(d.scrapId, { x: clamp(x + d.grab.dx, -MARGIN, PAGE_W + MARGIN), y: clamp(y + d.grab.dy, -MARGIN, PAGE_H + MARGIN) });
    } else if (d.kind === "pan") {
      this.panBy(dx, dy, true);
    }
  };

  /** Moves the view with the pointer: content follows a drag of (dx, dy) screen pixels. */
  panBy(dx: number, dy: number, immediate = false) {
    const H = this.host.clientHeight || 1;
    const target = new THREE.Vector3(this.contentBox().cx + this.cam.panX, this.cam.panY, 0.04);
    const unitsPerPx = (2 * this.camera.position.distanceTo(target) * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / H;
    this.camGoal.panX = clamp(this.camGoal.panX - dx * unitsPerPx, -1.6, 1.6);
    this.camGoal.panY = clamp(this.camGoal.panY + dy * unitsPerPx, -1.2, 1.2);
    if (immediate) {
      this.cam.panX = this.camGoal.panX;
      this.cam.panY = this.camGoal.panY;
    }
  }

  /** Turns the view around the binder (keyboard). */
  orbitBy(daz: number, dpol: number) {
    this.camGoal.az = clamp(this.camGoal.az + daz, -Math.PI * 0.95, Math.PI * 0.95);
    this.camGoal.pol = clamp(this.camGoal.pol + dpol, 0.25, Math.PI - 0.25);
  }

  /** Lets go of a one-finger drag mid-way, leaving cover and page where they will settle. */
  private abandonDrag() {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.kind === "cover") {
      this.coverDragging = false;
      this.coverTarget = this.coverTarget > Math.PI / 2 ? Math.PI : 0;
    }
    if (d.kind === "page" && d.page) {
      d.page.dragging = false;
      d.page.target = d.page.target > Math.PI / 2 ? Math.PI : 0;
    }
    this.emit();
  }

  private onUp = (e: PointerEvent) => {
    this.touches.delete(e.pointerId);
    if (this.pinch) {
      // Stay out of one-finger gestures until every finger has lifted.
      if (this.touches.size === 0) this.pinch = null;
      this.drag = null;
      return;
    }
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
    if (d.kind === "cover") {
      this.coverDragging = false;
      if (!d.moved) {
        if (d.tab !== null && d.tab !== undefined) this.goToSection(d.tab);
        else this.coverTarget = this.coverTarget > Math.PI / 2 ? 0 : Math.PI;
      } else {
        this.coverTarget = this.coverTarget > Math.PI * 0.35 ? Math.PI : 0;
      }
      if (this.coverTarget === 0) this.camGoal.panX = this.camGoal.panY = 0;
      this.emit();
      return;
    }
    if (d.kind === "page" && d.page) {
      const rig = d.page;
      rig.dragging = false;
      if (!d.moved) {
        rig.target = d.pageDir === 1 ? Math.PI : 0;
      } else {
        const flick = rig.vel * (d.pageDir ?? 1);
        const past = rig.target > Math.PI / 2;
        rig.target = flick > 3 ? (d.pageDir === 1 ? Math.PI : 0) : flick < -3 ? (d.pageDir === 1 ? 0 : Math.PI) : past ? Math.PI : 0;
      }
      this.emit();
      return;
    }
    if (d.kind === "none" && !d.moved && d.tab !== null && d.tab !== undefined) {
      this.goToSection(d.tab);
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const k = Math.exp(-e.deltaY * 0.0015);
    this.camGoal.zoom = clamp(this.camGoal.zoom * k, 0.5, 4);
  };

  resize = () => {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.placeCamera();
  };

  // ---------- public controls ----------

  private emit() {
    this.onState({
      mode: this.mode,
      closed: this.coverTarget < Math.PI / 2,
      fanned: this.fanned,
      selectedId: this.mode === "stick" ? this.selectedId : null,
      section: sectionOfSide(Math.min(SIDE_COUNT - 1, this.turnedCount * 2 + 1)),
      canUndo: this.store.canUndo,
    });
  }

  private later(fn: () => void, ms: number) {
    if (this.reduce || ms <= 0) {
      fn();
      return;
    }
    this.timers.push(window.setTimeout(fn, ms));
  }

  private clearTimers() {
    this.timers.forEach((t) => window.clearTimeout(t));
    this.timers = [];
  }

  setReduceMotion(reduce: boolean) {
    this.reduce = reduce;
  }

  /** Nudges the selected piece (keyboard). */
  moveSelected(dx: number, dy: number) {
    const hit = this.selectedId ? this.store.find(this.selectedId) : null;
    if (!hit) return;
    this.store.checkpoint();
    this.store.update(hit.scrap.id, {
      x: clamp(hit.scrap.x + dx, -MARGIN, PAGE_W + MARGIN),
      y: clamp(hit.scrap.y + dy, -MARGIN, PAGE_H + MARGIN),
    });
  }

  /** Selects the next piece on the open spread (keyboard). */
  selectNext() {
    if (this.mode !== "stick" || this.coverTarget < Math.PI / 2) return;
    const all = this.visibleSides().flatMap((side) => [...this.store.sides[side]].sort((a, b) => a.z - b.z));
    if (!all.length) return;
    const i = all.findIndex((s) => s.id === this.selectedId);
    this.select(all[(i + 1) % all.length].id);
  }

  setInsets(top: number, bottom: number) {
    this.insets = { top, bottom };
  }

  setMode(mode: Mode) {
    if (this.fanned) this.toggleFan();
    this.mode = mode;
    if (mode === "stick" && this.coverTarget < Math.PI / 2) this.open();
    if (mode !== "stick") this.select(null);
    this.surfaces.forEach((s) => this.dirty.add(s.side));
    this.emit();
  }

  private select(id: string | null) {
    const prev = this.selectedId ? this.store.find(this.selectedId) : null;
    this.selectedId = id;
    if (prev) this.dirty.add(prev.side);
    const now = id ? this.store.find(id) : null;
    if (now) this.dirty.add(now.side);
    this.emit();
  }

  deselect() {
    this.select(null);
  }

  open() {
    // A close still in progress would shut the cover again once its pages are back.
    this.clearTimers();
    this.coverTarget = Math.PI;
    this.emit();
  }

  /** Turns pages until `count` are over, one after another. */
  private turnTo(count: number, startDelay = 0) {
    count = clamp(count, 0, PAGE_COUNT);
    // Fanned pages stand part-way, so anything not already lying on its side is sent there.
    const forward = this.pages.filter((p, i) => i < count && p.target !== Math.PI);
    const backward = this.pages.filter((p, i) => i >= count && p.target !== 0).reverse();
    forward.forEach((p, n) => this.later(() => (p.target = Math.PI), startDelay + n * 90));
    backward.forEach((p, n) => this.later(() => (p.target = 0), startDelay + n * 90));
    const total = startDelay + Math.max(forward.length, backward.length) * 90;
    this.later(() => this.emit(), total + 10);
    return total;
  }

  goToSection(k: number) {
    this.clearTimers();
    if (this.fanned) this.toggleFan();
    const wasClosed = this.coverTarget < Math.PI / 2;
    this.open();
    this.turnTo(SECTION_START[k], wasClosed ? 350 : 0);
  }

  next() {
    if (this.fanned) return this.toggleFan();
    if (this.coverTarget < Math.PI / 2) return this.open();
    this.turnTo(this.turnedCount + 1);
  }

  prev() {
    if (this.fanned) return this.toggleFan();
    if (this.coverTarget < Math.PI / 2) return;
    if (this.turnedCount === 0) return this.close();
    this.turnTo(this.turnedCount - 1);
  }

  close() {
    this.clearTimers();
    if (this.fanned) {
      this.fanned = false;
      this.camGoal.az = 0;
      this.camGoal.pol = Math.PI / 2;
    }
    const wait = this.turnTo(0);
    // The cover comes over once every page is back down on the stack.
    const shut = () => {
      if (!this.reduce && this.pages.some((p) => p.angle > 0.05)) {
        this.later(shut, 60);
        return;
      }
      this.coverTarget = 0;
      this.camGoal.panX = this.camGoal.panY = 0;
      this.emit();
    };
    this.later(shut, wait);
    this.select(null);
    this.emit();
  }

  front() {
    this.camGoal.az = 0;
    this.camGoal.pol = Math.PI / 2;
    this.camGoal.zoom = 1;
    this.camGoal.panX = 0;
    this.camGoal.panY = 0;
  }

  zoomBy(f: number) {
    this.camGoal.zoom = clamp(this.camGoal.zoom * f, 0.5, 4);
  }

  toggleFan() {
    this.clearTimers();
    if (!this.fanned) {
      this.fanReturn = this.turnedCount;
      this.fanned = true;
      this.select(null);
      const wasClosed = this.coverTarget < Math.PI / 2;
      this.open();
      this.pages.forEach((p, i) => {
        const a = Math.PI * (0.9 - (0.78 * i) / (PAGE_COUNT - 1));
        this.later(() => (p.target = a), (wasClosed ? 350 : 0) + i * 60);
      });
      this.camGoal.az = 0.62;
      this.camGoal.pol = 1.12;
      this.camGoal.zoom = 0.78;
      this.camGoal.panX = this.camGoal.panY = 0;
    } else {
      this.fanned = false;
      this.pages.forEach((p, i) => (p.target = i < this.fanReturn ? Math.PI : 0));
      this.front();
    }
    this.emit();
  }

  /** Lays a new piece where the pointer is, if it is over an open spread. */
  dropScrap(kind: string, clientX: number, clientY: number): boolean {
    if (this.coverTarget < Math.PI / 2 || this.fanned) return false;
    const def = getDef(kind);
    if (!def) return false;
    const sides = this.visibleSides();
    const p = this.pick(clientX, clientY, sides);
    let side: number;
    let x: number;
    let y: number;
    if (p && "side" in p) {
      ({ side, x, y } = p);
    } else {
      const pt = this.planePoint(clientX, clientY, PIVOT_Z);
      if (!pt || pt.y < -PAGE_H / 2 - MARGIN || pt.y > PAGE_H / 2 + MARGIN) return false;
      if (pt.x < -(GUT + PAGE_W + MARGIN) || pt.x > GUT + PAGE_W + MARGIN) return false;
      const left = pt.x < 0;
      side = left ? sides[0] : sides[1];
      x = left ? pt.x + GUT + PAGE_W : pt.x - GUT;
      y = PAGE_H / 2 - pt.y - (left ? LEFT_DROP : 0);
    }
    this.store.checkpoint();
    const scrap: Scrap = {
      id: newId(),
      kind,
      x,
      y,
      rot: (Math.random() - 0.5) * 0.14,
      scale: Math.min(1.1, 0.55 / Math.max(def.w, def.h)),
      z: this.store.topZ(side) + 1,
    };
    this.store.add(side, scrap);
    if (this.mode !== "stick") this.setMode("stick");
    this.select(scrap.id);
    return true;
  }

  /** Lays a new piece in the middle of the right-hand page (keyboard and tap). */
  addToSpread(kind: string) {
    const def = getDef(kind);
    if (!def) return;
    if (this.fanned) this.toggleFan();
    if (this.coverTarget < Math.PI / 2) this.open();
    const [l, r] = this.visibleSides();
    const side = this.turnedCount >= PAGE_COUNT ? l : r;
    this.store.checkpoint();
    const scrap: Scrap = {
      id: newId(),
      kind,
      x: 0.5 + (Math.random() - 0.5) * 0.2,
      y: PAGE_H / 2 + (Math.random() - 0.5) * 0.2,
      rot: (Math.random() - 0.5) * 0.14,
      scale: Math.min(1.1, 0.55 / Math.max(def.w, def.h)),
      z: this.store.topZ(side) + 1,
    };
    this.store.add(side, scrap);
    if (this.mode !== "stick") this.setMode("stick");
    this.select(scrap.id);
  }

  scrapOp(op: ScrapOp) {
    const id = this.selectedId;
    const hit = id ? this.store.find(id) : null;
    if (!id || !hit) return;
    this.store.checkpoint();
    const s = hit.scrap;
    switch (op) {
      case "rotL":
        this.store.update(id, { rot: s.rot - Math.PI / 24 });
        break;
      case "rotR":
        this.store.update(id, { rot: s.rot + Math.PI / 24 });
        break;
      case "smaller":
        this.store.update(id, { scale: clamp(s.scale / 1.1, 0.2, 3) });
        break;
      case "larger":
        this.store.update(id, { scale: clamp(s.scale * 1.1, 0.2, 3) });
        break;
      case "forward":
        this.store.restack(id, 1);
        break;
      case "backward":
        this.store.restack(id, -1);
        break;
      case "remove":
        this.selectedId = null;
        this.store.remove(id);
        break;
    }
    this.emit();
  }

  undo() {
    this.store.undo();
    this.emit();
  }

  reset() {
    this.select(null);
    this.store.reset();
    this.emit();
  }

  /** Redraws every side, e.g. after fonts load or a photo is added. */
  redrawAll() {
    this.surfaces.forEach((s) => this.dirty.add(s.side));
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.clearTimers();
    this.unsub();
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.onDown);
    el.removeEventListener("pointermove", this.onMove);
    el.removeEventListener("pointerup", this.onUp);
    el.removeEventListener("pointercancel", this.onUp);
    el.removeEventListener("wheel", this.onWheel);
    window.removeEventListener("resize", this.resize);
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    el.remove();
  }
}
