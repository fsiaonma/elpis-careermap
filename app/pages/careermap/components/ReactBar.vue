<template>
  <div class="cm-react">
    <h3>这样的日子，你能接受吗？</h3>
    <p class="cm-muted">表了态，后面的选择才会出现。你的反应只用来让后面的路更贴近你，不会公开。</p>
    <div class="cm-react__verdicts">
      <button v-for="v in VERDICTS" :key="v.id" type="button" class="cm-react__v" :class="[`cm-react__v--${v.id}`, { on: verdict === v.id }]" :disabled="busy" @click="verdict = v.id">
        {{ v.text }}
      </button>
    </div>
    <template v-if="verdict && verdict !== 'ok' && facets.length">
      <p class="cm-muted">最在意哪一点？（可不选）</p>
      <div class="cm-react__facets">
        <button v-for="(f, i) in facets" :key="i" type="button" class="cm-opt" :class="{ on: facet === i }" :disabled="busy" @click="facet = facet === i ? null : i">
          {{ f.topic }}
        </button>
      </div>
    </template>
    <input v-if="verdict" v-model="note" type="text" class="cm-opt-input cm-react__note" maxlength="60" placeholder="想补一句？（可不写）" :disabled="busy" />
    <button v-if="verdict" type="button" class="cm-primary" :disabled="busy" @click="submit">{{ busy ? '正在记下' : '记下，看看后面的选择' }}</button>
  </div>
</template>

<script setup>
import { ref } from 'vue';

const props = defineProps({
  facets: { type: Array, default: () => [] },
  busy: Boolean,
});
const emit = defineEmits(['react']);

const VERDICTS = [
  { id: 'ok', text: '能接受' },
  { id: 'hard', text: '有点勉强' },
  { id: 'no', text: '不行' },
];
const verdict = ref('');
const facet = ref(null);
const note = ref('');

function submit() {
  if (!verdict.value || props.busy) return;
  emit('react', {
    verdict: verdict.value,
    ...(verdict.value !== 'ok' && facet.value !== null ? { facet: facet.value } : {}),
    ...(note.value.trim() ? { note: note.value.trim() } : {}),
  });
}
</script>
