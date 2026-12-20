<template>
  <span class="cm-basis" :class="`cm-basis--${type}`" :title="TEXT[type]?.tip">{{ TEXT[type]?.name }}</span>
</template>

<script setup>
defineProps({ type: { type: String, required: true } });

const TEXT = {
  told: { name: '你说的', tip: '这是你自己在对话里提到的' },
  guess: { name: '推演', tip: '模型根据你说的情况推演出来的，没有出处，不是预测' },
};
</script>
