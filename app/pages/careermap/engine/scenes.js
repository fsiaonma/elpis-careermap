/**
 * 情境点：八种场景，不是建筑。
 * 建筑是“你要去做的事”，情境是“你会过成的日子”，所以做得矮、散、有生活气，和建筑一眼能分开。
 * 天气由后端按这种日子里升降的多少定好（晴 / 多云 / 雨），引擎只负责画。
 * 每个函数返回一个以地面中心为原点的 Group，占地约 3×3。
 */
import * as THREE from 'three';
import { PALETTE, mat } from './materials.js';
import { shared } from './buildings.js';

const { boxGeo, cylGeo, cyl6Geo, cone12Geo, sphereGeo, mesh, box, cyl } = shared;

/** 情境点上方放名字标签的高度 */
export const SCENE_HEIGHT = 3.4;

/** 天气的代表色：地面、界面标签共用 */
export const WEATHER_COLOR = { sun: '#E8A33D', cloud: '#7B8794', rain: '#4C6EA8' };
const GROUND = { sun: '#DDEBB4', cloud: '#CBD8BE', rain: '#B7C6C9' };

const cone = (material, r, h, x, y, z) => mesh(cone12Geo, material, r, h, r, x, y + h / 2, z);
const ball = (material, r, x, y, z, sy = 1) => mesh(sphereGeo, material, r, r * sy, r, x, y, z);

function post(g, x, z, h = 0.5, color = PALETTE.wood) {
  g.add(cyl(mat(color), 0.05, h, x, 0, z, cyl6Geo));
}

/** 院子：小屋、篱笆、一棵树。家里的日子 */
function yard() {
  const g = new THREE.Group();
  g.add(box(mat('#F4E6CF'), 1.5, 0.85, 1.2, -0.3, 0, -0.3));
  const roof = mesh(cone12Geo, mat('#C8553D'), 1.25, 0.7, 1.25, -0.3, 0.85 + 0.35, -0.3);
  roof.rotation.y = Math.PI / 4;
  g.add(roof);
  g.add(box(mat(PALETTE.door), 0.3, 0.5, 0.04, -0.3, 0, 0.31));
  g.add(box(mat('#5B7DA6', { roughness: 0.35 }), 0.04, 0.28, 0.28, 0.46, 0.35, -0.3));
  for (let i = -3; i <= 3; i += 1) {
    post(g, i * 0.42, 1.2, 0.42);
    post(g, 1.35, -1 + (i + 3) * 0.33, 0.42);
  }
  g.add(box(mat(PALETTE.wood), 2.6, 0.05, 0.05, 0, 0.26, 1.2));
  g.add(cyl(mat(PALETTE.trunk), 0.08, 0.6, 1.05, 0, -1.0, cyl6Geo));
  g.add(mesh(cone12Geo, mat(PALETTE.leaf), 0.5, 0.9, 0.5, 1.05, 0.75, -1.0));
  return g;
}

/** 集市：两个条纹篷的摊位和几个木箱。手头宽裕、生活铺开 */
function market() {
  const g = new THREE.Group();
  const stall = (x, z, color) => {
    for (const [dx, dz] of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]]) post(g, x + dx, z + dz, 0.95);
    g.add(box(mat(color), 1.25, 0.1, 1.0, x, 0.95, z));
    g.add(box(mat('#FFFFFF'), 0.4, 0.11, 1.0, x - 0.4, 0.95, z));
    g.add(box(mat('#FFFFFF'), 0.4, 0.11, 1.0, x + 0.4, 0.95, z));
    g.add(box(mat(PALETTE.wood), 1.05, 0.45, 0.5, x, 0, z));
    g.add(ball(mat('#E4572E'), 0.12, x - 0.25, 0.55, z));
    g.add(ball(mat('#F3B63F'), 0.12, x + 0.05, 0.55, z));
    g.add(ball(mat('#7FB069'), 0.12, x + 0.32, 0.55, z));
  };
  stall(-0.5, -0.6, '#E4572E');
  stall(0.7, 0.8, '#2A9D8F');
  g.add(box(mat(PALETTE.wood), 0.4, 0.35, 0.4, -1.1, 0, 0.9));
  g.add(box(mat('#B48C5A'), 0.35, 0.3, 0.35, -0.8, 0, 1.3));
  return g;
}

/** 夜路：一段暗路和两盏路灯。时间被工作占满 */
function night() {
  const g = new THREE.Group();
  g.add(box(mat('#4B5563'), 0.9, 0.06, 3.0, 0, 0, 0));
  for (let z = -1.2; z <= 1.2; z += 0.6) g.add(box(mat('#E5E7EB'), 0.08, 0.07, 0.3, 0, 0.01, z));
  for (const z of [-1.0, 1.0]) {
    g.add(cyl(mat('#374151'), 0.05, 1.9, 0.75, 0, z, cyl6Geo));
    g.add(box(mat('#374151'), 0.4, 0.05, 0.05, 0.55, 1.9, z));
    const bulb = mat('#FFE9A8', { emissive: '#FFD66B', emissiveIntensity: 1.1 });
    g.add(ball(bulb, 0.14, 0.38, 1.82, z));
  }
  g.add(ball(mat('#FFF3C4', { emissive: '#FFE9A8', emissiveIntensity: 0.7 }), 0.2, -1.1, 2.7, -1.1));
  return g;
}

/** 长椅：一条长椅、一棵树、一盏小灯。停下来、缓过来 */
function bench() {
  const g = new THREE.Group();
  g.add(box(mat(PALETTE.wood), 1.5, 0.08, 0.42, 0, 0.42, 0));
  g.add(box(mat(PALETTE.wood), 1.5, 0.36, 0.06, 0, 0.5, -0.2));
  for (const x of [-0.6, 0.6]) g.add(box(mat('#6B7280'), 0.08, 0.42, 0.4, x, 0, 0));
  g.add(cyl(mat(PALETTE.trunk), 0.1, 0.9, -1.1, 0, -0.6, cyl6Geo));
  g.add(mesh(cone12Geo, mat(PALETTE.leafDark), 0.7, 1.3, 0.7, -1.1, 1.4, -0.6));
  g.add(mesh(cone12Geo, mat(PALETTE.leaf), 0.5, 0.9, 0.5, -1.1, 2.0, -0.6));
  g.add(box(mat('#B48C5A'), 0.5, 0.25, 0.5, 1.0, 0, 0.8));
  g.add(ball(mat('#FFFFFF'), 0.16, 1.0, 0.4, 0.8));
  return g;
}

/** 桥：一座小木桥跨过一条溪。两头牵挂、异地 */
function bridge() {
  const g = new THREE.Group();
  g.add(box(mat('#7FB6D9', { roughness: 0.3 }), 3.0, 0.05, 1.0, 0, 0, 0));
  g.add(box(mat(PALETTE.wood), 0.9, 0.12, 2.8, 0, 0.45, 0));
  for (const x of [-0.42, 0.42]) {
    g.add(box(mat('#6B4E2E'), 0.07, 0.5, 2.8, x, 0.5, 0));
    for (const z of [-1.3, -0.65, 0, 0.65, 1.3]) post(g, x, z, 0.95, '#6B4E2E');
  }
  for (const z of [-1.0, 1.0]) g.add(box(mat('#6B4E2E'), 1.0, 0.45, 0.14, 0, 0, z));
  g.add(ball(mat(PALETTE.rock), 0.28, 1.2, 0.1, 0.4, 0.7));
  g.add(ball(mat(PALETTE.rock), 0.2, -1.25, 0.08, -0.5, 0.7));
  return g;
}

/** 观景台：两级台阶的平台、栏杆、一面旗。站上了一个位置 */
function lookout() {
  const g = new THREE.Group();
  g.add(box(mat('#E6DCCB'), 2.4, 0.3, 2.4, 0, 0, 0));
  g.add(box(mat('#F6EFE3'), 1.8, 0.3, 1.8, 0, 0.3, 0));
  for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) post(g, x, z, 0.5);
  for (const [x, z, w, d] of [[0, 0.8, 1.6, 0.05], [0, -0.8, 1.6, 0.05], [0.8, 0, 0.05, 1.6], [-0.8, 0, 0.05, 1.6]]) {
    g.add(box(mat(PALETTE.wood), w, 0.05, d, x, 1.05 - 0.5, z));
  }
  g.add(cyl(mat(PALETTE.pole), 0.04, 1.6, -0.3, 0.6, -0.3));
  const cloth = box(mat('#2A6FDB'), 0.55, 0.34, 0.03, -0.02, 1.7, -0.3);
  g.add(cloth);
  return g;
}

/** 营地：一顶帐篷、一堆篝火。没落定、过渡期 */
function camp() {
  const g = new THREE.Group();
  const tent = mesh(cone12Geo, mat('#EE8434'), 1.05, 1.2, 1.05, -0.5, 0.6, -0.2);
  tent.rotation.y = Math.PI / 4;
  g.add(tent);
  g.add(box(mat('#3D2B1A'), 0.35, 0.55, 0.04, -0.5, 0, 0.55));
  g.add(cone(mat('#F3B63F', { emissive: '#F3B63F', emissiveIntensity: 0.9 }), 0.22, 0.55, 0.8, 0.1, 0.5));
  g.add(cone(mat('#E4572E', { emissive: '#E4572E', emissiveIntensity: 0.9 }), 0.13, 0.35, 0.8, 0.1, 0.5));
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    g.add(ball(mat(PALETTE.rock), 0.1, 0.8 + Math.cos(a) * 0.38, 0.06, 0.5 + Math.sin(a) * 0.38, 0.8));
  }
  const log = box(mat(PALETTE.trunk), 0.9, 0.2, 0.2, 0.6, 0, 1.2);
  g.add(log);
  return g;
}

/** 田地：几垄庄稼和一个稻草人。慢慢积累，也是选不出时的默认 */
function field() {
  const g = new THREE.Group();
  g.add(box(mat('#B48C5A'), 2.6, 0.08, 2.4, 0, 0, 0));
  for (let i = -2; i <= 2; i += 1) {
    g.add(box(mat('#9A7148'), 2.4, 0.1, 0.2, 0, 0.08, i * 0.45));
    for (let x = -1; x <= 1; x += 0.5) g.add(cone(mat(i % 2 ? '#7FB069' : '#8FBF6A'), 0.12, 0.4, x, 0.18, i * 0.45));
  }
  post(g, 1.0, -1.0, 1.0, PALETTE.wood);
  g.add(box(mat(PALETTE.wood), 0.6, 0.05, 0.05, 1.0, 0.8, -1.0));
  g.add(ball(mat('#F3B63F'), 0.14, 1.0, 1.15, -1.0));
  return g;
}

const PLACES = { yard, market, night, bench, bridge, lookout, camp, field };

/** 天气：画在情境点上方。晴是一颗太阳，多云是几朵云，雨是深色的云加雨丝 */
function weather(kind) {
  const g = new THREE.Group();
  g.position.y = 4.1;
  if (kind === 'sun') {
    const sun = mat('#FFC93C', { emissive: '#FFB020', emissiveIntensity: 0.9 });
    g.add(ball(sun, 0.42, 0, 0, 0));
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const ray = mesh(boxGeo, sun, 0.1, 0.1, 0.28, Math.sin(a) * 0.78, Math.cos(a) * 0.78, 0);
      ray.rotation.z = -a;
      g.add(ray);
    }
  } else {
    const color = kind === 'rain' ? '#7A8794' : '#F1F3F5';
    const cloud = mat(color);
    g.add(ball(cloud, 0.5, -0.45, 0, 0, 0.7));
    g.add(ball(cloud, 0.62, 0.1, 0.12, 0, 0.7));
    g.add(ball(cloud, 0.46, 0.65, -0.02, 0, 0.7));
    if (kind === 'rain') {
      const drop = mat('#5B7FB3');
      for (const [x, z, y] of [[-0.5, 0.1, -0.6], [-0.1, -0.1, -0.8], [0.3, 0.1, -0.55], [0.6, -0.1, -0.85], [0.0, 0.25, -1.0]]) {
        g.add(box(drop, 0.05, 0.38, 0.05, x, y, z));
      }
    }
  }
  g.userData.weather = kind;
  return g;
}

/** 情境点脚下的一片地，颜色随天气 */
export function createScenePad(kind, radius) {
  const g = new THREE.Group();
  const base = cyl(mat(GROUND[kind] || GROUND.cloud), radius, 0.05, 0, 0, 0, cylGeo);
  base.castShadow = false;
  g.add(base);
  const ring = cyl(mat(WEATHER_COLOR[kind] || '#7B8794'), radius + 0.1, 0.03, 0, 0, 0, cylGeo);
  ring.castShadow = false;
  g.add(ring);
  return g;
}

export function createScene(place, kind) {
  const key = PLACES[place] ? place : 'field';
  const g = new THREE.Group();
  g.add(PLACES[key]());
  g.add(weather(kind));
  g.userData.place = key;
  return g;
}

const VERDICT_COLOR = { ok: '#2F9E5B', hard: '#E0A100', no: '#E5484D' };

/** 表过态的情境点上方一颗小圆球：绿是能接受，黄是勉强，红是不行 */
export function createVerdictMark(verdict, height) {
  const color = VERDICT_COLOR[verdict] || '#999999';
  const g = new THREE.Group();
  g.position.y = height;
  g.add(ball(mat(color, { emissive: color, emissiveIntensity: 0.5 }), 0.26, 0, 0, 0));
  g.userData.spin = true;
  return g;
}

/** 警示桩：越过了他说不能动的事。情境点四周插一圈红白相间的小桩 */
export function createStakes() {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const x = Math.cos(a) * 2.2;
    const z = Math.sin(a) * 2.2;
    g.add(cyl(mat('#FFFFFF'), 0.07, 0.6, x, 0, z, cyl6Geo));
    g.add(cyl(mat('#E5484D'), 0.075, 0.2, x, 0.4, z, cyl6Geo));
  }
  return g;
}
