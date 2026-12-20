/**
 * 十二种节点外观。每个函数返回一个以地面中心为原点的 Group，占地约 3×3。
 * 外形只表达“这是哪一类事”（上班、创业、读书、回家……），不表达其他数据。
 */
import * as THREE from 'three';
import { LOOK_COLOR, PALETTE, mat } from './materials.js';

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 20);
const cyl6Geo = new THREE.CylinderGeometry(1, 1, 1, 6);
const coneGeo = new THREE.ConeGeometry(1, 1, 4);
const cone12Geo = new THREE.ConeGeometry(1, 1, 12);
const sphereGeo = new THREE.SphereGeometry(1, 14, 10);

/** 三棱柱屋顶：底 1×1，高 1，屋脊沿 z 方向 */
const prismGeo = (() => {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0, 1);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g;
})();

/** 锯齿屋顶的一齿：直角三棱柱 */
const sawGeo = (() => {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(-0.5, 1);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g;
})();

function mesh(geo, material, sx, sy, sz, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** 底面落在 y 的盒子 */
const box = (material, w, h, d, x, y, z) => mesh(boxGeo, material, w, h, d, x, y + h / 2, z);
const cyl = (material, r, h, x, y, z, geo = cylGeo) => mesh(geo, material, r, h, r, x, y + h / 2, z);

const glass = () => mat(PALETTE.window, { roughness: 0.35 });

/** 朝向镜头的两面墙（+x 面和 +z 面）上各放几排窗 */
function windows(group, w, d, y, rows, cols, size = 0.32, cx = 0, cz = 0) {
  const g = glass();
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const t = cols === 1 ? 0 : c / (cols - 1) - 0.5;
      const wy = y + r * (size + 0.3);
      group.add(box(g, 0.04, size, size, cx + w / 2, wy, cz + t * (d - 0.8)));
      group.add(box(g, size, size, 0.04, cx + t * (w - 0.8), wy, cz + d / 2));
    }
  }
}

function tree(group, x, z, s = 1) {
  group.add(cyl(mat(PALETTE.trunk), 0.09 * s, 0.5 * s, x, 0, z, cyl6Geo));
  group.add(mesh(cone12Geo, mat(PALETTE.leafDark), 0.5 * s, 1.1 * s, 0.5 * s, x, 1.0 * s, z));
}

/** 写字楼：一栋规整的中层楼 */
function office(color) {
  const g = new THREE.Group();
  g.add(box(mat(PALETTE.wallShade), 2.6, 0.3, 2.6, 0, 0, 0));
  g.add(box(mat(PALETTE.wall), 2.2, 3.3, 2.2, 0, 0.3, 0));
  g.add(box(mat(color), 2.4, 0.2, 2.4, 0, 3.6, 0));
  g.add(box(mat(PALETTE.wallShade), 0.8, 0.4, 0.8, -0.4, 3.8, -0.4));
  windows(g, 2.2, 2.2, 0.95, 4, 3, 0.34);
  g.add(box(mat(PALETTE.door), 0.6, 0.55, 0.05, 0, 0.3, 1.11));
  return g;
}

/** 大厂园区：两栋楼中间架一座连廊，旁边有树 */
function campus(color) {
  const g = new THREE.Group();
  const wall = mat(PALETTE.wall);
  const roof = mat(color);
  g.add(box(wall, 1.2, 3.0, 1.9, -1.0, 0, 0));
  g.add(box(roof, 1.32, 0.16, 2.02, -1.0, 3.0, 0));
  g.add(box(wall, 1.2, 2.1, 1.9, 1.0, 0, 0));
  g.add(box(roof, 1.32, 0.16, 2.02, 1.0, 2.1, 0));
  g.add(box(mat(PALETTE.wallShade), 0.9, 0.5, 0.9, 0, 1.2, 0));
  g.add(box(roof, 0.9, 0.1, 1.05, 0, 1.7, 0));
  g.add(box(glass(), 0.7, 0.28, 0.04, 0, 1.31, 0.46));
  windows(g, 1.2, 1.9, 0.55, 3, 2, 0.3, -1.0, 0);
  windows(g, 1.2, 1.9, 0.55, 2, 2, 0.3, 1.0, 0);
  tree(g, 0, 1.35, 0.8);
  return g;
}

/** 创业车库：锯齿屋顶的小车间，带卷帘门和烟囱 */
function garage(color) {
  const g = new THREE.Group();
  g.add(box(mat(PALETTE.wall), 3, 1.5, 2.4, 0, 0, 0));
  const roof = mat(color);
  for (let i = 0; i < 3; i += 1) g.add(mesh(sawGeo, roof, 1, 0.75, 2.4, -1 + i, 1.5, 0));
  g.add(box(mat(PALETTE.wallShade), 0.45, 2.9, 0.45, -1.05, 0, -0.75));
  g.add(box(roof, 0.57, 0.22, 0.57, -1.05, 2.9, -0.75));
  g.add(box(mat('#8D99A6'), 1.1, 1.0, 0.05, 0.5, 0, 1.2));
  g.add(box(glass(), 0.5, 0.4, 0.05, -0.8, 0.6, 1.2));
  g.add(box(glass(), 0.04, 0.4, 0.5, 1.5, 0.6, -0.4));
  g.add(box(glass(), 0.04, 0.4, 0.5, 1.5, 0.6, 0.5));
  return g;
}

/** 独立工作室：带遮阳棚和招牌的小木屋 */
function studio(color) {
  const g = new THREE.Group();
  g.add(box(mat(PALETTE.wall), 2.0, 1.4, 1.9, -0.2, 0, -0.1));
  g.add(mesh(prismGeo, mat(color), 2.3, 1.0, 2.2, -0.2, 1.4, -0.1));
  g.add(box(mat(PALETTE.door), 0.5, 0.85, 0.05, -0.55, 0, 0.86));
  g.add(box(glass(), 0.55, 0.45, 0.05, 0.3, 0.55, 0.86));
  const awning = box(mat('#FFF3D6'), 1.0, 0.06, 0.6, 0.3, 1.08, 1.12);
  awning.rotation.x = 0.3;
  g.add(awning);
  g.add(cyl(mat(PALETTE.wood), 0.05, 1.3, 1.25, 0, 1.0));
  g.add(box(mat(color), 0.7, 0.4, 0.07, 1.25, 1.0, 1.0));
  tree(g, 1.25, -0.6);
  return g;
}

/** 学校：一排教室，中间一座钟楼 */
function school(color) {
  const g = new THREE.Group();
  const roof = mat(color);
  g.add(box(mat(PALETTE.wall), 3.1, 1.3, 1.7, 0, 0, -0.1));
  const ridge = mesh(prismGeo, roof, 1.9, 0.6, 3.3, 0, 1.3, -0.1);
  ridge.rotation.y = Math.PI / 2;
  g.add(ridge);
  g.add(box(mat(PALETTE.wall), 1.0, 2.7, 1.0, 0, 0, 0.45));
  const cap = mesh(coneGeo, roof, 0.85, 0.8, 0.85, 0, 3.1, 0.45);
  cap.rotation.y = Math.PI / 4;
  g.add(cap);
  const clock = mesh(cylGeo, mat('#FFFFFF'), 0.27, 0.05, 0.27, 0, 2.15, 0.96);
  clock.rotation.x = Math.PI / 2;
  g.add(clock);
  g.add(box(mat(PALETTE.door), 0.5, 0.8, 0.05, 0, 0, 0.96));
  const gl = glass();
  for (const x of [-1.15, -0.75, 0.75, 1.15]) g.add(box(gl, 0.28, 0.4, 0.04, x, 0.55, 0.76));
  for (const z of [-0.55, 0.15]) g.add(box(gl, 0.04, 0.4, 0.3, 1.55, 0.55, z));
  return g;
}

/** 住宅：坡屋顶的小房子，烟囱、树和栅栏 */
function home(color) {
  const g = new THREE.Group();
  g.add(box(mat(PALETTE.wall), 2.1, 1.35, 1.9, -0.3, 0, -0.2));
  g.add(mesh(prismGeo, mat(color), 2.4, 1.1, 2.2, -0.3, 1.35, -0.2));
  g.add(box(mat(PALETTE.wallShade), 0.32, 1.0, 0.32, -0.95, 1.5, -0.6));
  g.add(box(mat(PALETTE.door), 0.45, 0.8, 0.05, -0.3, 0, 0.76));
  const gl = glass();
  g.add(box(gl, 0.36, 0.36, 0.05, -0.95, 0.6, 0.76));
  g.add(box(gl, 0.36, 0.36, 0.05, 0.35, 0.6, 0.76));
  g.add(box(gl, 0.05, 0.36, 0.4, 0.76, 0.6, -0.2));
  tree(g, 1.35, -0.7, 1.15);
  const fence = mat('#FFFFFF');
  for (let i = 0; i < 6; i += 1) g.add(box(fence, 0.07, 0.34, 0.07, 0.95 + i * 0.13, 0, 1.35));
  g.add(box(fence, 0.78, 0.05, 0.05, 1.27, 0.2, 1.35));
  return g;
}

/** 城市地标：逐层收窄的高塔 */
function landmark(color) {
  const g = new THREE.Group();
  g.add(box(mat(PALETTE.wallShade), 2.6, 0.7, 2.6, 0, 0, 0));
  g.add(box(mat(PALETTE.wall), 1.8, 1.7, 1.8, 0, 0.7, 0));
  g.add(box(mat(color), 2.0, 0.16, 2.0, 0, 2.4, 0));
  g.add(box(mat(PALETTE.wall), 1.2, 1.4, 1.2, 0, 2.56, 0));
  g.add(box(mat(color), 1.36, 0.14, 1.36, 0, 3.96, 0));
  const spire = mesh(coneGeo, mat(color), 0.7, 1.3, 0.7, 0, 4.75, 0);
  spire.rotation.y = Math.PI / 4;
  g.add(spire);
  const orb = mesh(sphereGeo, mat('#FFD166', { emissive: '#FFB703', emissiveIntensity: 0.9 }), 0.16, 0.16, 0.16, 0, 5.5, 0);
  orb.userData.pulse = 0.16;
  g.add(orb);
  windows(g, 1.8, 1.8, 0.95, 2, 2, 0.3);
  windows(g, 1.2, 1.2, 2.85, 2, 2, 0.24);
  g.add(box(mat(PALETTE.door), 0.6, 0.5, 0.05, 0, 0, 1.31));
  return g;
}

/** 医院：白色的楼，楼顶小屋的两面各有一个十字 */
function hospital(color) {
  const g = new THREE.Group();
  const white = mat('#FBFBF8');
  g.add(box(white, 2.9, 2.0, 2.0, 0, 0, 0));
  g.add(box(mat(PALETTE.wallShade), 3.0, 0.14, 2.1, 0, 2.0, 0));
  g.add(box(white, 1.1, 0.8, 1.1, -0.6, 2.14, -0.2));
  const red = mat(color);
  g.add(box(red, 0.2, 0.62, 0.06, -0.6, 2.23, 0.37));
  g.add(box(red, 0.62, 0.2, 0.06, -0.6, 2.44, 0.37));
  g.add(box(red, 0.06, 0.62, 0.2, -0.03, 2.23, -0.2));
  g.add(box(red, 0.06, 0.2, 0.62, -0.03, 2.44, -0.2));
  windows(g, 2.9, 2.0, 0.55, 2, 4, 0.32);
  g.add(box(mat(color), 1.0, 0.08, 0.6, 0, 0.95, 1.25));
  g.add(box(glass(), 0.7, 0.8, 0.05, 0, 0, 1.01));
  return g;
}

/** 车站：站台、顶棚、候车室、长椅和一小段铁轨 */
function station(color) {
  const g = new THREE.Group();
  g.add(box(mat(PALETTE.plaza), 3.2, 0.28, 1.6, 0, 0, -0.5));
  const post = mat(PALETTE.pole);
  for (const x of [-1.3, 0, 1.3]) {
    g.add(cyl(post, 0.07, 1.6, x, 0.28, -0.1));
    g.add(cyl(post, 0.07, 1.6, x, 0.28, -0.95));
  }
  const roof = box(mat(color), 3.4, 0.14, 1.9, 0, 1.88, -0.5);
  roof.rotation.x = 0.1;
  g.add(roof);
  g.add(box(mat(PALETTE.wall), 1.0, 1.1, 0.7, -0.9, 0.28, -0.85));
  g.add(box(glass(), 0.5, 0.4, 0.04, -0.9, 0.75, -0.49));
  g.add(box(mat(PALETTE.wood), 0.9, 0.08, 0.3, 0.7, 0.55, -0.6));
  g.add(box(mat(PALETTE.wood), 0.08, 0.27, 0.3, 0.35, 0.28, -0.6));
  g.add(box(mat(PALETTE.wood), 0.08, 0.27, 0.3, 1.05, 0.28, -0.6));
  const tie = mat(PALETTE.wood);
  for (let i = 0; i < 8; i += 1) g.add(box(tie, 0.16, 0.06, 1.0, -1.4 + i * 0.4, 0, 0.95));
  const rail = mat('#7B8794');
  g.add(box(rail, 3.3, 0.08, 0.08, 0, 0.06, 0.65));
  g.add(box(rail, 3.3, 0.08, 0.08, 0, 0.06, 1.25));
  return g;
}

/** 机关单位：台基、立柱、山墙的厅堂 */
function institution(color) {
  const g = new THREE.Group();
  const stone = mat('#ECE8DF');
  g.add(box(mat(PALETTE.wallShade), 3.1, 0.22, 2.5, 0, 0, 0));
  g.add(box(mat(PALETTE.wallShade), 2.8, 0.2, 2.2, 0, 0.22, 0));
  g.add(box(mat(PALETTE.wall), 2.2, 1.4, 1.4, 0, 0.42, -0.2));
  for (let i = 0; i < 5; i += 1) g.add(cyl(stone, 0.13, 1.4, -1.15 + i * 0.575, 0.42, 0.85));
  for (let i = 0; i < 3; i += 1) g.add(cyl(stone, 0.13, 1.4, 1.15, 0.42, 0.85 - (i + 1) * 0.55));
  g.add(box(stone, 2.8, 0.2, 2.2, 0, 1.82, 0));
  const pediment = mesh(prismGeo, mat(color), 2.2, 0.75, 2.8, 0, 2.02, 0);
  pediment.rotation.y = Math.PI / 2;
  g.add(pediment);
  g.add(box(mat(PALETTE.door), 0.55, 0.9, 0.05, 0, 0.42, 0.52));
  return g;
}

/** 工地：只搭了框架的楼，旁边一台塔吊 */
function site(color) {
  const g = new THREE.Group();
  const beam = mat('#C9CED6');
  g.add(box(mat(PALETTE.wallShade), 2.3, 0.16, 2.1, -0.3, 0, 0.1));
  for (const x of [-1.3, -0.3, 0.7]) {
    for (const z of [-0.8, 0.1, 1.0]) g.add(box(beam, 0.14, 2.3, 0.14, x, 0.16, z));
  }
  for (const y of [1.2, 2.3]) {
    for (const z of [-0.8, 0.1, 1.0]) g.add(box(beam, 2.14, 0.12, 0.14, -0.3, y, z));
    for (const x of [-1.3, -0.3, 0.7]) g.add(box(beam, 0.14, 0.12, 1.94, x, y, 0.1));
  }
  g.add(box(mat(PALETTE.wall), 1.0, 1.04, 0.9, -0.8, 0.16, 0.55));
  const crane = mat(color);
  g.add(box(crane, 0.2, 4.1, 0.2, 1.35, 0, -1.0));
  g.add(box(crane, 2.9, 0.16, 0.16, 0.45, 3.75, -1.0));
  g.add(box(mat('#6B7280'), 0.5, 0.4, 0.4, 1.75, 3.45, -1.0));
  g.add(box(mat(PALETTE.pole), 0.03, 1.3, 0.03, -0.6, 2.45, -1.0));
  g.add(box(beam, 0.5, 0.1, 0.3, -0.6, 2.4, -1.0));
  return g;
}

/** 路口：没有建筑，一根指向三个方向的路标 */
function crossroad(color) {
  const g = new THREE.Group();
  g.add(cyl(mat(PALETTE.plazaRing), 1.1, 0.12, 0, 0.02, 0));
  g.add(cyl(mat(PALETTE.wood), 0.09, 2.5, 0, 0, 0));
  const arrows = [
    [0.55, 2.0, 0.35, color],
    [0.5, 1.6, -1.2, '#F3B63F'],
    [0.5, 1.2, 1.9, '#FFFFFF'],
  ];
  for (const [x, y, rot, c] of arrows) {
    const pivot = new THREE.Group();
    pivot.rotation.y = rot;
    pivot.add(box(mat(c), 1.0, 0.3, 0.07, x, y, 0));
    g.add(pivot);
  }
  g.add(mesh(sphereGeo, mat(color), 0.14, 0.14, 0.14, 0, 2.55, 0));
  return g;
}

const BUILDERS = { office, campus, garage, studio, school, home, landmark, hospital, station, institution, site, crossroad };

/** 各种外观的大致高度，用来放名字标签 */
export const LOOK_HEIGHT = {
  office: 4.3,
  campus: 3.3,
  garage: 3.1,
  studio: 2.5,
  school: 3.9,
  home: 2.6,
  landmark: 5.7,
  hospital: 3.0,
  station: 2.2,
  institution: 2.8,
  site: 4.2,
  crossroad: 2.8,
};

export function createBuilding(look) {
  const key = BUILDERS[look] ? look : 'crossroad';
  const g = BUILDERS[key](LOOK_COLOR[key]);
  g.userData.look = key;
  return g;
}

/** 建筑脚下的圆形地台，外圈颜色随外观 */
export function createPad(look, radius) {
  const g = new THREE.Group();
  const base = cyl(mat(PALETTE.plaza), radius, 0.1, 0, 0, 0, cylGeo);
  base.castShadow = false;
  g.add(base);
  const ring = cyl(mat(LOOK_COLOR[look] || '#999999'), radius + 0.16, 0.06, 0, 0, 0, cylGeo);
  ring.castShadow = false;
  g.add(ring);
  return g;
}

/** 到头的节点：地台旁边插一面深色小旗，表示这条线到这里为止 */
export function createEndMark() {
  const g = new THREE.Group();
  g.add(cyl(mat(PALETTE.pole), 0.05, 1.7, 1.75, 0.1, 1.2));
  const cloth = box(mat('#374151'), 0.6, 0.38, 0.03, 1.97, 1.35, 0.98);
  cloth.rotation.y = Math.PI / 4;
  cloth.userData.wave = 0;
  g.add(cloth);
  return g;
}

/** 发生过事件的节点：建筑上方悬着一颗转动的菱形，好事是金色，坏事是红色 */
export function createEventMark(tone, height) {
  const color = tone === 'good' ? '#FFC93C' : '#E5484D';
  const material = mat(color, { emissive: color, emissiveIntensity: 0.55 });
  const g = new THREE.Group();
  g.position.y = height;
  const top = mesh(coneGeo, material, 0.28, 0.4, 0.28, 0, 0.2, 0);
  const bottom = mesh(coneGeo, material, 0.28, 0.4, 0.28, 0, -0.2, 0);
  bottom.rotation.x = Math.PI;
  g.add(top, bottom);
  g.userData.spin = true;
  return g;
}

const headGeo = new THREE.SphereGeometry(1, 24, 18);
/** 头发：盖住头顶和后脑勺的一块球面 */
const hairGeo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);

/**
 * 小人：代表用户现在的位置。一个背着包的上班族，脸朝 +z。
 * 胳膊、腿、头各自挂在一个关节上，animateWalker 转这些关节让它走路、招手、张望。
 */
export function createWalker() {
  const g = new THREE.Group();
  const rig = new THREE.Group();
  rig.scale.setScalar(1.15);
  g.add(rig);

  // 小人正面背着太阳，自己带一点亮度，免得脸和衣服发暗
  const lit = (color, extra) => mat(color, { emissive: color, emissiveIntensity: 0.3, ...extra });
  const skin = lit(PALETTE.skin, { flatShading: false });
  const hoodie = lit(PALETTE.walker);
  const cream = lit('#FFF3D6');
  const pants = lit('#4A5568');
  const shoe = mat('#FFFFFF');
  const hair = lit('#5A3E2B', { flatShading: false });
  const dark = mat('#2B2D42', { flatShading: false });

  const leg = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.5, 0);
    pivot.add(box(pants, 0.16, 0.42, 0.18, 0, -0.42, 0));
    pivot.add(box(shoe, 0.18, 0.1, 0.28, 0, -0.5, 0.04));
    return pivot;
  };
  const arm = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.97, 0);
    pivot.add(box(hoodie, 0.13, 0.38, 0.15, 0, -0.38, 0));
    pivot.add(mesh(headGeo, skin, 0.075, 0.075, 0.075, 0, -0.43, 0));
    return pivot;
  };
  const legL = leg(-0.12);
  const legR = leg(0.12);
  const armL = arm(-0.325);
  const armR = arm(0.325);

  const torso = new THREE.Group();
  torso.add(box(hoodie, 0.5, 0.52, 0.3, 0, 0.48, 0));
  torso.add(box(cream, 0.3, 0.06, 0.32, 0, 0.96, 0));
  torso.add(box(cream, 0.2, 0.13, 0.02, 0, 0.58, 0.155));
  // 背包
  torso.add(box(lit('#3F7CAC'), 0.38, 0.42, 0.17, 0, 0.53, -0.235));
  torso.add(box(mat('#2F5F86'), 0.26, 0.16, 0.04, 0, 0.58, -0.335));

  const head = new THREE.Group();
  head.position.y = 1.0;
  head.add(mesh(headGeo, skin, 0.33, 0.32, 0.33, 0, 0.31, 0));
  const cap = mesh(hairGeo, hair, 0.36, 0.35, 0.36, 0, 0.32, -0.01);
  cap.rotation.x = -0.6;
  head.add(cap);
  // 刘海
  const fringe = mesh(headGeo, hair, 0.2, 0.07, 0.08, 0.05, 0.56, 0.24);
  fringe.rotation.z = -0.2;
  head.add(fringe);
  for (const x of [-0.12, 0.12]) {
    head.add(mesh(headGeo, dark, 0.04, 0.052, 0.025, x, 0.33, 0.305));
    head.add(mesh(headGeo, lit('#F2A49B', { flatShading: false }), 0.055, 0.035, 0.02, x * 1.65, 0.23, 0.27));
  }
  head.add(mesh(headGeo, dark, 0.045, 0.014, 0.015, 0, 0.2, 0.315));
  head.traverse((o) => {
    if (o.isMesh && o.scale.x < 0.1) o.castShadow = false;
  });

  rig.add(legL, legR, torso, armL, armR, head);
  g.userData.parts = { rig, legL, legR, armL, armR, head, gait: 0 };
  return g;
}

/**
 * 每帧摆一次小人的姿势。
 * 走路时甩胳膊迈腿；站着时轻轻起伏、左右张望，每隔几秒抬手招一下。
 */
export function animateWalker(walker, now, moving) {
  const p = walker.userData.parts;
  p.gait += ((moving ? 1 : 0) - p.gait) * 0.18;
  const idle = 1 - p.gait;
  const swing = Math.sin(now / 95) * 0.75 * p.gait;
  const cycle = (now % 7000) / 1500;
  const wave = cycle < 1 ? Math.min(Math.sin(cycle * Math.PI) * 1.8, 1) * idle : 0;

  p.legL.rotation.x = swing;
  p.legR.rotation.x = -swing;
  p.armL.rotation.x = -swing * 0.8;
  p.armR.rotation.x = swing * 0.8;
  p.armL.rotation.z = -0.07;
  p.armR.rotation.z = 0.07 + wave * (2.45 + Math.sin(now / 110) * 0.3);
  p.head.rotation.y = Math.sin(now / 1900) * 0.28 * idle;
  p.head.rotation.z = wave * -0.1;
  p.rig.position.y = Math.abs(Math.sin(now / 95)) * 0.08 * p.gait + (Math.sin(now / 650) * 0.015 + 0.015) * idle;
}

export const shared = { boxGeo, cylGeo, cyl6Geo, cone12Geo, sphereGeo, mesh, box, cyl };
