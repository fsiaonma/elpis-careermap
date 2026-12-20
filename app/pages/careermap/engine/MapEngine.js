/**
 * 2.5D 沙盘引擎：固定的等距正交视角，可以拖动平移、滚轮缩放，不能旋转。
 *
 * 引擎只负责把世界画出来，不做任何判断：
 *   一座建筑 = 一个节点；列 = 第几步（越往右下越靠后）；
 *   石板路 = 你说的 / 有出处 / 有真实案例，土路 = 推演；
 *   路边一块里程碑 ≈ 半年；建筑后面的雾 = 后面的路还没走到；
 *   路中间的栏杆 = 去前面那个节点还缺的东西，一道一样，旁边写着缺什么；
 *   变淡的部分 = 小人现在没走的那些平行世界。
 * 坐标由后端的布局算好，这里不改；节点的位置变了就平滑挪过去。
 */
import * as THREE from 'three';
import { LOOK_HEIGHT, animateWalker, createBuilding, createEndMark, createPad, createWalker } from './buildings.js';
import { LOOK_COLOR, setDim } from './materials.js';
import { SCENE_HEIGHT, WEATHER_COLOR, createScene, createScenePad, createStakes, createVerdictMark } from './scenes.js';
import { ROAD_WIDTH, createBarrier, createFog, createGround, createMilestones, createRoadPath, createScenery, distToSegment } from './roads.js';

const FRUSTUM = 40;
const PAD_R = 2.3;
/** 小人在节点旁边站的位置离中心多远 */
const STAND_R = PAD_R + 0.35;
/** 每个世界单位少于这么多像素时，标签只留名字，变淡的节点不显示名字 */
const FAR_PPU = 17;
const MILESTONES = { half: 1, one: 2, two: 4, three: 6 };
/** 栏杆：最后一道离地台多远、两道之间隔多远 */
const BARRIER_BACK = 0.7;
const BARRIER_STEP = 0.8;
const SCENERY_AREA = { minX: -40, maxX: 135, minZ: -95, maxZ: 95 };
/** 小人站着不动时朝哪边：稍微侧着身对着镜头 */
const IDLE_HEADING = 0.2;
/** 还没有世界时，沙盘上只有小人站在原点：镜头框住的范围（屏幕平面）和最大的缩放 */
const IDLE_BOUNDS = { minX: -3.5, maxX: 3.5, minY: -2.5, maxY: 4.5 };
const IDLE_ZOOM = 3;

/** 镜头方向：等距视角，仰角约 35.26° */
const CAM_OFFSET = new THREE.Vector3(1, 1, 1).multiplyScalar(60);
const SIN_ELEV = 1 / Math.sqrt(3);
/** 屏幕向右、屏幕向上在地面上的方向 */
const RIGHT = { x: Math.SQRT1_2, z: -Math.SQRT1_2 };
const UP = { x: -Math.SQRT1_2, z: -Math.SQRT1_2 };

const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
function easeBounce(t) {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const same = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6;

/** 从父节点到子节点的路经过的点。和后端 careermap.layout.ts 的 roadPath 是同一个算法 */
function roadPath(parent, child) {
  const mid = (parent.x + child.x) / 2;
  if (Math.abs(parent.z - child.z) < 1e-6) return [parent, child];
  return [parent, { x: mid, z: parent.z }, { x: mid, z: child.z }, child];
}

export class MapEngine {
  /**
   * handlers: onPick(nodeId | null)、onHover(nodeId | null)
   * texts: durationName(id) 把时长编号换成文字
   */
  constructor(host, handlers = {}, texts = {}) {
    this.host = host;
    this.handlers = handlers;
    this.texts = texts;
    this.nodes = new Map();
    this.tweens = [];
    this.insets = { left: 0, right: 0, top: 0, bottom: 0 };
    this.view = { x: 0, y: 0, zoom: 1 };
    this.camTarget = null;
    this.worldId = null;
    this.currentId = null;
    this.selectedId = null;
    this.hoverId = null;
    this.walkerAt = null;
    this.walk = null;
    this.layoutEpoch = 0;
    this.roadsDirty = false;
    this.disposed = false;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);

    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'cm-labels';
    host.appendChild(this.labelLayer);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -400, 800);

    this.scene.add(new THREE.HemisphereLight('#FFFDF6', '#C9D6B0', 1.25));
    this.sun = new THREE.DirectionalLight('#FFF3DC', 2.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this._placeSun({ x: 0, z: 0 }, 50);

    this.scene.add(createGround());
    this.sceneryGroup = new THREE.Group();
    this.roadGroup = new THREE.Group();
    this.nodeGroup = new THREE.Group();
    this.walker = createWalker();
    this.walker.rotation.y = IDLE_HEADING;
    this.scene.add(this.sceneryGroup, this.roadGroup, this.nodeGroup, this.walker);
    this._setScenery('careermap');

    this.hereLabel = this._label('cm-label cm-label--here', '你在这里');
    this.hereLabel.style.display = 'none';
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this._bind();
    this.resize();
    this._frame = this._frame.bind(this);
    this.raf = requestAnimationFrame(this._frame);
  }

  /* ───────────── 数据 ───────────── */

  _setScenery(seed) {
    this.sceneryGroup.clear();
    this.scenery = createScenery(String(seed), SCENERY_AREA);
    this.sceneryGroup.add(this.scenery);
    this.roadsDirty = true;
  }

  /** 清空沙盘（还没有世界时）：只剩小人站在原点 */
  clear() {
    for (const node of this.nodes.values()) {
      node.label.remove();
      node.gapLabel?.remove();
    }
    this.nodes.clear();
    this.nodeGroup.clear();
    this.roadGroup.clear();
    this.tweens = [];
    this.walk = null;
    this.walkerAt = null;
    this.currentId = null;
    this.selectedId = null;
    this.hoverId = null;
    this.worldId = null;
    this.walker.visible = true;
    this.roadsDirty = true;
  }

  /**
   * 把沙盘同步成 world 的样子。只画已经露面的节点（有 pos 的）。
   * 新节点：路铺过去、建筑落下；位置变了的节点：平滑挪过去；不在了的节点：拿掉。
   * 换了一个世界，或 instant 为 true 时不播放动画。
   */
  setWorld(world, { instant = false } = {}) {
    const fresh = this.worldId !== world.id;
    if (fresh) {
      this.clear();
      this.worldId = world.id;
      this._setScenery(world.id);
    }
    const still = instant || fresh;
    const shown = Object.values(world.nodes).filter((n) => n.pos);
    const ids = new Set(shown.map((n) => n.id));

    for (const [id, node] of this.nodes) {
      if (ids.has(id)) continue;
      node.label.remove();
      node.gapLabel?.remove();
      this.nodeGroup.remove(node.group);
      this.nodes.delete(id);
      if (this.selectedId === id) this.selectedId = null;
      if (this.hoverId === id) this.hoverId = null;
    }

    const added = [];
    let moved = false;
    for (const data of shown) {
      let node = this.nodes.get(data.id);
      if (!node) {
        node = {
          id: data.id,
          data,
          pos: { ...data.pos },
          from: { ...data.pos },
          target: { ...data.pos },
          growth: still ? 1 : 0,
          drop: still ? 1 : 0,
          dim: false,
        };
        node.group = new THREE.Group();
        node.group.userData = { kind: 'node', id: data.id };
        const isScene = data.kind === 'scene' && data.scene;
        if (isScene) {
          // 情境点：矮、散、带天气，不是建筑
          node.group.add(createScenePad(data.scene.weather, PAD_R - 0.45));
          node.group.add(createScene(data.scene.place, data.scene.weather));
        } else {
          node.group.add(createPad(data.look, PAD_R - 0.25));
          node.group.add(createBuilding(data.look));
        }
        node.group.visible = false;
        this.nodeGroup.add(node.group);
        node.label = this._label(`cm-label ${isScene ? 'cm-label--scene' : 'cm-label--building'}`, '');
        node.label.style.setProperty('--look', isScene ? WEATHER_COLOR[data.scene.weather] || '#666' : LOOK_COLOR[data.look] || '#666');
        this.nodes.set(data.id, node);
        if (!still) added.push(node);
      } else {
        node.data = data;
        if (!same(node.target, data.pos)) {
          node.from = { ...node.pos };
          node.target = { ...data.pos };
          node.moving = true;
          moved = true;
        }
      }
    }
    // 雾要看子节点有没有露面，所以等全部节点都建好再装点
    for (const node of this.nodes.values()) {
      this._decorate(node);
      this._refreshLabel(node);
    }

    if (moved) {
      if (still) {
        for (const node of this.nodes.values()) {
          node.pos = { ...node.target };
          node.moving = false;
        }
        this.layoutEpoch += 1;
      } else {
        const movers = [...this.nodes.values()].filter((n) => n.moving);
        this._tween(
          650,
          (t) => {
            const e = easeInOut(t);
            for (const node of movers) {
              node.pos = {
                x: node.from.x + (node.target.x - node.from.x) * e,
                z: node.from.z + (node.target.z - node.from.z) * e,
              };
            }
            this.layoutEpoch += 1;
            this.roadsDirty = true;
          },
          0,
          () => {
            for (const node of movers) node.moving = false;
          },
        );
      }
    }

    // 新节点：先铺路，路到了建筑再落下
    const base = moved ? 380 : 80;
    added.forEach((node, i) => {
      const delay = base + i * 200;
      this._tween(560, (t) => {
        node.growth = easeOut(t);
        this.roadsDirty = true;
      }, delay);
      this._tween(560, (t) => {
        node.drop = Math.max(t, 0.001);
      }, delay + 400);
    });

    const prev = this.currentId;
    this.currentId = world.currentId && this.nodes.has(world.currentId) ? world.currentId : null;
    this.walker.visible = Boolean(this.currentId);
    // 小人正要去的地方：走在半路上就是这一趟的目的地，否则就是脚下的节点
    const heading = this.walk ? this.walk.to : this.walkerAt;
    if (this.currentId && (this.walkerAt === null || !this.nodes.has(this.walkerAt) || (still && heading !== this.currentId))) {
      this.walkerAt = this.currentId;
      this.walk = null;
    } else if (this.currentId && this.currentId !== heading) {
      // 目的地没变时不动它：不播放动画的同步（比如只改了节点的状态）不该打断正在走的这一趟
      this._walkTo(this.currentId);
    }

    this._applyDim();
    this._updateSun();
    this.roadsDirty = true;

    if (fresh) this.fit();
    else if (!instant && (added.length || prev !== this.currentId)) this.focus();
  }

  /** 节点上随状态变化的小物件：雾、到头的旗子、事件的菱形 */
  _decorate(node) {
    const d = node.data;
    const hasShownKids = d.children.some((id) => this.nodes.has(id));
    const foggy = !hasShownKids && d.status !== 'end';
    if (foggy && !node.fog) {
      node.fog = createFog({ x: 1, z: 0 });
      node.group.add(node.fog);
      if (node.dim) setDim(node.fog, true);
    }
    if (node.fog) node.fog.visible = foggy;

    const ended = d.status === 'end';
    if (ended && !node.endMark) {
      node.endMark = createEndMark();
      node.group.add(node.endMark);
      if (node.dim) setDim(node.endMark, true);
    }
    if (node.endMark) node.endMark.visible = ended;

    if (d.kind === 'scene') {
      // 表过态的情境点：上方一颗小圆球，绿能接受、黄勉强、红不行
      const verdict = d.reaction?.verdict || null;
      if (node.verdict !== verdict) {
        if (node.verdictMark) node.group.remove(node.verdictMark);
        node.verdictMark = null;
        node.verdict = verdict;
        if (verdict) {
          node.verdictMark = createVerdictMark(verdict, SCENE_HEIGHT + 0.7);
          node.group.add(node.verdictMark);
          if (node.dim) setDim(node.verdictMark, true);
        }
      }
      // 越过了他说不能动的事：四周插一圈警示桩
      const crossed = Boolean(d.scene?.crossed?.length);
      if (node.crossedMark !== crossed) {
        if (node.stakes) node.group.remove(node.stakes);
        node.stakes = null;
        node.crossedMark = crossed;
        if (crossed) {
          node.stakes = createStakes();
          node.group.add(node.stakes);
          if (node.dim) setDim(node.stakes, true);
        }
      }
    }
  }

  _refreshLabel(node) {
    const d = node.data;
    const parts = [`<span class="cat">${escapeHtml(d.category)}</span>`];
    // 时间只写在情境上：选择本身不花时间，日子才有“过了多久”
    if (d.kind === 'scene') parts.push(`<span>${escapeHtml(this.texts.elapsedText?.(d.elapsedMonths) || '')}</span>`);
    if (d.kind === 'scene' && d.scene?.crossed?.length) parts.push('<span class="bad">越过了你的底线</span>');
    if (d.status === 'expanding') parts.push('<span class="busy">后面的路正在长出来</span>');
    else if (d.status === 'failed') parts.push('<span class="bad">后面的路没长出来</span>');
    else if (d.status === 'end') parts.push('<span class="end">到此为止</span>');
    if (d.kind === 'scene' && d.scene?.cause === 'outside') {
      parts.push(`<span class="evt evt--${d.scene.tone || 'bad'}">${d.scene.tone === 'good' ? '外面来了好事' : '外面出了变故'}</span>`);
    }
    node.label.innerHTML = `<div class="cm-label__name">${escapeHtml(d.title)}</div><div class="cm-label__meta">${parts.join('')}</div>`;
    node.label.classList.toggle('is-visited', Boolean(d.visited));
    node.label.classList.toggle('is-selected', this.selectedId === node.id);
    this._refreshGaps(node);
  }

  /** 去这个节点还缺的东西：路上每样拦一道栏杆，旁边列出名字。小人到过之后就不再拦 */
  _refreshGaps(node) {
    const d = node.data;
    const gaps = d.parentId && !d.visited ? d.gap || [] : [];
    const key = gaps.join('\n');
    if (key === (node.gapKey || '')) return;
    node.gapKey = key;
    node.gaps = gaps;
    this.roadsDirty = true;
    if (!gaps.length) {
      node.gapLabel?.remove();
      node.gapLabel = null;
      return;
    }
    if (!node.gapLabel) {
      node.gapLabel = this._label('cm-label cm-label--gap', '');
      node.gapLabel.style.display = 'none';
    }
    const items = gaps.map((g) => `<div class="cm-gap__item"><b>缺</b>${escapeHtml(shortGap(g))}</div>`).join('');
    node.gapLabel.innerHTML = `${items}<div class="cm-gap__count"><b>缺</b>${gaps.length} 项</div>`;
  }

  /* ───────────── 几何 ───────────── */

  _parentOf(node) {
    return node.data.parentId ? this.nodes.get(node.data.parentId) : null;
  }

  /** 从起点到这个节点经过的节点编号 */
  _lineTo(id) {
    const line = [];
    let node = this.nodes.get(id);
    while (node) {
      line.unshift(node.id);
      node = this._parentOf(node);
    }
    return line;
  }

  /** 这个节点前面那条路经过的点（去掉两头地台占的部分）。没有父节点时返回 null */
  _roadPoints(node, useTarget = false) {
    const parent = this._parentOf(node);
    if (!parent) return null;
    const a = useTarget ? parent.target : parent.pos;
    const b = useTarget ? node.target : node.pos;
    const pts = roadPath(a, b).map((p) => ({ ...p }));
    pts[0].x += PAD_R;
    pts[pts.length - 1].x -= PAD_R;
    return pts;
  }

  /** 没有变淡的节点：小人走过来的这条线、眼前的几个选择，以及鼠标指着或选中的那条线 */
  _activeIds() {
    const active = new Set();
    if (!this.currentId) return active;
    for (const id of this._lineTo(this.currentId)) active.add(id);
    const current = this.nodes.get(this.currentId);
    for (const id of current?.data.children || []) if (this.nodes.has(id)) active.add(id);
    for (const extra of [this.hoverId, this.selectedId]) {
      if (extra && this.nodes.has(extra)) for (const id of this._lineTo(extra)) active.add(id);
    }
    return active;
  }

  _applyDim() {
    const active = this._activeIds();
    for (const node of this.nodes.values()) {
      const dim = active.size > 0 && !active.has(node.id);
      if (node.dim !== dim) {
        node.dim = dim;
        setDim(node.group, dim);
        node.label.classList.toggle('is-dim', dim);
      }
    }
    this.roadsDirty = true;
  }

  _rebuildRoads() {
    this.roadGroup.clear();
    const segments = [];
    // 先画变淡的，再画正常的：两条路有一段重合时，正常的那条盖在上面
    const order = [...this.nodes.values()].sort((a, b) => Number(b.dim) - Number(a.dim));
    for (const node of order) {
      const pts = this._roadPoints(node);
      if (!pts) continue;
      for (let i = 1; i < pts.length; i += 1) segments.push([pts[i - 1], pts[i]]);
      if (node.growth <= 0) continue;
      const paved = node.data.basis !== 'guess';
      const narrow = node.data.kind === 'choice';
      const road = createRoadPath(pts, paved, node.growth, node.dim, narrow);
      if (!node.dim) road.position.y = 0.012;
      this.roadGroup.add(road);
      if (node.growth >= 1 && node.data.kind === 'scene' && node.data.scene) {
        const count = MILESTONES[node.data.scene.duration] || 2;
        const end = pts[pts.length - 1];
        this.roadGroup.add(createMilestones(end.x - 0.35, end.z + ROAD_WIDTH / 2 + 0.4, count, node.dim));
      }
      node.gapAt = null;
      if (node.growth >= 1 && node.gaps?.length) {
        // 拦在进这个节点的最后一段路上：这一段只属于它，不会和兄弟节点的路重合
        const a = pts[pts.length - 2];
        const b = pts[pts.length - 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
        const n = node.gaps.length;
        const step = Math.min(BARRIER_STEP, Math.max((len - BARRIER_BACK - 1) / n, 0.3));
        for (let i = 0; i < n; i += 1) {
          const back = BARRIER_BACK + i * step;
          this.roadGroup.add(createBarrier({ x: b.x - dir.x * back, z: b.z - dir.z * back }, dir, node.dim));
        }
        // 名字挂在这几道栏杆的正上方
        const mid = BARRIER_BACK + ((n - 1) * step) / 2;
        node.gapAt = { x: b.x - dir.x * mid, z: b.z - dir.z * mid };
      }
    }

    // 树和石头不对应数据，挡在路上或建筑上的就先藏起来
    if (this.scenery) {
      for (const item of this.scenery.userData.items) {
        const p = item.position;
        let clear = true;
        for (let i = 0; clear && i < segments.length; i += 1) {
          if (distToSegment(p, segments[i][0], segments[i][1]) < 2.4) clear = false;
        }
        if (clear) {
          for (const node of this.nodes.values()) {
            const dx = p.x - node.pos.x;
            const dz = p.z - node.pos.z;
            if (Math.hypot(dx, dz) < PAD_R + 1.8) clear = false;
            // 雾所在的那一块也空出来
            else if (dx > 0 && dx < 10 && Math.abs(dz) < 4) clear = false;
            if (!clear) break;
          }
        }
        // 还没有世界时小人站在原点，周围空出来
        if (clear && !this.nodes.size && Math.hypot(p.x, p.z) < 4.5) clear = false;
        item.visible = clear;
      }
    }
    this.roadsDirty = false;
  }

  /* ───────────── 动画 ───────────── */

  _tween(duration, update, delay = 0, done) {
    this.tweens.push({ start: performance.now() + delay, duration, update, done });
  }

  /** 小人在某个节点停留的位置：建筑朝镜头一侧的地台边上 */
  _standPoint(id, useTarget = false) {
    const node = this.nodes.get(id);
    if (!node) return { x: 0, z: 0 };
    const p = useTarget ? node.target : node.pos;
    return { x: p.x, z: p.z + STAND_R };
  }

  /**
   * 从一个节点走到另一个节点经过的点：沿着路走回共同的那个节点，再沿着路走过去。
   * 经过中间的节点时从地台边上绕过去，不穿过建筑。
   * 用建筑此刻的位置，不用最终位置：展开节点时旁边的建筑会平移，路也跟着挪。
   */
  _walkPoints(fromId, toId) {
    const a = this._lineTo(fromId);
    const b = this._lineTo(toId);
    let common = 0;
    while (common < a.length && common < b.length && a[common] === b[common]) common += 1;
    const seq = [...a.slice(common - 1).reverse(), ...b.slice(common)];
    const points = [this._standPoint(fromId)];
    const push = (p) => {
      if (!same(points[points.length - 1], p)) points.push(p);
    };
    const edge = (id, sign) => {
      const p = this.nodes.get(id).pos;
      return { x: p.x + sign * STAND_R, z: p.z };
    };
    for (let i = 0; i + 1 < seq.length; i += 1) {
      const u = this.nodes.get(seq[i]);
      const v = this.nodes.get(seq[i + 1]);
      const down = v.data.parentId === u.id;
      const path = down ? roadPath(u.pos, v.pos) : roadPath(v.pos, u.pos).reverse();
      const out = edge(u.id, down ? 1 : -1);
      const into = edge(v.id, down ? -1 : 1);
      // 从上一段路的终点换到这一段路的起点：不在同一侧就从地台边上绕半圈
      const last = points[points.length - 1];
      if (!same(last, out) && !same(last, this._standPoint(u.id))) push(this._standPoint(u.id));
      push(out);
      for (const p of path.slice(1, -1)) push(p);
      push(into);
    }
    push(this._standPoint(toId));
    return points;
  }

  _measureWalk(points) {
    const lengths = [];
    let total = 0;
    for (let i = 1; i < points.length; i += 1) {
      const d = Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      lengths.push(d);
      total += d;
    }
    return { lengths, total };
  }

  /**
   * 走路途中建筑挪了位置：按现在的路重算这一趟。
   * 进度还按原来的时间走，这样人一直贴在正在挪的路上。
   */
  _syncWalkPath() {
    const w = this.walk;
    if (!w || !this.nodes.has(w.to)) return;
    if (w.epoch === this.layoutEpoch) return;
    if (w.cut) {
      let here = w.cutOrigin;
      const viaNode = w.via && this.nodes.get(w.via);
      if (viaNode && w.cutViaPos) {
        here = {
          x: w.cutOrigin.x + (viaNode.pos.x - w.cutViaPos.x),
          z: w.cutOrigin.z + (viaNode.pos.z - w.cutViaPos.z),
        };
      }
      const rest = this.nodes.has(w.via) ? this._walkPoints(w.via, w.to) : [this._standPoint(w.to)];
      w.points = [here, ...rest.filter((p) => !same(here, p))];
      const measured = this._measureWalk(w.points);
      w.lengths = measured.lengths;
      w.total = measured.total;
      w.epoch = this.layoutEpoch;
      return;
    }
    if (!this.nodes.has(w.from)) return;
    w.points = this._walkPoints(w.from, w.to);
    const measured = this._measureWalk(w.points);
    w.lengths = measured.lengths;
    w.total = measured.total;
    w.epoch = this.layoutEpoch;
  }

  _walkTo(id) {
    if (!this.nodes.has(id)) return;
    let points;
    let from = this.walkerAt;
    let via = null;
    let cut = false;
    let cutOrigin = null;
    let cutViaPos = null;
    if (this.walk) {
      // 走到一半改了目的地：从脚下直接回到上一个目的地的站位，再出发
      const here = { x: this.walker.position.x, z: this.walker.position.z };
      via = this.walk.to;
      cut = true;
      cutOrigin = here;
      const viaNode = this.nodes.get(via);
      cutViaPos = viaNode ? { ...viaNode.pos } : null;
      const rest = viaNode ? this._walkPoints(via, id) : [this._standPoint(id)];
      points = [here, ...rest];
    } else {
      points = this._walkPoints(from, id);
    }
    const { lengths, total } = this._measureWalk(points);
    if (total < 0.05) {
      this.walkerAt = id;
      this.walk = null;
      return;
    }
    this.walk = {
      points,
      lengths,
      total,
      start: performance.now(),
      duration: clamp(total * 60, 600, 2600),
      from,
      via,
      cut,
      cutOrigin,
      cutViaPos,
      to: id,
      epoch: this.layoutEpoch,
    };
  }

  /* ───────────── 交互 ───────────── */

  setSelected(id) {
    this.selectedId = id && this.nodes.has(id) ? id : null;
    for (const node of this.nodes.values()) node.label.classList.toggle('is-selected', node.id === this.selectedId);
    this._applyDim();
  }

  setInsets(insets) {
    this.insets = { ...this.insets, ...insets };
    // 还没有世界时，面板收起或展开后让小人留在空出来的区域中间
    if (!this.nodes.size) this.fit(true);
  }

  _pick(event) {
    // 名字标签盖在建筑上方，点在标签上也算点中这座建筑
    for (const node of this.nodes.values()) {
      if (node.label.style.display === 'none') continue;
      const r = node.label.getBoundingClientRect();
      if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) {
        return node.id;
      }
    }
    // 点在“缺什么”的标签上，也算点中它拦着的那座建筑
    for (const node of this.nodes.values()) {
      if (!node.gapLabel || node.gapLabel.style.display === 'none') continue;
      const r = node.gapLabel.getBoundingClientRect();
      if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) {
        return node.id;
      }
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects([this.nodeGroup], true);
    for (const hit of hits) {
      if (hit.object.userData.fog) continue;
      let o = hit.object;
      while (o && !o.userData.kind) o = o.parent;
      if (o) return o.userData.id;
    }
    return null;
  }

  _setHover(id) {
    this.renderer.domElement.style.cursor = id ? 'pointer' : this.dragging ? 'grabbing' : 'grab';
    if (id === this.hoverId) return;
    this.hoverId = id;
    this._applyDim();
    this.handlers.onHover?.(id);
  }

  _bind() {
    const el = this.renderer.domElement;
    el.style.cursor = 'grab';
    el.style.touchAction = 'none';

    this._onDown = (e) => {
      if (e.button !== 0) return;
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // 个别环境不支持捕获指针，拖动仍可用，只是移出画布后会中断
      }
    };
    this._onMove = (e) => {
      if (this.drag) {
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        if (!this.drag.moved && Math.hypot(dx, dy) < 5) return;
        this.drag.moved = true;
        this.dragging = true;
        this.camTarget = null;
        const ppu = this._ppu();
        this.view.x -= dx / ppu;
        this.view.y += dy / ppu;
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
        el.style.cursor = 'grabbing';
        return;
      }
      this._setHover(this._pick(e));
    };
    this._onUp = (e) => {
      const drag = this.drag;
      this.drag = null;
      this.dragging = false;
      if (!drag) return;
      if (!drag.moved) this.handlers.onPick?.(this._pick(e));
      this._setHover(this._pick(e));
    };
    this._onLeave = () => {
      if (!this.drag) this._setHover(null);
    };
    this._onWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const ox = e.clientX - rect.left - rect.width / 2;
      const oy = e.clientY - rect.top - rect.height / 2;
      const ppu0 = this._ppu();
      const sx = this.view.x + ox / ppu0;
      const sy = this.view.y - oy / ppu0;
      this.view.zoom = clamp(this.view.zoom * Math.exp(-e.deltaY * 0.0012), 0.22, 3.2);
      const ppu1 = this._ppu();
      this.view.x = sx - ox / ppu1;
      this.view.y = sy + oy / ppu1;
      this.camTarget = null;
    };
    this._onResize = () => {
      this.resize();
    };

    el.addEventListener('pointerdown', this._onDown);
    el.addEventListener('pointermove', this._onMove);
    el.addEventListener('pointerup', this._onUp);
    el.addEventListener('pointercancel', this._onUp);
    el.addEventListener('pointerleave', this._onLeave);
    el.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('resize', this._onResize);
  }

  /* ───────────── 镜头 ───────────── */

  /** 屏幕上每个世界单位对应多少像素 */
  _ppu(zoom = this.view.zoom) {
    return (this.height * zoom) / FRUSTUM;
  }

  /** 地面上一点在“屏幕平面”里的坐标（单位仍是世界单位） */
  _screenOf(p) {
    return {
      x: p.x * RIGHT.x + p.z * RIGHT.z,
      y: (p.x * UP.x + p.z * UP.z) * SIN_ELEV,
    };
  }

  /** 一组节点（连同名字、雾）在屏幕平面里占的范围 */
  _boundsOf(ids) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const id of ids) {
      const node = this.nodes.get(id);
      if (!node) continue;
      const s = this._screenOf(node.target);
      minX = Math.min(minX, s.x - 6);
      maxX = Math.max(maxX, s.x + 7);
      minY = Math.min(minY, s.y - 5.5);
      maxY = Math.max(maxY, s.y + 9);
    }
    if (minX === Infinity) return { minX: -8, maxX: 8, minY: -6, maxY: 8 };
    return { minX, maxX, minY, maxY };
  }

  /** 让 bounds 落在没被面板挡住的区域里需要的镜头。keepZoom 为 true 时能不缩放就不缩放，并且尽量少移动 */
  _viewFor(bounds, keepZoom, maxZoom = 1.3) {
    // 名字标签的宽度不随缩放变小，左右各多留一些，免得最外侧的名字被面板盖住
    const left = this.insets.left + 70;
    const right = this.insets.right + 70;
    const { top, bottom } = this.insets;
    const freeW = Math.max(this.width - left - right, 200);
    const freeH = Math.max(this.height - top - bottom, 200);
    const fitZoom = Math.min(freeW / (bounds.maxX - bounds.minX), freeH / (bounds.maxY - bounds.minY)) * (FRUSTUM / this.height);
    const zoom = keepZoom ? Math.min(this.view.zoom, clamp(fitZoom, 0.22, 1.5)) : clamp(fitZoom, 0.22, maxZoom);
    const ppu = this._ppu(zoom);
    // 可见区域相对镜头中心的范围（屏幕平面，y 向上）
    const a = (left - this.width / 2) / ppu;
    const b = (this.width / 2 - right) / ppu;
    const c = -(this.height / 2 - bottom) / ppu;
    const d = (this.height / 2 - top) / ppu;
    if (!keepZoom) {
      return { x: (bounds.minX + bounds.maxX) / 2 - (a + b) / 2, y: (bounds.minY + bounds.maxY) / 2 - (c + d) / 2, zoom };
    }
    let { x, y } = this.view;
    if (bounds.minX < x + a) x = bounds.minX - a;
    else if (bounds.maxX > x + b) x = bounds.maxX - b;
    if (bounds.minY < y + c) y = bounds.minY - c;
    else if (bounds.maxY > y + d) y = bounds.maxY - d;
    return { x, y, zoom };
  }

  /** 看全整座沙盘 */
  fit(animate = false) {
    const target = this.nodes.size
      ? this._viewFor(this._boundsOf(this.nodes.keys()), false)
      : this._viewFor(IDLE_BOUNDS, false, IDLE_ZOOM);
    if (animate) this.camTarget = target;
    else {
      this.view = target;
      this.camTarget = null;
    }
  }

  /** 镜头挪到能看见小人所在的节点和眼前的几个选择；已经看得见就不动 */
  focus() {
    const current = this.nodes.get(this.currentId);
    if (!current) return;
    const ids = [current.id, ...current.data.children.filter((id) => this.nodes.has(id))];
    this.camTarget = this._viewFor(this._boundsOf(ids), true);
  }

  /** 镜头挪到能看见这个节点；已经看得见就不动 */
  showNode(id) {
    if (this.nodes.has(id)) this.camTarget = this._viewFor(this._boundsOf([id]), true);
  }

  _updateSun() {
    let minX = -10;
    let maxX = 10;
    let minZ = -10;
    let maxZ = 10;
    for (const node of this.nodes.values()) {
      minX = Math.min(minX, node.target.x);
      maxX = Math.max(maxX, node.target.x);
      minZ = Math.min(minZ, node.target.z);
      maxZ = Math.max(maxZ, node.target.z);
    }
    const reach = Math.max(maxX - minX, maxZ - minZ) / 2 + 16;
    this._placeSun({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }, reach);
  }

  _placeSun(center, reach) {
    this.sun.position.set(center.x - 34, 62, center.z + 20);
    this.sun.target.position.set(center.x, 0, center.z);
    const cam = this.sun.shadow.camera;
    cam.left = -reach;
    cam.right = reach;
    cam.top = reach;
    cam.bottom = -reach;
    cam.near = 1;
    cam.far = 260;
    cam.updateProjectionMatrix();
  }

  _applyCamera() {
    const gx = this.view.x * RIGHT.x + (this.view.y / SIN_ELEV) * UP.x;
    const gz = this.view.x * RIGHT.z + (this.view.y / SIN_ELEV) * UP.z;
    this.camera.position.set(gx + CAM_OFFSET.x, CAM_OFFSET.y, gz + CAM_OFFSET.z);
    this.camera.lookAt(gx, 0, gz);
    this.camera.zoom = this.view.zoom;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  resize() {
    this.width = this.host.clientWidth || 1;
    this.height = this.host.clientHeight || 1;
    const aspect = this.width / this.height;
    this.camera.left = (-FRUSTUM * aspect) / 2;
    this.camera.right = (FRUSTUM * aspect) / 2;
    this.camera.top = FRUSTUM / 2;
    this.camera.bottom = -FRUSTUM / 2;
    this.renderer.setSize(this.width, this.height);
  }

  /* ───────────── 每帧 ───────────── */

  _frame(now) {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this._frame);

    for (let i = this.tweens.length - 1; i >= 0; i -= 1) {
      const tw = this.tweens[i];
      if (now < tw.start) continue;
      const t = Math.min((now - tw.start) / tw.duration, 1);
      tw.update(t);
      if (t >= 1) {
        this.tweens.splice(i, 1);
        tw.done?.();
      }
    }

    for (const node of this.nodes.values()) {
      const g = node.group;
      g.visible = node.drop > 0;
      g.position.set(node.pos.x, (1 - easeBounce(node.drop)) * 9, node.pos.z);
      if (node.verdictMark) node.verdictMark.position.y = SCENE_HEIGHT + 0.7 + Math.sin(now / 500) * 0.1;
      if (node.endMark) node.endMark.children[1].rotation.y = Math.PI / 4 + Math.sin(now / 300) * 0.18;
    }
    if (this.roadsDirty) this._rebuildRoads();

    this._updateWalker(now);
    if (this.camTarget) {
      const t = this.camTarget;
      this.view.x += (t.x - this.view.x) * 0.1;
      this.view.y += (t.y - this.view.y) * 0.1;
      this.view.zoom += (t.zoom - this.view.zoom) * 0.1;
      if (Math.abs(t.x - this.view.x) < 0.02 && Math.abs(t.y - this.view.y) < 0.02 && Math.abs(t.zoom - this.view.zoom) < 0.002) {
        this.camTarget = null;
      }
    }
    this._applyCamera();
    this.renderer.render(this.scene, this.camera);
    this._updateLabels();
  }

  _updateWalker(now) {
    if (!this.walker.visible) return;
    const w = this.walk;
    let p;
    let heading = IDLE_HEADING;
    if (w) {
      this._syncWalkPath();
      if (this.walk && this.walk.total < 0.05) {
        this.walkerAt = this.walk.to;
        this.walk = null;
      }
    }
    const trip = this.walk;
    if (trip) {
      const t = Math.min((now - trip.start) / trip.duration, 1);
      let dist = easeInOut(t) * trip.total;
      let i = 0;
      while (i < trip.lengths.length - 1 && dist > trip.lengths[i]) {
        dist -= trip.lengths[i];
        i += 1;
      }
      const a = trip.points[i];
      const b = trip.points[i + 1] || a;
      const k = trip.lengths[i] ? Math.min(dist / trip.lengths[i], 1) : 1;
      p = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
      if (trip.lengths[i] > 1e-6) heading = Math.atan2(b.x - a.x, b.z - a.z);
      if (t >= 1) {
        this.walkerAt = trip.to;
        this.walk = null;
      }
    } else {
      p = this._standPoint(this.walkerAt);
    }
    // 有世界时站在地台上，没有世界时直接站在草地上
    this.walker.position.set(p.x, this.currentId ? 0.1 : 0, p.z);
    // 朝走的方向转身，走最近的那一侧
    const r = this.walker.rotation.y;
    this.walker.rotation.y = r + Math.atan2(Math.sin(heading - r), Math.cos(heading - r)) * 0.2;
    animateWalker(this.walker, now, Boolean(this.walk));
  }

  _label(className, html) {
    const el = document.createElement('div');
    el.className = className;
    el.innerHTML = html;
    this.labelLayer.appendChild(el);
    return el;
  }

  /** anchor：标签的哪个位置对准这个点。默认是底边中点，也就是标签在点的正上方 */
  _place(el, v, visible, anchor = '-50%, -100%') {
    if (!visible) {
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    v.project(this.camera);
    const x = (v.x * 0.5 + 0.5) * this.width;
    const y = (-v.y * 0.5 + 0.5) * this.height;
    if (el.style.display === 'none') el.style.display = '';
    el.style.transform = `translate(${anchor}) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  _updateLabels() {
    const v = new THREE.Vector3();
    const far = this._ppu() < FAR_PPU;
    this.labelLayer.classList.toggle('is-far', far);
    for (const node of this.nodes.values()) {
      const h = node.data.kind === 'scene' ? SCENE_HEIGHT + 1.9 : (LOOK_HEIGHT[node.data.look] || 3) + 0.5;
      v.set(node.pos.x, h, node.pos.z);
      this._place(node.label, v, node.drop >= 1 && !(far && node.dim));
      if (node.gapLabel) {
        // 变淡的路上只留栏杆，不写名字，免得和眼前这几条路的名字挤在一起
        const at = node.gapAt;
        if (at) v.set(at.x, 0.95, at.z);
        // 往来路那一侧偏一些，让开前面建筑自己的名字
        this._place(node.gapLabel, v, Boolean(at) && this.hoverId === node.id && node.drop >= 1, '-96%, -100%');
      }
    }
    v.set(this.walker.position.x, 0, this.walker.position.z);
    this._place(this.hereLabel, v, this.walker.visible, '-50%, 8px');
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this._onDown);
    el.removeEventListener('pointermove', this._onMove);
    el.removeEventListener('pointerup', this._onUp);
    el.removeEventListener('pointercancel', this._onUp);
    el.removeEventListener('pointerleave', this._onLeave);
    el.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
    el.remove();
    this.labelLayer.remove();
  }
}

/** 路上的“缺什么”只留几个字，免得标签把画面挤乱。已经存下来的长句子也按这个长度画 */
function shortGap(text) {
  return Array.from(String(text ?? '').trim()).slice(0, 5).join('');
}

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
