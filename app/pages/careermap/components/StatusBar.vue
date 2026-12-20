<template>
  <div class="cm-status">
    <div class="cm-status__main">
      <div class="cm-status__when">
        <small>{{ node.parentId ? `小人现在走到 · ${when}` : '小人还在出发点 · 现在' }}</small>
        <b :title="node.title">{{ node.title }}</b>
      </div>
      <div class="cm-status__dims">
        <div v-for="d in dims" :key="d.id" class="cm-dim" :title="`${d.name}：${LEVEL_TEXT[level(d.id)]}`">
          <span class="cm-dim__name">{{ d.name }}</span>
          <span class="cm-dim__bars">
            <i v-for="n in 5" :key="n" :class="barClass(level(d.id), n)"></i>
          </span>
          <span class="cm-dim__step" :class="stepClass(d.id)">{{ stepText(d.id) }}</span>
        </div>
      </div>
    </div>
    <div ref="lineEl" class="cm-status__line">
      <span class="cm-muted">走过的路</span>
      <template v-for="(n, i) in line" :key="n.id">
        <span v-if="i > 0" class="cm-status__sep">›</span>
        <button
          type="button"
          class="cm-crumb"
          :class="{ on: n.id === node.id }"
          :title="n.id === node.id ? '小人在这里' : '点开看看；想回到这里改走别的路，在右边点“回到这里”'"
          @click="$emit('pick', n.id)"
        >
          {{ n.title }}
        </button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';

const props = defineProps({
  /** 这次推演的标题 */
  title: { type: String, default: '' },
  when: { type: String, default: '' },
  dims: { type: Array, required: true },
  /** 小人所在的节点。这一栏说的始终是它，不是用户点开看的那个 */
  node: { type: Object, required: true },
  /** 从起点到小人所在节点经过的节点 */
  line: { type: Array, required: true },
});
defineEmits(['pick']);

const lineEl = ref(null);
/** 走得远了一行放不下，始终把最后一段（小人所在的地方）露出来 */
async function showEnd() {
  await nextTick();
  if (lineEl.value) lineEl.value.scrollLeft = lineEl.value.scrollWidth;
}
onMounted(showEnd);
watch(() => props.node.id, showEnd);

const LEVEL_TEXT = ['', '比出发时差很多', '比出发时差一些', '和出发时差不多', '比出发时好一些', '比出发时好很多'];

const level = (id) => props.node.state[id] ?? 3;

/** 五格里第 n 格怎么画：从中间一格往好或往差的方向填 */
function barClass(lv, n) {
  if (n === 3) return 'mid';
  if (lv > 3 && n > 3 && n <= lv) return 'up';
  if (lv < 3 && n < 3 && n >= lv) return 'down';
  return '';
}

/** 箭头是最近一个情境带来的变化：选择本身不改变状态 */
const lastScene = computed(() => [...props.line].reverse().find((n) => n.kind === 'scene' && n.scene));
const delta = (id) => lastScene.value?.scene?.delta?.[id] || 0;
const stepText = (id) => {
  const d = delta(id);
  if (d === 0) return '';
  return (d > 0 ? '↑' : '↓').repeat(Math.abs(d));
};
const stepClass = (id) => (delta(id) > 0 ? 'up' : delta(id) < 0 ? 'down' : '');
</script>
