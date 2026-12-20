<template>
  <aside class="cm-side cm-side--right">
    <header class="cm-detail__head" :style="{ '--look': lookColor }">
      <button type="button" class="cm-close" title="关闭" @click="$emit('close')">×</button>
      <div class="cm-detail__cat">{{ node.category }} · {{ when }}</div>
      <h2>{{ node.title }}</h2>
      <p>{{ node.summary }}</p>
      <div class="cm-detail__tags">
        <BasisTag :type="node.basis" />
        <span class="cm-muted">{{ BASIS_NOTE[node.basis] }}</span>
      </div>
    </header>

    <div class="cm-detail__body">
      <section v-if="!node.parentId && brief?.facts">
        <h3>你说的情况 <BasisTag type="told" /></h3>
        <ul class="cm-list">
          <li v-for="f in brief.facts" :key="f">{{ f }}</li>
        </ul>
        <p v-if="brief.cares" class="cm-detail__cares">你在意的：{{ brief.cares }}</p>
        <template v-if="brief.assumptions?.length">
          <h3 class="cm-detail__sub">我替你假设的 <BasisTag type="guess" /></h3>
          <ul class="cm-list">
            <li v-for="a in brief.assumptions" :key="a">{{ a }}</li>
          </ul>
        </template>
        <p class="cm-muted">哪条不对？在左边对话里直接纠正，没走过的路会重新生成。</p>
      </section>

      <section v-if="node.kind === 'scene' && node.scene" class="cm-detail__scene" :class="`cm-detail__scene--${node.scene.weather}`">
        <h3>
          {{ WEATHER_TEXT[node.scene.weather] }} <BasisTag type="guess" />
          <span v-if="node.scene.cause === 'outside'" class="cm-tag-out">外面来的事</span>
        </h3>
        <p class="cm-detail__moment">{{ node.scene.moment }}</p>
        <p class="cm-muted">{{ node.scene.cond }}</p>
        <ul class="cm-facets">
          <li v-for="(f, i) in node.scene.facets" :key="i">
            <b>{{ f.topic }}</b>
            <span class="cm-facets__change" :class="f.change > 0 ? 'up' : 'down'">{{ f.change > 0 ? '↑' : '↓' }}</span>
            {{ f.text }}
          </li>
        </ul>
        <p v-if="node.scene.crossed?.length" class="cm-notice cm-notice--bad">这样的日子越过了你说不能动的事：{{ node.scene.crossed.join('；') }}</p>
        <ul v-if="node.hits?.length" class="cm-hits">
          <li v-for="(h, i) in node.hits" :key="i">{{ h.text }}</li>
        </ul>
        <p v-if="node.reaction" class="cm-detail__reacted" :class="`cm-detail__reacted--${node.reaction.verdict}`">
          你的反应：{{ VERDICT_TEXT[node.reaction.verdict] }}<template v-if="reactedFacet">，最在意「{{ reactedFacet }}」</template><template v-if="node.reaction.note">：{{ node.reaction.note }}</template>
        </p>
        <p v-else-if="needsReaction && isCurrent" class="cm-notice">这个日子能不能接受，请在左边的对话里表个态。</p>
        <ReactBar v-else-if="needsReaction" :facets="node.scene.facets" :busy="busy" @react="$emit('react', { nodeId: node.id, ...$event })" />
        <p v-else-if="!readonly && !node.visited" class="cm-muted">走进这个日子看看，表个态之后，后面的选择才会出现。</p>
      </section>

      <section v-if="node.kind !== 'scene' && node.choice">
        <h3>选这一条 <BasisTag type="guess" /></h3>
        <p class="cm-detail__did">{{ node.choice.label }}</p>
        <div class="cm-tradeoff cm-tradeoff--gain">
          <h4>得到</h4>
          <ul>
            <li v-for="g in node.choice.gain" :key="g">{{ g }}</li>
          </ul>
        </div>
        <div class="cm-tradeoff cm-tradeoff--lose">
          <h4>放弃</h4>
          <ul>
            <li v-for="g in node.choice.giveUp" :key="g">{{ g }}</li>
          </ul>
        </div>
        <div v-if="node.insight" class="cm-insight">
          <h4>你可能没想到的</h4>
          <p>{{ node.insight }}</p>
        </div>
      </section>

      <section v-if="node.kind === 'scene'">
        <h3>{{ isCurrent || node.visited ? '过上这样的日子时，和出发时相比' : '如果过上这样的日子，和出发时相比' }}</h3>
        <div class="cm-levels">
          <div v-for="d in levels" :key="d.id" class="cm-dim" :title="`${d.name}：${LEVEL_TEXT[d.level]}`">
            <span class="cm-dim__name">{{ d.name }}</span>
            <span class="cm-dim__bars">
              <i v-for="n in 5" :key="n" :class="barClass(d.level, n)"></i>
            </span>
            <span class="cm-dim__step" :class="d.delta > 0 ? 'up' : d.delta < 0 ? 'down' : ''">
              {{ d.delta ? (d.delta > 0 ? '↑' : '↓').repeat(Math.abs(d.delta)) : '' }}
            </span>
          </div>
        </div>
        <p class="cm-muted">中间一格是出发时的水平，箭头是这段日子带来的变化。都是模型推演的，不给薪资数字，也不给成功概率。</p>
      </section>

      <section v-if="node.gap?.length">
        <h3>去这里，你还缺 <BasisTag type="guess" /></h3>
        <ul class="cm-list">
          <li v-for="g in node.gap" :key="g">{{ g }}</li>
        </ul>
      </section>

      <section>
        <h3>从这里往后</h3>
        <p v-if="node.status === 'end'" class="cm-notice">{{ node.endReason || '这条线到这里为止' }}。想看别的路，点前面的任何一座建筑。</p>
        <p v-else-if="shownChildren" class="cm-muted">
          {{ node.kind === 'scene' ? `在这样的日子里，你可以选的 ${shownChildren} 条路` : `这样选之后可能过上的 ${shownChildren} 种日子` }}已经长在图上，点开查看。
        </p>
        <template v-else-if="node.status === 'failed'">
          <p class="cm-notice cm-notice--bad">后面的路没能生成：{{ node.error || '原因不明' }}</p>
          <button v-if="!readonly && isCurrent" type="button" class="cm-btn" @click="$emit('retry', node.id)">再试一次</button>
        </template>
        <p v-else-if="node.kind === 'scene' && node.visited && !node.reaction && !readonly" class="cm-muted">先表个态，后面的选择才会出现。</p>
        <p v-else-if="isCurrent && !readonly" class="cm-pending"><i></i>正在推演后面的路，一般要二三十秒。</p>
        <p v-else class="cm-muted">{{ readonly ? '分享的人还没有走到这里。' : '还没走到这里。去了之后，才会长出后面的路。' }}</p>

        <div v-if="canBranch && shownChildren" class="cm-branch">
          <button type="button" class="cm-btn" :disabled="busy || branching" @click="$emit('more')">
            {{ branching ? '正在推演……' : '再添加 3 个可能性' }}
          </button>
        </div>

        <div v-if="canBranch" class="cm-branch">
          <h3>加一条自己的路</h3>
          <p class="cm-muted">图上没有的选择，写一句。系统会推演这条路，并在沙盘上铺出路、必要时拦上栏杆、落下建筑。</p>
          <textarea
            v-model="idea"
            class="cm-branch__input"
            rows="2"
            :maxlength="ideaMax"
            :disabled="busy || branching"
            placeholder="比如：先去读个在职研究生"
            @keydown.enter.exact="onIdeaEnter"
          ></textarea>
          <button type="button" class="cm-primary" :disabled="busy || branching || !idea.trim()" @click="submitBranch">
            {{ branching ? '正在加这条路' : '加到沙盘上' }}
          </button>
          <p v-if="branching" class="cm-pending"><i></i>正在画这条路，一般要二三十秒。</p>
        </div>
        <p v-else-if="branchBlocked" class="cm-muted">{{ branchBlocked }}</p>
      </section>
    </div>

    <footer class="cm-side__foot">
      <button v-if="!readonly && !isCurrent" type="button" class="cm-primary" @click="$emit('go', node.id)">
        {{ node.kind === 'scene' ? (node.visited ? '回到这个日子' : '走进这个日子') : (node.visited ? '回到这里' : '前往这里') }}
      </button>
      <p v-else-if="isCurrent" class="cm-here">小人现在在这里</p>
      <p v-if="isCurrent && !readonly && ['sealed', 'expanding'].includes(node.status) && !shownChildren" class="cm-pending"><i></i>正在推演后面的路……</p>
      <p v-if="!readonly && !isCurrent" class="cm-muted">
        {{ node.visited ? '回来之后可以改走另一条路，走过的线会留在图上。' : '现在只是看看。点了才会真的走过去，并长出后面的路。' }}
      </p>
      <a v-if="bossUrl" class="cm-boss" :href="bossUrl" target="_blank" rel="noopener">
        <span class="cm-boss__mark" aria-hidden="true">
          <b>BOSS</b>
          <small>直聘</small>
        </span>
        <span class="cm-boss__text">
          <span class="cm-boss__lead">去 BOSS直聘看在招岗位</span>
          <span class="cm-boss__job">「{{ node.jobKeyword }}」{{ city ? `（${city}）` : '' }}</span>
        </span>
        <svg class="cm-boss__arrow" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.2 8h8.4M8.2 4.4 12.4 8l-4.2 3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </a>
      <button v-if="!readonly && node.parentId" type="button" class="cm-link cm-link--foot" :disabled="busy" @click="askEvaluate">
        让 AI 评估这一步（回答在左边对话里）
      </button>
      <button v-if="runs.length" type="button" class="cm-link cm-link--foot" @click="$emit('open-trace', runs)">
        看 AI 写这个节点时做了什么
      </button>
    </footer>
  </aside>
</template>

<script setup>
import { computed, ref } from 'vue';
import { LOOK_COLOR } from '../engine/materials.js';
import { WEATHER_COLOR } from '../engine/scenes.js';
import BasisTag from './BasisTag.vue';
import ReactBar from './ReactBar.vue';

const props = defineProps({
  world: { type: Object, required: true },
  node: { type: Object, required: true },
  boot: { type: Object, required: true },
  when: { type: String, default: '' },
  isCurrent: Boolean,
  readonly: Boolean,
  busy: Boolean,
  branching: Boolean,
});
const emit = defineEmits(['close', 'go', 'retry', 'open-trace', 'branch', 'more', 'react', 'ask']);

const WEATHER_TEXT = { sun: '这样的日子：偏顺', cloud: '这样的日子：不好不坏', rain: '这样的日子：偏难' };
const VERDICT_TEXT = { ok: '能接受', hard: '有点勉强', no: '不行' };

const BASIS_NOTE = {
  told: '这个选项是你自己提到的',
  guess: '模型推演出来的，没有出处',
};
const LEVEL_TEXT = ['', '比出发时差很多', '比出发时差一些', '和出发时差不多', '比出发时好一些', '比出发时好很多'];

const brief = computed(() => props.world.brief);
const lookColor = computed(() => (props.node.kind === 'scene' ? WEATHER_COLOR[props.node.scene?.weather] : LOOK_COLOR[props.node.look]) || '#666');
const needsReaction = computed(() => !props.readonly && props.node.kind === 'scene' && props.node.visited && !props.node.reaction);
const reactedFacet = computed(() => {
  const i = props.node.reaction?.facet;
  return i === undefined ? '' : props.node.scene?.facets?.[i]?.topic || '';
});
/** 每个维度：到这里时在第几档，这一步让它变了多少 */
const levels = computed(() =>
  props.boot.dims.map((d) => ({
    id: d.id,
    name: d.name,
    level: props.node.state[d.id] ?? 3,
    delta: props.node.scene?.delta?.[d.id] || 0,
  })),
);

/** 五格里第 n 格怎么画：从中间一格往好或往差的方向填 */
function barClass(level, n) {
  if (n === 3) return 'mid';
  if (level > 3 && n > 3 && n <= level) return 'up';
  if (level < 3 && n < 3 && n >= level) return 'down';
  return '';
}

/** 已经长在图上的下一批节点有几个 */
const shownChildren = computed(() => props.node.children.filter((id) => props.world.nodes[id]?.pos).length);

const idea = ref('');
const ideaMax = 60;

/** 已经走到、还没到头、下面还有空位，才能从这里加路 */
const canBranch = computed(() => {
  if (props.readonly || !props.node.visited || props.node.status === 'end') return false;
  if (props.node.kind === 'scene' && !props.node.reaction) return false;
  const limits = props.boot.limits || {};
  if (props.node.children.length >= (limits.maxChildren || 6)) return false;
  const shown = Object.values(props.world.nodes).filter((n) => n.pos).length;
  return shown < (limits.maxNodes || 60);
});

const branchBlocked = computed(() => {
  if (props.readonly || !props.node.visited || canBranch.value) return '';
  if (props.node.status === 'end') return props.node.endReason || '这条线到这里为止，不能再加路。';
  const limits = props.boot.limits || {};
  if (props.node.children.length >= (limits.maxChildren || 6)) return '这里下面的路已经够多了，不能再加。';
  return '这个世界已经足够大，推演到这里为止。';
});

function submitBranch() {
  const text = idea.value.trim();
  if (!text || props.busy || props.branching || !canBranch.value) return;
  emit('branch', text);
  idea.value = '';
}

function onIdeaEnter(e) {
  if (e.isComposing) return;
  e.preventDefault();
  submitBranch();
}

/** 请 AI 评估这个节点：话发到左边的对话里 */
function askEvaluate() {
  if (props.busy) return;
  emit('ask', props.isCurrent ? '帮我评估一下我现在走到的这一步，走得对不对？' : `帮我评估一下：去「${props.node.title}」这一步适不适合我？`);
}

/** 搜哪个城市：节点名称里提到了某个城市（比如“回成都”）就用它，其次看这一步的描述，都没有就用你现在所在的城市 */
const city = computed(() => {
  for (const text of [props.node.title, props.node.choice?.label || '']) {
    const found = props.boot.cities.find((c) => text.includes(c.name));
    if (found) return found.name;
  }
  // 对话里整理出来的城市可能是“新一线城市”这样的说法，认不出来就不带城市
  const mine = brief.value?.city || '';
  return props.boot.cities.find((c) => mine.includes(c.name))?.name || '';
});

const bossUrl = computed(() => {
  if (props.node.kind === 'scene' || !props.node.parentId || !props.node.jobKeyword || !props.boot.bossSearchUrl) return '';
  const code = props.boot.cities.find((c) => c.name === city.value)?.code || '';
  return props.boot.bossSearchUrl
    .replace('{keyword}', encodeURIComponent(props.node.jobKeyword))
    .replace('{city}', encodeURIComponent(code));
});

/** 和这个节点有关的模型运行：写出它的那一次（记在父节点上），和写它后面的路的那一次 */
const runs = computed(() => {
  const ids = new Set([props.node.id, props.node.parentId].filter(Boolean));
  const list = (props.world.runIds || []).filter((r) => r.nodeId && ids.has(r.nodeId));
  return props.node.parentId ? list : [...(props.world.runIds || []).filter((r) => r.agent === 'host'), ...list];
});
</script>
