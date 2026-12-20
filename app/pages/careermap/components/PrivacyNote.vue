<template>
  <details class="cm-privacy">
    <summary>{{ short }}<span class="cm-privacy__more">详细说明</span></summary>
    <p class="cm-privacy__full">{{ full }}</p>
  </details>
</template>

<script setup>
defineProps({
  short: { type: String, default: '' },
  full: { type: String, default: '' },
});
</script>
