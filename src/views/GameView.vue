<script setup lang="ts">
import SpellingGame from '@/components/SpellingGame.vue'
import { DIFFICULTIES, DIFFICULTY_ORDER } from '@/constants/spelling'
import { useSettingsStore } from '@/stores/settings'

const settings = useSettingsStore()
</script>

<template>
  <div class="game-page">
    <h2 class="page-title">拼写挑战</h2>
    <p class="page-sub">看中文想单词，把缺的字母补上</p>

    <div class="difficulty">
      <span class="difficulty-label">难度</span>
      <div class="segmented">
        <button
          v-for="d in DIFFICULTY_ORDER"
          :key="d"
          type="button"
          :class="{ 'is-active': settings.spellingDifficulty === d }"
          @click="settings.set('spellingDifficulty', d)"
        >
          {{ DIFFICULTIES[d].label }}
        </button>
      </div>
      <span class="difficulty-desc">
        {{ DIFFICULTIES[settings.spellingDifficulty].desc }}
      </span>
    </div>

    <SpellingGame />
  </div>
</template>

<style scoped>
.game-page {
  max-width: 820px;
  margin: 0 auto;
}

.difficulty {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.difficulty-label {
  color: var(--text-muted);
  font-size: 14px;
  font-weight: 600;
}

.difficulty-desc {
  color: var(--text-muted);
  font-size: 13px;
}
</style>
