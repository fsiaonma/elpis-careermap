<template>
  <div class="cm-modal" @click.self="$emit('close')">
    <div class="cm-modal__box">
      <header>
        <h3>AI 做了什么</h3>
        <span class="cm-muted">这是模型每一步的原始记录，没有删改</span>
        <button type="button" class="cm-close" title="关闭" @click="$emit('close')">×</button>
      </header>
      <div class="cm-modal__body">
        <p v-if="loading" class="cm-pending"><i></i>正在读取记录</p>
        <p v-else-if="error" class="cm-error">{{ error }}</p>
        <template v-else>
          <section v-for="run in list" :key="run.runId" class="cm-trace">
            <h4>{{ AGENT_NAME[run.agentName] || run.agentName }} <small>运行编号 {{ run.runId }}</small></h4>
            <ol>
              <li v-for="(step, i) in run.steps" :key="i" :class="`is-${kindOf(step)}`">
                <div class="cm-trace__head">
                  <b>{{ titleOf(step) }}</b>
                  <span v-if="step.durationMs != null" class="cm-muted">{{ step.durationMs }} 毫秒</span>
                </div>
                <pre v-if="bodyOf(step)">{{ bodyOf(step) }}</pre>
              </li>
            </ol>
          </section>
          <p v-if="!list.length" class="cm-muted">没有找到模型运行记录。</p>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { fetchTrace } from '../api.js';

/** runs: [{ agent, runId, nodeId? }] */
const props = defineProps({ runs: { type: Array, required: true } });
defineEmits(['close']);

const AGENT_NAME = {
  host: '主持：读你说的话，决定追问、出图还是回答',
  worldbuilder: '推演：写这个节点后面的路',
};
const SKILL_NAME = {
  ask_user: '问你一件事',
  propose_brief: '给你一张“我对你的理解”卡片',
  start_world: '整理你的处境，开始生成沙盘',
  reply: '回答你',
  add_branch: '按你说的加一条路',
  revise_brief: '修正你的处境',
  lookup_role: '查岗位库（旧版本）',
  submit_nodes: '提交写好的节点',
};
const TYPE_NAME = {
  plan: '模型决定下一步',
  observe: '把工具的结果交还给模型',
  final: '模型结束这一步',
};

const list = ref([]);
const loading = ref(true);
const error = ref('');

const kindOf = (step) => (step.error ? 'error' : step.type || 'step');

function titleOf(step) {
  if (step.type === 'skill' || step.type === 'tool') {
    const name = SKILL_NAME[step.name] || step.name || '调用工具';
    return step.error ? `${name}（被程序拒绝，模型要改了重交）` : name;
  }
  return TYPE_NAME[step.type] || step.name || step.type || '步骤';
}

function bodyOf(step) {
  const rest = {};
  for (const [k, v] of Object.entries(step)) {
    if (['type', 'name', 'node', 'durationMs', 'iteration', 'timestamp', 'startedAt', 'endedAt'].includes(k)) continue;
    if (v === undefined || v === null || v === '') continue;
    rest[k] = v;
  }
  if (!Object.keys(rest).length) return '';
  const text = JSON.stringify(rest, null, 2);
  return text.length > 6000 ? `${text.slice(0, 6000)}\n…（内容过长，已截断）` : text;
}

onMounted(async () => {
  try {
    const out = [];
    // 最多看最近 6 次，避免一次读太多
    for (const { runId } of props.runs.slice(-6)) {
      try {
        out.push(await fetchTrace(runId));
      } catch {
        // 个别记录读不到就跳过
      }
    }
    list.value = out;
  } catch (err) {
    error.value = err instanceof Error ? err.message : '读取记录失败';
  } finally {
    loading.value = false;
  }
});
</script>
