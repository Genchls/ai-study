<script setup lang="ts">
import { computed } from 'vue'
import { useLexiconStore } from '@/stores/lexicon'
import { useProgressStore } from '@/stores/progress'
import { useSpeech } from '@/composables/useSpeech'

const lexicon = useLexiconStore()
const progress = useProgressStore()
const speech = useSpeech()

const stats = computed(() =>
  lexicon.currentId ? progress.statsOf(lexicon.currentId) : { practiced: 0, seen: 0, correct: 0, wrong: 0, mastered: 0 },
)

const wrongList = computed(() =>
  lexicon.currentId ? progress.wrongWords(lexicon.currentId) : [],
)

/** 错词本里的词，取当前词库中对应的词条以便显示中文 */
const wrongEntries = computed(() =>
  wrongList.value.map((w) => {
    const found = lexicon.words.find((item) => item.w === w)
    return { word: w, meaning: found?.t ?? '', phonetic: found?.p ?? '' }
  }),
)

function speak(word: string) {
  speech.speakEnglish(word)
}

async function clearProgress() {
  if (!lexicon.currentId) return
  if (!window.confirm(`确定清空「${lexicon.currentMeta?.name}」的学习记录吗？`)) return
  await progress.clearLexicon(lexicon.currentId)
}
</script>

<template>
  <div class="stats">
    <h2 class="page-title">学习记录</h2>
    <p class="page-sub">
      {{ lexicon.currentMeta?.name ?? '当前词库' }} · 共 {{ lexicon.currentMeta?.count ?? 0 }} 词
    </p>

    <section class="stat-grid">
      <div class="card stat-box">
        <span class="stat-value">{{ stats.practiced }}</span>
        <span class="stat-label">练过的词</span>
      </div>
      <div class="card stat-box">
        <span class="stat-value">{{ stats.correct }}</span>
        <span class="stat-label">拼写答对</span>
      </div>
      <div class="card stat-box">
        <span class="stat-value stat-value--danger">{{ stats.wrong }}</span>
        <span class="stat-label">拼写答错</span>
      </div>
      <div class="card stat-box">
        <span class="stat-value stat-value--success">{{ stats.mastered }}</span>
        <span class="stat-label">已掌握</span>
      </div>
    </section>

    <section class="card stats-section">
      <h3 class="stats-heading">
        错词本
        <span v-if="wrongEntries.length" class="stats-badge">{{ wrongEntries.length }}</span>
      </h3>

      <p v-if="wrongEntries.length === 0" class="stats-empty">
        还没有拼错的词，继续保持！
      </p>

      <ul v-else class="wrong-list">
        <li v-for="item in wrongEntries" :key="item.word" class="wrong-item">
          <button class="wrong-item-speak" type="button" @click="speak(item.word)">🔊</button>
          <span class="wrong-item-word">{{ item.word }}</span>
          <span v-if="item.phonetic" class="wrong-item-phonetic">{{ item.phonetic }}</span>
          <span v-if="item.meaning" class="wrong-item-meaning">
            {{ item.meaning.split(/[；;。]/)[0] }}
          </span>
        </li>
      </ul>
    </section>

    <section class="card stats-section">
      <h3 class="stats-heading">各词库进度</h3>
      <ul class="stats-overview">
        <li v-for="meta in lexicon.metas" :key="meta.id" class="stats-overview-item">
          <span class="stats-overview-name">{{ meta.name }}</span>
          <span class="stats-overview-value">
            {{ progress.statsOf(meta.id).practiced }} / {{ meta.count }} 词
          </span>
        </li>
      </ul>

      <button class="btn btn--danger" type="button" @click="clearProgress">
        清空当前词库的记录
      </button>
    </section>
  </div>
</template>

<style scoped>
.stats {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 14px;
}

.stat-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 22px 16px;
}

.stat-value {
  font-size: 40px;
  font-weight: 800;
  line-height: 1;
}

.stat-value--danger {
  color: var(--danger);
}

.stat-value--success {
  color: var(--success);
}

.stat-label {
  color: var(--text-muted);
  font-size: 13px;
}

.stats-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.stats-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 19px;
  font-weight: 800;
}

.stats-badge {
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--danger);
  color: #fff;
  font-size: 13px;
}

.stats-empty {
  margin: 0;
  color: var(--text-muted);
  font-size: 15px;
}

.wrong-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.wrong-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 14px;
  background: var(--surface-soft);
}

.wrong-item-speak {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  border: none;
  border-radius: 12px;
  background: #fff;
  font-size: 17px;
}

.wrong-item-word {
  font-size: 19px;
  font-weight: 700;
}

.wrong-item-phonetic {
  color: var(--text-muted);
  font-size: 14px;
}

.wrong-item-meaning {
  margin-left: auto;
  color: var(--text-muted);
  font-size: 14px;
  text-align: right;
}

.stats-overview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.stats-overview-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--surface-soft);
  font-size: 15px;
}

.stats-overview-value {
  color: var(--text-muted);
  font-size: 14px;
}
</style>
