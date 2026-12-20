/**
 * 沙盘用到的颜色和材质。材质按颜色缓存并共用；
 * dimOf 返回同一材质的“变淡”版本，用于悬停时把其余的路和建筑压暗。
 */
import * as THREE from 'three';

export const PALETTE = {
  ground: '#CFE2B3',
  groundPatch: '#C2D9A4',
  plaza: '#EDE6D6',
  plazaRing: '#D8CDB6',
  wall: '#F6EFE3',
  wallShade: '#E6DCCB',
  window: '#5B7DA6',
  door: '#7A5A3C',
  wood: '#9A7148',
  dirt: '#CBA574',
  dirtRut: '#B48C5A',
  stoneBase: '#A9ADB3',
  stoneSlab: '#EEECE6',
  sign: '#F3B63F',
  signPost: '#7A5A3C',
  trunk: '#8A6642',
  leaf: '#7FB069',
  leafDark: '#5F9A56',
  rock: '#B9BDC2',
  skin: '#F2C9A0',
  walker: '#E4572E',
  flag: '#E4572E',
  pole: '#6B7280',
};

/** 十二种外观各自的主色，建筑屋顶、地台和界面标签共用 */
export const LOOK_COLOR = {
  office: '#3F7CAC',
  campus: '#2A6FDB',
  garage: '#EE8434',
  studio: '#2A9D8F',
  school: '#7C5CE0',
  home: '#C8553D',
  landmark: '#D1495B',
  hospital: '#E5484D',
  station: '#6C7A89',
  institution: '#8A6F4E',
  site: '#E0A100',
  crossroad: '#4B5563',
};

const cache = new Map();
const dimCache = new Map();

export function mat(color, extra) {
  const key = extra ? `${color}|${JSON.stringify(extra)}` : color;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0, flatShading: true, ...extra });
    cache.set(key, m);
  }
  return m;
}

export const fogMaterial = new THREE.MeshBasicMaterial({
  color: '#FFFFFF',
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
});

export function dimOf(material) {
  let d = dimCache.get(material);
  if (!d) {
    d = material.clone();
    d.transparent = true;
    d.opacity = material === fogMaterial ? 0.18 : 0.26;
    d.depthWrite = false;
    dimCache.set(material, d);
    d.userData.dimOf = material;
  }
  return d;
}

/** 把一个物体下的所有网格切到变淡或正常材质 */
export function setDim(object, dim) {
  object.traverse((o) => {
    if (!o.isMesh) return;
    const base = o.material.userData.dimOf || o.material;
    o.material = dim ? dimOf(base) : base;
    if (o.userData.cast0 === undefined) o.userData.cast0 = o.castShadow;
    o.castShadow = !dim && o.userData.cast0;
  });
}
