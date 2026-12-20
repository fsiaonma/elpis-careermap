<template>
  <div class="cm-root" :class="{ 'has-detail': detailOpen }" :style="{ '--left': `${leftInset}px`, '--right': `${rightInset}px` }">
    <div ref="canvasHost" class="cm-canvas"></div>

    <ChatPanel
      v-if="boot"
      :messages="world?.messages || []"
      :stage="world?.stage || 'intake'"
      :examples="boot.examples"
      :busy="busy"
      :status-text="statusText"
      :error="chatError"
      :readonly="readonly"
      :llm-enabled="boot.llmEnabled"
      :model="boot.model"
      :collapsed="leftCollapsed"
      :unread="unread"
      :title="ready ? world.brief.title : ''"
      :nodes="world?.nodes || {}"
      :assumptions="world?.brief?.assumptions || []"
      :privacy="boot.privacy"
      :reactions="reactionCount"
      :current-id="world?.currentId || ''"
      :pending-scene="pendingScene"
      @react="doReact"
      @send="send"
      @toggle="toggleLeft"
      @focus="select"
    />

    <div class="cm-top">
      <div v-if="loadError" class="cm-bar cm-bar--error">{{ loadError }}</div>
      <StatusBar
        v-if="ready && current"
        :title="world.brief.title"
        :when="elapsedText(current.elapsedMonths)"
        :dims="boot.dims"
        :node="current"
        :line="line"
        @pick="select"
      />
      <div v-if="working" class="cm-bar cm-working" role="status" aria-live="polite">
        <span class="cm-working__track"><i></i></span>
        <span class="cm-working__text">{{ workingText }}</span>
        <span class="cm-working__sec">{{ elapsed }} 秒</span>
        <span class="cm-working__hint">推演中，请先别操作其他地方</span>
        <button v-if="elapsed >= 60" type="button" class="cm-link" @click="reload">比平时久，刷新状态</button>
      </div>
      <div v-if="awaiting" class="cm-bar cm-bar--event cm-bar--bad">
        <span class="cm-bar__mark"></span>
        <span class="cm-bar__text">你走进了「{{ awaiting.title }}」。表个态，后面的选择才会出现。</span>
        <button type="button" class="cm-link" @click="toggleLeft">去对话里表态</button>
      </div>
      <div v-if="notice" class="cm-bar cm-bar--error">{{ notice }}</div>
    </div>

    <div v-if="ready" class="cm-tools">
      <button type="button" class="cm-btn" :class="{ on: legendOpen }" @click="toggleLegend">图例</button>
      <button type="button" class="cm-btn" @click="engine?.fit(true)">看全图</button>
      <button type="button" class="cm-btn" @click="engine?.focus()">回到小人</button>
      <button type="button" class="cm-btn" @click="copyLink">{{ copied ? '链接已复制' : '复制分享链接（只读）' }}</button>
      <a v-if="!readonly" class="cm-btn" :class="{ 'is-locked': working }" :href="homeUrl" :title="working ? '推演中，请稍候' : ''" @click="guardLink">重新开始</a>
      <button v-if="!readonly" type="button" class="cm-btn cm-btn--danger" :disabled="working" :title="working ? '推演中，请稍候' : ''" @click="deleteMine">删除这个世界</button>
    </div>

    <div v-if="ready && legendOpen" class="cm-legend">
      <div v-for="item in legend" :key="item.id"><i class="lg" :class="`lg--${item.id}`"></i>{{ item.text }}</div>
    </div>

    <DetailPanel
      v-if="detailOpen"
      :key="selected.id"
      :world="world"
      :node="selected"
      :boot="boot"
      :when="elapsedText(selected.elapsedMonths)"
      :is-current="selected.id === world.currentId"
      :readonly="readonly"
      :busy="working"
      :branching="branching"
      @close="select(null)"
      @go="go"
      @retry="retry"
      @branch="addPath"
      @more="addThree"
      @ask="send({ text: $event, force: false })"
      @react="doReact"
      @open-trace="traceRuns = $event"
    />

    <TraceModal v-if="traceRuns" :runs="traceRuns" @close="traceRuns = null" />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { addBranch, addMore, chatStream, deleteWorld, expandNode, fetchBootstrap, fetchShared, fetchWorld, moveTo, prefetchNode, reactNode } from './api.js';
import ChatPanel from './components/ChatPanel.vue';
import DetailPanel from './components/DetailPanel.vue';
import StatusBar from './components/StatusBar.vue';
import TraceModal from './components/TraceModal.vue';
import { MapEngine } from './engine/MapEngine.js';
import './styles/careermap.less';

const LEFT_WIDTH = 380;
const RIGHT_WIDTH = 440;
/** 对话收起后留在边上的窄条占的宽度 */
const RAIL_WIDTH = 64;

/** 对话收起与否记在浏览器里，刷新后保持 */
function remembered(key) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function remember(key, on) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // 存不了就只在这次打开期间有效
  }
}

const params = new URLSearchParams(location.search);
/** 带 s= 的是分享出去的只读链接（分享编号，不是世界编号）：只能看，不会触发任何生成 */
const shareId = params.get('s');
const readonly = Boolean(shareId);
const homeUrl = location.pathname;

const canvasHost = ref(null);
const engine = shallowRef(null);
const boot = ref(null);
const world = shallowRef(null);
const selectedId = ref(null);
const busy = ref(false);
const branching = ref(false);
const statusText = ref('');
const chatError = ref('');
const loadError = ref('');
const notice = ref('');
const traceRuns = ref(null);
const copied = ref(false);

const leftCollapsed = ref(remembered('careermap.left'));
const unread = ref(false);
/** 图例默认开着；用户收起过就记住，不再自己弹出来 */
const legendOpen = ref(!remembered('careermap.legendOff'));

/** 正在预先生成的节点，避免重复发请求 */
const prefetching = new Set();
let pollTimer = null;
/** 每个预先生成是什么时候开始的；太久没结果就不再等它 */
const prefetchAt = new Map();
let noticeTimer = null;

const ready = computed(() => world.value?.stage === 'ready');
const current = computed(() => world.value?.nodes?.[world.value.currentId] || null);
const selected = computed(() => {
  const node = world.value?.nodes?.[selectedId.value];
  return node && node.pos ? node : null;
});

const detailOpen = computed(() => Boolean(selected.value));
const leftInset = computed(() => (leftCollapsed.value ? RAIL_WIDTH : LEFT_WIDTH));
const rightInset = computed(() => (detailOpen.value ? RIGHT_WIDTH : 12));

/** 图例只列这张图上真的出现了的东西 */
const legend = computed(() => {
  const nodes = world.value?.nodes || {};
  const shown = Object.values(nodes).filter((n) => n.pos);
  const onLine = new Set(line.value.map((n) => n.id));
  const roads = shown.filter((n) => n.parentId);
  const has = {
    stone: roads.some((n) => n.basis !== 'guess'),
    dirt: roads.some((n) => n.basis === 'guess'),
    mile: roads.length > 0,
    gap: roads.some((n) => !n.visited && n.gap?.length),
    fog: shown.some((n) => n.status !== 'end' && !n.children.some((id) => nodes[id]?.pos)),
    dim: roads.some((n) => !onLine.has(n.id) && !onLine.has(n.parentId)),
    sun: shown.some((n) => n.kind === 'scene' && n.scene?.weather === 'sun'),
    cloud: shown.some((n) => n.kind === 'scene' && n.scene?.weather === 'cloud'),
    rain: shown.some((n) => n.kind === 'scene' && n.scene?.weather === 'rain'),
    mark: shown.some((n) => n.reaction),
    stake: shown.some((n) => n.scene?.crossed?.length),
  };
  return [
    { id: 'stone', text: '石板路：你自己提到的选项；窄路是选择，宽路通向日子' },
    { id: 'dirt', text: '土路：模型的推演' },
    { id: 'mile', text: '里程碑：一块约半年（走向一个日子的路上）' },
    { id: 'gap', text: '栏杆：去那里还缺的东西' },
    { id: 'fog', text: '雾：还没走到' },
    { id: 'dim', text: '变淡：没走的平行世界' },
    { id: 'sun', text: '晴：这样的日子偏顺' },
    { id: 'cloud', text: '多云：不好不坏' },
    { id: 'rain', text: '雨：这样的日子偏难' },
    { id: 'mark', text: '小球：你的反应（绿能接受，黄勉强，红不行）' },
    { id: 'stake', text: '红白桩：越过了你说不能动的事' },
  ].filter((item) => has[item.id]);
});

/** 从起点到小人所在节点经过的节点 */
const line = computed(() => {
  const out = [];
  let node = current.value;
  while (node) {
    out.unshift(node);
    node = node.parentId ? world.value.nodes[node.parentId] : null;
  }
  return out;
});

/** 小人已经走到、后面的路还在生成：顶部给一条明确的进度提示，不用点开详情才知道 */
const growing = computed(() => {
  const node = current.value;
  if (readonly || !node || !node.visited || !boot.value?.llmEnabled) return null;
  return ['sealed', 'expanding'].includes(node.status) && !node.children.some((id) => world.value.nodes[id]?.pos) ? node : null;
});

/** 任何一项在等模型的事：对话、加路、表态、长路。期间别的操作一律拦住 */
const working = computed(() => busy.value || Boolean(growing.value));
const workingText = computed(() => {
  if (busy.value) return statusText.value || '正在想';
  return growing.value ? `正在推演「${growing.value.title}」后面的路，一般要二三十秒` : '';
});
const elapsed = ref(0);
let elapsedTimer = null;
watch(
  working,
  (on) => {
    clearInterval(elapsedTimer);
    elapsed.value = 0;
    if (!on) return;
    const start = Date.now();
    elapsedTimer = setInterval(() => (elapsed.value = Math.floor((Date.now() - start) / 1000)), 1000);
  },
  { immediate: true },
);

function guardLink(event) {
  if (!working.value) return;
  event.preventDefault();
  warn('正在推演，请等它完成再操作');
}

/** 已经表过态的情境有几个 */
const reactionCount = computed(() => Object.values(world.value?.nodes || {}).filter((n) => n.reaction).length);

/** 小人站着的情境还没表态：表态在左边对话里做 */
const pendingScene = computed(() => {
  const node = current.value;
  if (readonly || !node || node.kind !== 'scene' || !node.visited || node.reaction || !boot.value?.llmEnabled) return null;
  return node;
});

/** 对话收起时，顶部提醒一句，点了就展开对话 */
const awaiting = computed(() => (leftCollapsed.value ? pendingScene.value : null));

function elapsedText(months) {
  if (months <= 0) return '现在';
  if (months < 12) return '约半年后';
  const years = Math.floor(months / 12);
  return months % 12 >= 6 ? `约 ${years} 年半后` : `约 ${years} 年后`;
}

function warn(text) {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ''), 6000);
}

function applyInsets() {
  engine.value?.setInsets({
    left: leftInset.value,
    right: rightInset.value,
    top: ready.value ? 170 : 20,
    bottom: 56,
  });
}

/**
 * 用后端返回的世界替换当前的。几个请求可能同时在路上，
 * 后端每次保存都会更新 updatedAt，比手上这份旧的就不要。
 */
function apply(next, { instant = false } = {}) {
  const cur = world.value;
  if (cur && cur.id === next.id && next.updatedAt < cur.updatedAt) return;
  world.value = next;
  if (selectedId.value && !next.nodes[selectedId.value]?.pos) selectedId.value = null;
  applyInsets();
  if (next.stage === 'ready') {
    engine.value?.setWorld(next, { instant });
    engine.value?.setSelected(selectedId.value);
  }
  const url = readonly ? `${location.pathname}?s=${shareId}` : `${location.pathname}?id=${next.id}`;
  if (location.pathname + location.search !== url) history.replaceState(null, '', url);
}

/** 请求还没回来时，先在本地把节点标成“正在长”，让沙盘上有反馈 */
function markExpanding(nodeId) {
  const w = world.value;
  const node = w?.nodes[nodeId];
  if (!node) return;
  const next = { ...w, nodes: { ...w.nodes, [nodeId]: { ...node, status: 'expanding' } } };
  world.value = next;
  engine.value?.setWorld(next, { instant: true });
}

function toggleLeft() {
  leftCollapsed.value = !leftCollapsed.value;
  remember('careermap.left', leftCollapsed.value);
  if (!leftCollapsed.value) unread.value = false;
  applyInsets();
}

function toggleLegend() {
  legendOpen.value = !legendOpen.value;
  remember('careermap.legendOff', !legendOpen.value);
}

/**
 * 对话收起时来了新的回答或追问：只在窄条上亮一个点，不打断看图。
 * 唯一的例外是出图之前的追问，那是必须回答的，自动展开。
 */
watch(
  () => world.value?.messages?.length || 0,
  (count, before) => {
    if (!leftCollapsed.value || count <= before) return;
    const last = world.value.messages[count - 1];
    if (last.role !== 'assistant' || last.kind === 'note') return;
    if (world.value.stage === 'intake') toggleLeft();
    else unread.value = true;
  },
);

/**
 * 点了“前往这里”就出发：不等后端回话，先在本地把小人的位置改过去，沙盘上马上开始走。
 * 后端的结果回来后会带上新露面的节点，覆盖这份临时的。
 */
function markMoved(nodeId) {
  const w = world.value;
  const node = w?.nodes[nodeId];
  if (!node) return;
  const next = { ...w, currentId: nodeId, nodes: { ...w.nodes, [nodeId]: { ...node, visited: true } } };
  world.value = next;
  engine.value?.setWorld(next);
  engine.value?.setSelected(selectedId.value);
}

/** 以后端为准重新读一次世界，不管手上这份新旧 */
async function reload() {
  const id = world.value?.id;
  if (!id) return;
  try {
    const found = await fetchWorld(id);
    if (world.value?.id !== id) return;
    world.value = { ...found, updatedAt: '' };
    apply(found);
  } catch {
    // 读不到就保持现状，下一次操作会再试
  }
}

/** 点一座建筑只是选中它、打开详情，小人不动。要走过去得在详情里点“前往这里” */
function select(id) {
  selectedId.value = id && world.value?.nodes?.[id]?.pos ? id : null;
  id = selectedId.value;
  applyInsets();
  engine.value?.setSelected(id);
  if (id) engine.value?.showNode(id);
}

/**
 * 在详情里写下一条自己的路。系统生成这个节点，沙盘上铺出路，缺东西就拦上栏杆，再落下建筑。
 * 小人先不走过去，用户看过再决定。
 */
async function addPath(idea) {
  const w = world.value;
  const node = selected.value;
  if (!w || !node || busy.value || readonly) return;
  const before = new Set(node.children);
  busy.value = true;
  branching.value = true;
  statusText.value = '正在把这条路加到沙盘上';
  try {
    apply(await addBranch(w.id, node.id, idea));
    const parent = world.value?.nodes?.[node.id];
    const added = (parent?.children || []).map((id) => world.value.nodes[id]).find((n) => n && !before.has(n.id) && n.pos);
    if (added) select(added.id);
    else warn('这条路加上了，但沙盘上没能画出来');
    if (world.value?.currentId) prefetch(world.value.currentId);
  } catch (err) {
    warn(err instanceof Error ? err.message : '这条路没能加上');
    await reload();
  } finally {
    busy.value = false;
    branching.value = false;
    statusText.value = '';
  }
}

/** 在详情里点了“再加 3 个可能性” */
async function addThree() {
  const w = world.value;
  const node = selected.value;
  if (!w || !node || busy.value || readonly) return;
  const before = new Set(node.children);
  busy.value = true;
  branching.value = true;
  statusText.value = '正在再推演 3 个可能性';
  try {
    apply(await addMore(w.id, node.id));
    const parent = world.value?.nodes?.[node.id];
    const added = (parent?.children || []).map((id) => world.value.nodes[id]).filter((n) => n && !before.has(n.id) && n.pos);
    if (added.length) select(added[0].id);
    else warn('加上了，但沙盘上没能画出来');
    if (world.value?.currentId) prefetch(world.value.currentId);
  } catch (err) {
    warn(err instanceof Error ? err.message : '没能再加上可能性');
    await reload();
  } finally {
    busy.value = false;
    branching.value = false;
    statusText.value = '';
  }
}

/** 在详情里点了“前往这里”：小人走过去，到了就长出后面的路 */
async function go(nodeId) {
  const w = world.value;
  if (!w || !w.nodes[nodeId]) return;
  select(nodeId);
  if (readonly) return;
  if (w.currentId !== nodeId) {
    markMoved(nodeId);
    try {
      apply(await moveTo(w.id, nodeId));
    } catch (err) {
      warn(err instanceof Error ? err.message : '没能走过去');
      await reload();
      return;
    }
  }
  // 点一个上次没长出路的节点，等于再试一次
  await grow(nodeId, true);
}

/** 让小人所在的节点长出后面的路，然后把眼前几个选择各自后面的路也先生成好 */
async function grow(nodeId, retrying) {
  const w = world.value;
  const node = w?.nodes[nodeId];
  if (!node || readonly) return;
  if (node.status === 'sealed' || node.status === 'expanding' || (retrying && node.status === 'failed')) {
    markExpanding(nodeId);
    try {
      apply(await expandNode(w.id, nodeId, true));
    } catch (err) {
      warn(err instanceof Error ? err.message : '后面的路没能生成');
      try {
        apply(await fetchWorld(w.id));
      } catch {
        // 连世界都读不到，上面已经提示过
      }
      return;
    }
  }
  prefetch(nodeId);
}

const retry = (nodeId) => grow(nodeId, true);

/**
 * 预先生成：小人站在一个节点上时，把眼前每个选择后面的路也先写好，
 * 这样下一步点下去不用等。由 careermap.prefetch 控制，设为 none 则不做。
 */
function prefetch(nodeId) {
  const w = world.value;
  if (readonly || boot.value?.prefetch !== 'all' || !w || w.currentId !== nodeId) return;
  for (const id of w.nodes[nodeId]?.children || []) {
    const child = w.nodes[id];
    const key = `${w.id}:${id}`;
    if (!child?.pos || child.status !== 'sealed' || prefetching.has(key)) continue;
    prefetching.add(key);
    prefetchAt.set(key, Date.now());
    // 预先生成失败不打扰用户；真走到那里时会再生成一次
    prefetchNode(w.id, id).catch(() => prefetching.delete(key));
  }
  if (prefetching.size) startPolling();
}

/**
 * 预先生成的请求不等结果，所以隔一会儿读一次世界，看哪些已经写好。
 * 全部有了结果就停。
 */
function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    const w = world.value;
    if (!w || !prefetching.size) {
      clearInterval(pollTimer);
      pollTimer = null;
      return;
    }
    try {
      const found = await fetchWorld(w.id);
      if (world.value?.id !== found.id) return;
      apply(found);
      for (const key of [...prefetching]) {
        const node = found.nodes[key.split(':')[1]];
        const stale = Date.now() - (prefetchAt.get(key) || 0) > 150000;
        if (!node || stale || !['sealed', 'expanding'].includes(node.status)) prefetching.delete(key);
      }
    } catch {
      // 这一次没读到，下一次再读
    }
  }, 3000);
}

async function send({ text, force }) {
  if (busy.value) return;
  busy.value = true;
  chatError.value = '';
  statusText.value = '';
  try {
    await chatStream({ worldId: world.value?.id, text, force, nodeId: selectedId.value || undefined }, (event, data) => {
      if (event === 'world' || event === 'done') apply(data);
      else if (event === 'status') statusText.value = data.text || '';
      else if (event === 'error') chatError.value = data.message || '这句话没能处理';
    });
  } catch (err) {
    chatError.value = err instanceof Error ? err.message : '这句话没能发出去';
  } finally {
    busy.value = false;
    statusText.value = '';
  }
  // 出图、加路、改处境之后，小人所在的节点可能需要重新长路，眼前的选择也要预先生成
  const w = world.value;
  if (w?.stage === 'ready' && w.currentId) grow(w.currentId, false);
}

/** 对小人所在的情境表态。表了态，后面的选择才会露面，然后把它们后面的情境也先生成好 */
async function doReact({ nodeId, ...body }) {
  const w = world.value;
  if (!w || busy.value || readonly) return;
  busy.value = true;
  try {
    apply(await reactNode(w.id, nodeId, body));
    if (world.value?.currentId) prefetch(world.value.currentId);
  } catch (err) {
    warn(err instanceof Error ? err.message : '这次表态没能记下');
    await reload();
  } finally {
    busy.value = false;
  }
}

/** 删除这个世界：保存的世界、分享链接和模型运行记录一起删掉 */
async function deleteMine() {
  const w = world.value;
  if (!w || readonly) return;
  if (!window.confirm('删除这个世界？保存的内容、分享链接和模型运行记录都会删掉，删了找不回来。')) return;
  try {
    await deleteWorld(w.id);
    location.href = homeUrl;
  } catch (err) {
    warn(err instanceof Error ? err.message : '没能删除');
  }
}

async function copyLink() {
  const url = `${location.origin}${location.pathname}?s=${readonly ? shareId : world.value.shareId}`;
  try {
    await navigator.clipboard.writeText(url);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1800);
  } catch {
    window.prompt('复制这个链接：', url);
  }
}

onMounted(async () => {
  try {
    boot.value = await fetchBootstrap();
  } catch (err) {
    loadError.value = `页面数据加载失败：${err instanceof Error ? err.message : err}`;
    return;
  }
  await nextTick();
  engine.value = new MapEngine(
    canvasHost.value,
    {
      onPick: (id) => {
        if (working.value && id) {
          warn('正在推演，请等它完成再点');
          return;
        }
        select(id);
      },
    },
    { elapsedText },
  );
  applyInsets();
  engine.value.fit();
  if (params.get('debug') === '1') window.__careermap = { engine: engine.value, world };
  // 在线体验（demo/main.js）用它来自动开场和“自动演示”。正式版里没有人设这个函数，这一行什么都不做
  window.__careermapDemo?.({ world, busy, engine, select, go, react: doReact, send });

  const id = params.get('id');
  if (!id && !shareId) return;
  try {
    const found = shareId ? await fetchShared(shareId) : await fetchWorld(id);
    apply(found, { instant: true });
    if (found.stage === 'ready' && found.currentId && boot.value.llmEnabled) grow(found.currentId, false);
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : '这个世界打不开';
  }
});

onBeforeUnmount(() => {
  clearTimeout(noticeTimer);
  clearInterval(elapsedTimer);
  clearInterval(pollTimer);
  engine.value?.dispose();
});
</script>
