/**
 * 沙盘布局。纯函数：同一棵树得到同一组坐标。
 *
 * 坐标系：世界坐标 x/z，起点在原点。相机从 (+x, +y, +z) 方向看向地面，
 * 所以 +x 在屏幕上指向右下，+z 指向左下，两条轴就是等距画面里街道的两个方向。
 *
 * 整棵树沿 +x 生长：每走一步前进一列，所以越往右下时间越靠后，
 * 节点所在的列一旦定下就不再变。同一列里沿 z 方向排开。
 * 路沿着两条轴走，拐直角弯：从父节点出发走半列，横着走到子节点那一行，再走半列到达。
 *
 * 一个节点展开后，它的子树需要地方，会把同一列里相邻的子树沿 z 方向推开一些。
 * 所以展开节点时，已有的建筑可能沿 z 挪动，但不会换列。
 *
 * 每一步用了多久不靠路长表示，由路边的里程碑表示（引擎里画）。
 */

export const LAYOUT = {
  /** 相邻两列的间隔。取 12 时，不同列的两座建筑无论 z 差多少，在屏幕上都不会叠在一起 */
  col: 12,
  /** 同一列里相邻两座建筑的最小间隔 */
  row: 11,
  /** 两座建筑在屏幕横向、纵向上至少隔这么远（纵向已按视角压缩），两者都不满足才算重叠 */
  gapX: 7.6,
  gapY: 5.0,
  /** 一条路离别的建筑至少这么远 */
  roadClear: 3.4,
};

const SQRT1_2 = Math.SQRT1_2;
/** 等距视角下，地面上“屏幕向上”的长度在屏幕上被压缩的比例 */
const SIN_ELEV = 1 / Math.sqrt(3);
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;

export interface Point {
  x: number;
  z: number;
}

/** 地面坐标转成屏幕平面上的坐标（r 向右，u 向上，已按视角压缩） */
export function toScreen(p: Point) {
  return {
    r: (p.x - p.z) * SQRT1_2,
    u: (-p.x - p.z) * SQRT1_2 * SIN_ELEV,
  };
}

/** 两座建筑（连同名字）在屏幕上是否会叠在一起 */
export function overlaps(a: Point, b: Point): boolean {
  const sa = toScreen(a);
  const sb = toScreen(b);
  return Math.abs(sa.r - sb.r) < LAYOUT.gapX && Math.abs(sa.u - sb.u) < LAYOUT.gapY;
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const len2 = vx * vx + vz * vz || 1;
  const t = Math.min(Math.max(((p.x - a.x) * vx + (p.z - a.z) * vz) / len2, 0), 1);
  return Math.hypot(p.x - (a.x + vx * t), p.z - (a.z + vz * t));
}

/** 从父节点到子节点的路经过的点：走半列、横移到子节点那一行、再走半列 */
export function roadPath(parent: Point, child: Point): Point[] {
  const mid = (parent.x + child.x) / 2;
  if (Math.abs(parent.z - child.z) < 1e-6) return [parent, child];
  return [parent, { x: mid, z: parent.z }, { x: mid, z: child.z }, child];
}

/** 参与布局的一个节点。children 的顺序就是沿 z 方向排开的顺序 */
export interface LayoutNode {
  id: string;
  children: string[];
}

/**
 * 一棵子树占的地方，z 相对子树的根。
 * lo / hi 是子树在每一列（下标 0 是根所在的列）里 z 的最小值和最大值。
 */
interface Shape {
  z: Map<string, number>;
  depth: Map<string, number>;
  lo: number[];
  hi: number[];
}

function shapeOf(id: string, nodes: Map<string, LayoutNode>): Shape {
  const node = nodes.get(id) as LayoutNode;
  const kids = node.children.filter((c) => nodes.has(c));

  // 子树沿 z 方向一棵棵排：每一棵都紧贴着已经排好的那些，在任何一列都至少隔一行
  const placed: { shape: Shape; z: number }[] = [];
  const hi: number[] = [];
  for (const kid of kids) {
    const sub = shapeOf(kid, nodes);
    let z = 0;
    for (let d = 0; d < sub.lo.length; d += 1) {
      if (hi[d] !== undefined) z = Math.max(z, hi[d] + LAYOUT.row - sub.lo[d]);
    }
    for (let d = 0; d < sub.hi.length; d += 1) {
      hi[d] = hi[d] === undefined ? sub.hi[d] + z : Math.max(hi[d], sub.hi[d] + z);
    }
    placed.push({ shape: sub, z });
  }

  const shape: Shape = { z: new Map([[id, 0]]), depth: new Map([[id, 0]]), lo: [0], hi: [0] };
  if (!placed.length) return shape;

  // 父节点放在第一个和最后一个子节点的正中，这样它一定落在自己子树占的范围里
  const center = (placed[0].z + placed[placed.length - 1].z) / 2;
  for (const p of placed) {
    const dz = p.z - center;
    for (const [nid, z] of p.shape.z) {
      shape.z.set(nid, z + dz);
      shape.depth.set(nid, (p.shape.depth.get(nid) as number) + 1);
    }
    for (let d = 0; d < p.shape.lo.length; d += 1) {
      const k = d + 1;
      shape.lo[k] = shape.lo[k] === undefined ? p.shape.lo[d] + dz : Math.min(shape.lo[k], p.shape.lo[d] + dz);
      shape.hi[k] = shape.hi[k] === undefined ? p.shape.hi[d] + dz : Math.max(shape.hi[k], p.shape.hi[d] + dz);
    }
  }
  return shape;
}

/**
 * 给整棵树排位置。list 是已经露面的全部节点，rootId 是起点。
 * 返回每个节点的地面坐标，起点在原点。
 */
export function layoutTree(list: LayoutNode[], rootId: string): Map<string, Point> {
  const nodes = new Map(list.map((n) => [n.id, n]));
  const out = new Map<string, Point>();
  if (!nodes.has(rootId)) return out;
  const shape = shapeOf(rootId, nodes);
  for (const [id, z] of shape.z) {
    out.set(id, { x: round((shape.depth.get(id) as number) * LAYOUT.col), z: round(z) });
  }
  return out;
}
