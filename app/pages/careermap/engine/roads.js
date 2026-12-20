/**
 * 路、里程碑、雾和点缀用的树石。
 *
 * 路的画法对应依据：你说过的、有出处的、有真实案例的路铺石板，推演出来的路是土路。
 * 路边的一块里程碑大约是半年。
 */
import * as THREE from 'three';
import { shared } from './buildings.js';
import { PALETTE, dimOf, fogMaterial, mat } from './materials.js';

const { boxGeo, cylGeo, cyl6Geo, cone12Geo, sphereGeo, mesh, box, cyl } = shared;

export const ROAD_WIDTH = 1.5;
const SLAB = 0.95;
const SLAB_GAP = 0.2;

function flat(material, dim) {
  return dim ? dimOf(material) : material;
}

/** 一段直路：从 from 朝 to 的方向画 len 这么长 */
function straight(from, to, len, paved, dim, narrow = false) {
  const W = narrow ? ROAD_WIDTH * 0.6 : ROAD_WIDTH;
  const g = new THREE.Group();
  g.position.set(from.x, 0, from.z);
  g.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
  const add = (m) => {
    m.castShadow = false;
    g.add(m);
  };
  if (paved) {
    add(box(flat(mat(PALETTE.stoneBase), dim), W + 0.2, 0.06, len, 0, 0, len / 2));
    const slab = flat(mat(PALETTE.stoneSlab), dim);
    const step = SLAB + SLAB_GAP;
    for (let z = SLAB_GAP; z + SLAB <= len; z += step) {
      add(box(slab, W - 0.1, 0.1, SLAB, 0, 0.02, z + SLAB / 2));
    }
  } else {
    add(box(flat(mat(PALETTE.dirt), dim), W, 0.05, len, 0, 0, len / 2));
    const rut = flat(mat(PALETTE.dirtRut), dim);
    for (const x of narrow ? [-0.2, 0.2] : [-0.36, 0.36]) {
      for (let z = 0.3; z + 0.7 <= len; z += 1.25) add(box(rut, 0.16, 0.06, 0.7, x, 0, z + 0.35));
    }
  }
  return g;
}

/**
 * 画一条拐直角弯的路。points 是依次经过的点，只画出总长的 [0, growth] 这一段（生成动画用）。
 */
export function createRoadPath(points, paved, growth, dim, narrow = false) {
  const g = new THREE.Group();
  const lengths = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const d = Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    lengths.push(d);
    total += d;
  }
  let left = total * Math.min(Math.max(growth, 0), 1);
  for (let i = 0; i < lengths.length && left > 0.05; i += 1) {
    const len = Math.min(lengths[i], left);
    if (len > 0.05) g.add(straight(points[i], points[i + 1], len, paved, dim, narrow));
    left -= lengths[i];
    // 拐角处补一块，把两段路接上
    if (left > 0 && i < lengths.length - 1) {
      const c = points[i + 1];
      const w = narrow ? ROAD_WIDTH * 0.6 : ROAD_WIDTH;
      const patch = paved
        ? box(flat(mat(PALETTE.stoneBase), dim), w + 0.2, 0.06, w + 0.2, c.x, 0, c.z)
        : box(flat(mat(PALETTE.dirt), dim), w, 0.05, w, c.x, 0, c.z);
      patch.castShadow = false;
      g.add(patch);
    }
  }
  return g;
}

/** 路边的里程碑：count 块，沿 x 方向排在 (x, z) 往回的一侧 */
export function createMilestones(x, z, count, dim) {
  const g = new THREE.Group();
  const stone = flat(mat('#F4F1EA'), dim);
  const cap = flat(mat(PALETTE.flag), dim);
  for (let i = 0; i < count; i += 1) {
    const px = x - i * 0.46;
    const a = box(stone, 0.2, 0.5, 0.26, px, 0, z);
    const b = box(cap, 0.21, 0.1, 0.27, px, 0.5, z);
    a.castShadow = !dim;
    b.castShadow = false;
    g.add(a, b);
  }
  return g;
}

/** 路中间的一道栏杆：去前面那个节点还缺一样东西。at 是栏杆中心，dir 是路的方向（单位向量） */
export function createBarrier(at, dir, dim) {
  const g = new THREE.Group();
  g.position.set(at.x, 0, at.z);
  g.rotation.y = Math.atan2(dir.x, dir.z);
  const post = flat(mat(PALETTE.pole), dim);
  const stripes = [flat(mat(PALETTE.flag), dim), flat(mat('#F4F1EA'), dim)];
  const half = ROAD_WIDTH / 2 + 0.12;
  const add = (m) => {
    m.castShadow = !dim;
    g.add(m);
  };
  for (const x of [-half, half]) add(box(post, 0.14, 0.66, 0.14, x, 0, 0));
  // 横杆红白相间，比两根立柱略宽
  const count = 7;
  const w = (half * 2 + 0.3) / count;
  for (let i = 0; i < count; i += 1) {
    add(box(stripes[i % 2], w, 0.18, 0.1, (i + 0.5 - count / 2) * w, 0.42, 0));
  }
  return g;
}

/** 建筑后面的雾：后面的路还没走到。dir 是前进方向 */
export function createFog(dir) {
  const g = new THREE.Group();
  const px = -dir.z;
  const pz = dir.x;
  const puffs = [
    [4.4, 0, 1.5],
    [5.6, 1.3, 1.2],
    [5.4, -1.4, 1.25],
    [6.9, 0.3, 1.45],
    [7.4, -1.3, 1.0],
    [7.6, 1.6, 0.95],
  ];
  for (const [along, side, r] of puffs) {
    const m = new THREE.Mesh(sphereGeo, fogMaterial);
    m.scale.set(r * 1.25, r * 0.55, r * 1.25);
    m.position.set(dir.x * along + px * side, r * 0.4, dir.z * along + pz * side);
    m.userData.fog = true;
    m.renderOrder = 5;
    g.add(m);
  }
  return g;
}

/** 固定种子的随机数，保证同一个世界每次打开的树石位置相同 */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * 点缀用的树和石头，不对应任何数据。撒在 area 这块矩形里；
 * 每个物体记下自己的位置，布局变化时由引擎隐藏挡路的。
 */
export function createScenery(seedText, area) {
  const g = new THREE.Group();
  const rand = rng(hash(seedText));
  const items = [];
  const w = area.maxX - area.minX;
  const d = area.maxZ - area.minZ;
  for (let i = 0; i < 300; i += 1) {
    const x = area.minX + rand() * w;
    const z = area.minZ + rand() * d;
    const s = 0.7 + rand() * 0.7;
    const o = new THREE.Group();
    o.position.set(x, 0, z);
    if (rand() < 0.78) {
      o.add(cyl(mat(PALETTE.trunk), 0.1 * s, 0.6 * s, 0, 0, 0, cyl6Geo));
      const leaf = mat(rand() < 0.5 ? PALETTE.leaf : PALETTE.leafDark);
      o.add(mesh(cone12Geo, leaf, 0.6 * s, 1.1 * s, 0.6 * s, 0, 1.05 * s, 0));
      o.add(mesh(cone12Geo, leaf, 0.45 * s, 0.9 * s, 0.45 * s, 0, 1.65 * s, 0));
    } else {
      const rock = mesh(sphereGeo, mat(PALETTE.rock), 0.45 * s, 0.3 * s, 0.38 * s, 0, 0.12 * s, 0);
      rock.rotation.y = rand() * 3;
      o.add(rock);
    }
    g.add(o);
    items.push(o);
  }
  for (let i = 0; i < 50; i += 1) {
    const patch = new THREE.Mesh(cylGeo, mat(PALETTE.groundPatch));
    const s = 2 + rand() * 4;
    patch.scale.set(s, 0.02, s * (0.6 + rand() * 0.4));
    patch.position.set(area.minX + rand() * w, 0.005, area.minZ + rand() * d);
    patch.receiveShadow = true;
    g.add(patch);
  }
  g.userData.items = items;
  return g;
}

export function createGround() {
  const m = new THREE.Mesh(boxGeo, mat(PALETTE.ground));
  m.scale.set(900, 1, 900);
  m.position.y = -0.5;
  m.receiveShadow = true;
  return m;
}

/** 点 p 到线段 ab 的距离（都在地面上） */
export function distToSegment(p, a, b) {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const len2 = vx * vx + vz * vz || 1;
  const t = Math.min(Math.max(((p.x - a.x) * vx + (p.z - a.z) * vz) / len2, 0), 1);
  return Math.hypot(p.x - (a.x + vx * t), p.z - (a.z + vz * t));
}
