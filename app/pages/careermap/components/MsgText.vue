<template>
  <p v-for="(line, i) in lines" :key="i" class="cm-line" :class="{ 'cm-line--blank': !line.head && !line.tail }">{{ line.head }}<span v-if="line.tail" class="cm-line__tail">{{ line.tail }}</span></p>
</template>

<script setup>
/**
 * 对话里的一段文字。按换行拆成几段，每段各自排版，最后一行不会只剩一两个字：
 * 短的段落由样式把各行拉匀；太长、样式管不到的段落，末尾几个字绑在一起换行。
 */
import { computed } from 'vue';

const props = defineProps({ text: { type: String, default: '' } });

/** 一段的末尾有几个字不拆开 */
const TAIL = 4;

const lines = computed(() =>
  String(props.text || '')
    .split('\n')
    .map((line) => {
      const chars = Array.from(line);
      if (chars.length <= TAIL * 2) return { head: line, tail: '' };
      return { head: chars.slice(0, -TAIL).join(''), tail: chars.slice(-TAIL).join('') };
    }),
);
</script>
