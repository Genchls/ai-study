<script setup lang="ts">
import SpellingGame from '@/components/SpellingGame.vue'
</script>

<template>
  <div class="game-page">
    <h2 class="page-title">拼写挑战</h2>
    <p class="page-sub">看中文想单词，把缺的那个字母补上</p>
    <SpellingGame />
  </div>
</template>

<style scoped>
.game-page {
  max-width: 820px;
  margin: 0 auto;
}
</style>
