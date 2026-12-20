<template>
  <div class="cm-portrait">
    <div class="cm-portrait__head">从你的反应里看到的 <BasisTag type="guess" /></div>
    <ul>
      <li v-for="(l, i) in portrait.lines" :key="i">
        {{ l.text }}
        <small v-if="l.from?.length">依据：{{ l.from.join('；') }}</small>
      </li>
    </ul>
    <p v-if="portrait.gap" class="cm-portrait__gap">说的和选的对不上：{{ portrait.gap }}</p>
    <p class="cm-portrait__ask">{{ portrait.ask }}</p>
    <p class="cm-muted">这只是依据你几次反应的推测，不是结论。不准就直接告诉我。画像不会出现在分享链接里。</p>
  </div>
</template>

<script setup>
import BasisTag from './BasisTag.vue';

defineProps({ portrait: { type: Object, required: true } });
</script>
