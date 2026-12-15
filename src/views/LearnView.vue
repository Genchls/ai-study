<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import WordCard from '@/components/WordCard.vue'
import LetterCard from '@/components/LetterCard.vue'
import { useSpeech } from '@/composables/useSpeech'
import { useLexiconStore } from '@/stores/lexicon'
import { useProgressStore } from '@/stores/progress'
import { useSettingsStore } from '@/stores/settings'
import type { LexiconWord } from '@/types'

const lexicon = useLexiconStore()
const progress = useProgressStore()
const settings = useSettingsStore()
const speech = useSpeech()

const word = ref<LexiconWord | null>(null)
const letter = ref('A')

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('')

function nextWord() {
  const picked = lexicon.pickRandom(word.value?.w)
  word.value = picked
  if (picked && lexicon.currentId) {
    void progress.markSeen(lexicon.currentId, picked.w)
  }
}

function nextLetter() {
  letter.value = ALPHABET[Math.floor(Math.random() * ALPHABET.length)]!
}

function onSpeak(wordText: string) {
  if (!lexicon.currentId) return
  void progress.markSeen(lexicon.currentId, wordText)
}

watch(
  () => lexicon.currentId,
  () => {
    nextWord()
  },
)

onMounted(() => {
  nextWord()
  nextLetter()
})

// 自动朗读只在用户有过交互后启用（iOS 限制：首次发声必须在用户手势里）
watch(
  () => word.value?.w,
  () => {
    if (settings.autoSpeak && word.value) {
      speech.speakEnglishAuto(word.value.w)
    }
  },
)
</script>

<template>
  <div class="learn">
    <WordCard :word="word" @speak="onSpeak" @next="nextWord" />

    <LetterCard :letter="letter" :words="lexicon.words" @speak="onSpeak" />

    <div class="learn-actions">
      <button class="btn btn--ghost" type="button" @click="nextLetter">换一个字母</button>
    </div>
  </div>
</template>

<style scoped>
.learn {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  grid-template-areas:
    'word letter'
    'word actions';
  grid-template-rows: 1fr auto;
  gap: 18px;
  align-items: stretch;
  /* 撑满 iPad 屏幕高度，避免卡片挤在上半部分 */
  min-height: calc(100dvh - 190px);
}

.learn > :deep(.word-card) {
  grid-area: word;
}

.learn > :deep(.letter-card) {
  grid-area: letter;
}

.learn-actions {
  grid-area: actions;
  display: flex;
  justify-content: center;
}

.learn-actions .btn {
  width: 100%;
}

@media (max-width: 900px) {
  .learn {
    grid-template-columns: 1fr;
    grid-template-areas:
      'word'
      'letter'
      'actions';
  }
}
</style>
