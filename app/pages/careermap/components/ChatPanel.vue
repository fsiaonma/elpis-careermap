<template>
  <button v-if="collapsed" type="button" class="cm-rail cm-rail--left" title="展开对话" @click="$emit('toggle')">
    <span class="cm-rail__arrow">›</span>
    <span class="cm-rail__text">对话</span>
    <i v-if="unread" class="cm-rail__dot"></i>
  </button>
  <aside v-else class="cm-side cm-side--left">
    <header class="cm-brand">
      <button type="button" class="cm-fold" title="收起对话，只看沙盘" aria-label="收起对话" @click="$emit('toggle')">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M7.6 4.2 3.8 8l3.8 3.8M12.2 4.2 8.4 8l3.8 3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="cm-brand__name"><img class="cm-brand__logo" :src="BRAND_ICON_URI" alt="" />职途 <span>Careermap</span></div>
      <div class="cm-brand__desc">{{ title ? `正在推演：${title}` : '把职业选择放到沙盘上，一步一步推演着走' }}</div>
    </header>

    <div ref="listEl" class="cm-chat">
      <div v-if="!messages.length" class="cm-intro">
        <h2>你现在在纠结什么？</h2>
        <p>一两句就行。我先把沙盘长出来，你没说的我先替你假设，走到用得上的地方再问你。</p>
        <PrivacyNote v-if="privacy" :short="privacy.short" :full="privacy.full" />
        <div v-if="!readonly && llmEnabled" class="cm-intro__examples">
          <button v-for="ex in examples" :key="ex" type="button" class="cm-example" @click="useExample(ex)">{{ ex }}…</button>
          <button type="button" class="cm-example cm-example--other" @click="useOwn">其他问题…</button>
        </div>
      </div>

      <template v-for="(m, i) in messages" :key="i">
        <div v-if="m.kind === 'note'" class="cm-msg cm-msg--note">{{ m.text }}</div>
        <div v-else-if="m.role === 'user'" class="cm-msg cm-msg--user"><MsgText :text="m.text" /></div>

        <!-- 一个问题：像聊天一样问，下面是可以直接点的回答 -->
        <template v-else-if="m.kind === 'ask'">
          <div class="cm-msg cm-msg--bot" :class="{ 'cm-msg--past': i !== activeIndex && m.nodeId, 'is-await': i === activeIndex && !readonly }">
            <div v-if="m.text" class="cm-ask__lead"><MsgText :text="m.text" /></div>
            <div v-for="(q, qi) in m.questions" :key="qi" class="cm-ask__q">{{ q.q }}</div>
          </div>
          <div v-if="i === activeIndex && !readonly" class="cm-replies">
            <template v-for="(q, qi) in m.questions" :key="qi">
              <button v-for="o in q.options" :key="`${qi}-${o}`" type="button" class="cm-reply" :class="{ 'cm-reply--skip': o === '不想说' }" :disabled="busy" @click="answer(m, q, o)">
                {{ o }}
              </button>
            </template>
          </div>
        </template>

        <!-- “我对你的理解”：缺得多的时候不逐条问，先猜好，让用户改 -->
        <div v-else-if="m.kind === 'card'" class="cm-card" :class="{ 'is-done': i !== activeIndex, 'is-await': i === activeIndex && !readonly }">
          <div class="cm-card__head">我对你的理解</div>
          <p v-if="m.text" class="cm-card__lead">{{ m.text }}</p>
          <ul v-if="m.card.known.length" class="cm-card__known">
            <li v-for="k in m.card.known" :key="k">{{ k }}</li>
          </ul>
          <div class="cm-card__hint">下面几项你没说，我先猜了一个。不对就点一下换掉。</div>
          <div v-for="(it, ii) in m.card.items" :key="ii" class="cm-card__row">
            <div class="cm-card__label">{{ it.label }}</div>
            <div class="cm-card__opts">
              <button
                v-for="o in [it.value, ...it.options]"
                :key="o"
                type="button"
                class="cm-opt"
                :class="{ on: i === activeIndex && !typed(ii) && chosen(ii, it) === o, guess: o === it.value }"
                :disabled="i !== activeIndex || busy || readonly"
                @click="pick(ii, o)"
              >
                {{ o }}<small v-if="o === it.value">我猜的</small>
              </button>
              <!-- 选项里都没有：自己写一个，写了就以它为准 -->
              <input
                v-if="i === activeIndex && !readonly"
                v-model="custom[ii]"
                type="text"
                class="cm-opt-input"
                :class="{ on: typed(ii) }"
                :maxlength="60"
                :disabled="busy"
                :aria-label="`${it.label}：自己写`"
                placeholder="都不是？自己写"
                @keydown.enter.prevent="$event.isComposing || $event.target.blur()"
              />
            </div>
          </div>
          <template v-if="i === activeIndex && !readonly">
            <button type="button" class="cm-primary" :disabled="busy" @click="confirmCard(m)">就按这个推演</button>
            <p class="cm-muted">还有别的情况要说？写在下面的输入框里，会一起带上。</p>
          </template>
        </div>

        <!-- 画像：依据用户几次表态写的，每条带出处 -->
        <PortraitCard v-else-if="m.kind === 'portrait' && m.portrait" :portrait="m.portrait" />

        <!-- 出图时替用户做的假设：点一条就能纠正 -->
        <div v-else-if="m.kind === 'assume'" class="cm-msg cm-msg--bot">
          <MsgText :text="m.text" />
          <div class="cm-assume">
            <button
              v-for="a in m.items"
              :key="a"
              type="button"
              class="cm-opt guess"
              :class="{ gone: !assumptions.includes(a) }"
              :disabled="busy || readonly || !assumptions.includes(a)"
              :title="assumptions.includes(a) ? '点一下，告诉我实际是怎样的' : '这条已经按你说的改过了'"
              @click="correct(a)"
            >
              {{ a }}
            </button>
          </div>
        </div>

        <div v-else-if="m.kind === 'notice'" class="cm-msg cm-msg--bot cm-msg--notice"><MsgText :text="m.text" /></div>
        <div v-else class="cm-msg cm-msg--bot"><MsgText :text="m.text" /></div>
      </template>

      <!-- 小人走进了情境、还没表态：表态也在对话里做，和 AI 的沟通都在这一处 -->
      <div v-if="pendingScene && !readonly" :key="pendingScene.id" class="cm-msg cm-msg--bot cm-msg--react is-await">
        <div class="cm-react__scene">你走进了「{{ pendingScene.title }}」</div>
        <ReactBar :facets="pendingScene.scene?.facets || []" :busy="busy" @react="$emit('react', { nodeId: pendingScene.id, ...$event })" />
      </div>

      <div v-if="busy" class="cm-msg cm-msg--bot cm-pending cm-typing"><span class="cm-typing__dots"><b></b><b></b><b></b></span>{{ statusText || '正在想' }}</div>
      <div v-if="error" class="cm-msg cm-msg--error">{{ error }}</div>
    </div>

    <footer class="cm-side__foot">
      <template v-if="readonly">
        <p class="cm-notice">这是别人分享的沙盘，只能看，不能走也不能改。</p>
        <a class="cm-primary" :href="homeUrl">我也推演一个</a>
      </template>
      <template v-else-if="!llmEnabled">
        <p class="cm-notice">
          还没有接入模型。沙盘上的内容全部由模型生成，请先在 <code>config/config.local.js</code> 里配置 apiKey，再重启服务。
        </p>
      </template>
      <template v-else>
        <div class="cm-composer">
          <textarea
            ref="inputEl"
            v-model="draft"
            class="cm-textarea"
            rows="2"
            :maxlength="500"
            :placeholder="placeholder"
            :disabled="busy"
            @keydown.enter.exact="onEnter"
          ></textarea>
          <button type="button" class="cm-send" :disabled="busy || !draft.trim()" title="发送（回车）" @click="send">↑</button>
        </div>
        <div class="cm-chat__actions">
          <button v-if="canSkip" type="button" class="cm-link" :disabled="busy" @click="skip">不答了，先按现有的推演</button>
          <span v-else-if="stage === 'ready' && reactions > 0 && reactions < PORTRAIT_MIN" class="cm-muted">再对 {{ PORTRAIT_MIN - reactions }} 个情境表态，就能看画像</span>
          <span v-else class="cm-muted">回车发送，Shift + 回车换行</span>
          <span class="cm-muted">{{ model }}</span>
        </div>
      </template>
    </footer>
  </aside>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import BasisTag from './BasisTag.vue';
import MsgText from './MsgText.vue';
import PortraitCard from './PortraitCard.vue';
import ReactBar from './ReactBar.vue';
import PrivacyNote from './PrivacyNote.vue';
import { BRAND_ICON_URI } from '../brand.js';

const props = defineProps({
  messages: { type: Array, default: () => [] },
  stage: { type: String, default: 'intake' },
  examples: { type: Array, default: () => [] },
  busy: Boolean,
  statusText: { type: String, default: '' },
  error: { type: String, default: '' },
  readonly: Boolean,
  llmEnabled: Boolean,
  model: { type: String, default: '' },
  collapsed: Boolean,
  /** 收起期间有没有新的回答或追问 */
  unread: Boolean,
  /** 这次推演的标题，出图之后才有 */
  title: { type: String, default: '' },
  /** 沙盘上的节点，用来把消息里的节点编号换成名称 */
  nodes: { type: Object, default: () => ({}) },
  /** 现在还成立的假设 */
  assumptions: { type: Array, default: () => [] },
  /** 隐私说明（短、长） */
  privacy: { type: Object, default: null },
  /** 用户已经表过态的情境有几个 */
  reactions: { type: Number, default: 0 },
  /** 小人现在所在的节点 */
  currentId: { type: String, default: '' },
  /** 小人站着的、还没表态的情境节点；没有就是 null */
  pendingScene: { type: Object, default: null },
});
const emit = defineEmits(['send', 'toggle', 'focus', 'react']);

/** 表态几次之后才能看画像：太少看不出什么 */
const PORTRAIT_MIN = 3;

const draft = ref('');
/** 点了“其他问题”：输入框里换一句提示，告诉用户该写些什么 */
const own = ref(false);
/** 卡片里每一项选了哪个；没点过的项不在这里面 */
const picks = reactive({});
/** 卡片里每一项用户自己写的内容；写了就盖过点选的 */
const custom = reactive({});
const listEl = ref(null);
const inputEl = ref(null);
const homeUrl = location.pathname;

/** 最后一条消息是问题或卡片时，它在列表里的位置；否则是 -1 */
const activeIndex = computed(() => {
  const last = props.messages.length - 1;
  if (last < 0 || !['ask', 'card'].includes(props.messages[last].kind)) return -1;
  // 走到某个节点时问的问题，只在小人还站在那个节点时才算“待回答”；
  // 走开之后右边会轮到“表态”，两边同时要用户回答会很乱，所以这个问题就作废了
  const nodeId = props.messages[last].nodeId;
  if (nodeId && props.currentId && nodeId !== props.currentId) return -1;
  return last;
});
const canSkip = computed(() => props.stage === 'intake' && activeIndex.value >= 0);

const placeholder = computed(() => {
  if (activeIndex.value >= 0) return props.messages[activeIndex.value].kind === 'card' ? '还有别的情况，写在这里' : '也可以直接打字回答，或者说点别的';
  if (props.stage === 'ready') return '随时说：帮我评估这一步；如果我先读个研呢；其实我有房贷……';
  if (own.value) return '说说你的情况：做什么的、几年了、现在在纠结什么……';
  return '说说你的情况和纠结的事……';
});

function fill(text) {
  draft.value = text;
  nextTick(() => {
    const el = inputEl.value;
    if (!el) return;
    el.focus();
    el.setSelectionRange(text.length, text.length);
  });
}

function useExample(ex) {
  own.value = false;
  // 示例只是个开头，填进去后由用户接着往下写
  fill(`${ex}，`);
}

function useOwn() {
  own.value = true;
  fill('');
}

function reset() {
  draft.value = '';
  for (const k of Object.keys(picks)) delete picks[k];
  for (const k of Object.keys(custom)) delete custom[k];
}

/** 点了问题下面的一个回答：直接发出去，不用再按发送 */
function answer(m, q, option) {
  if (props.busy) return;
  // 一次问了不止一个时，带上问题，免得答非所问
  emit('send', { text: m.questions.length > 1 ? `${q.q} ${option}` : option, force: false });
  reset();
}

const chosen = (ii, item) => picks[ii] || item.value;
/** 这一项用户自己写的内容，没写是空串 */
const typed = (ii) => (custom[ii] || '').trim();

/** 点了一个选项：以点的为准，自己写的那句清掉 */
function pick(ii, option) {
  picks[ii] = option;
  delete custom[ii];
}

/**
 * 确认卡片。用户点过的项算他说的；没点过的项仍然是假设，出图后会标出来。
 * 这句话的格式和主持人的提示词约好了，改这里要同时改 host.prompt.ts。
 */
function confirmCard(m) {
  if (props.busy) return;
  const lines = m.card.items.map((it, ii) => {
    const mine = typed(ii) || picks[ii];
    return mine ? `${it.label}：${mine}` : `${it.label}：${it.value}（没改，先按你猜的）`;
  });
  if (draft.value.trim()) lines.push(`补充：${draft.value.trim()}`);
  emit('send', { text: ['我确认了这张卡片：', ...lines].join('\n'), force: true });
  reset();
}

/** 点了一条假设：把纠正的话开个头，等用户写完 */
function correct(assumption) {
  fill(`「${assumption}」不对，其实`);
}

function send() {
  const text = draft.value.trim();
  if (props.busy || !text) return;
  emit('send', { text, force: false });
  reset();
}

function skip() {
  emit('send', { text: draft.value.trim() || '先按现有的信息推演吧，缺的你先替我假设', force: true });
  reset();
}

function onEnter(e) {
  if (e.isComposing) return; // 输入法还在选字
  e.preventDefault();
  send();
}

watch(
  () => [props.messages.length, props.busy, props.error, props.collapsed, props.pendingScene?.id || ''],
  async () => {
    await nextTick();
    const el = listEl.value;
    if (!el) return;
    // 卡片可能比对话框还高：停在卡片开头，让用户从头看；其余情况滚到最底下
    const card = !props.busy && activeIndex.value >= 0 && props.messages[activeIndex.value].kind === 'card' ? el.querySelector('.cm-card:last-of-type') : null;
    el.scrollTop = card ? card.offsetTop - el.offsetTop - 8 : el.scrollHeight;
  },
);
</script>
