<script setup lang="ts">
import { computed } from 'vue'
import { useSpeech } from '@/composables/useSpeech'
import { useSettingsStore } from '@/stores/settings'
import type { LexiconWord } from '@/types'

const props = defineProps<{
  letter: string
  /** 当前词库，用来给字母找一个例词 */
  words: LexiconWord[]
}>()

const emit = defineEmits<{
  (e: 'speak', letter: string): void
}>()

const settings = useSettingsStore()
const speech = useSpeech()

const display = computed(() =>
  settings.letterCase === 'upper' ? props.letter.toUpperCase() : props.letter.toLowerCase(),
)

/** 找一个以该字母开头的例词 */
const example = computed(() => {
  const lower = props.letter.toLowerCase()
  const found = props.words.find((w) => w.w.toLowerCase().startsWith(lower))
  if (!found) return null
  // 释义可能很长（ECDICT 的翻译是多词性的），取第一条并截断
  const meaning = (found.t ?? '').split(/[；;。，]/)[0] ?? ''
  return {
    word: found.w,
    meaning: meaning.length > 12 ? `${meaning.slice(0, 12)}…` : meaning,
  }
})

function read() {
  speech.speakLetter(props.letter)
  emit('speak', props.letter)
}
</script>

<template>
  <section class="card letter-card">
    <div class="letter-card-top">
      <span class="letter-card-tag">随机字母</span>
    </div>

    <button class="letter-card-body" type="button" @click="read">
      <span class="letter-card-char">{{ display }}</span>
    </button>

    <div class="letter-card-foot">
      <button class="btn btn--primary letter-card-speak" type="button" @click="read">🔊 发音</button>
      <div v-if="example" class="letter-card-example">
        <span class="letter-card-example-word">{{ example.word }}</span>
        <span v-if="example.meaning" class="letter-card-example-cn">{{ example.meaning }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.letter-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 420px;
}

.letter-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.letter-card-tag {
  padding: 6px 14px;
  border-radius: 999px;
  background: var(--surface-soft);
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 700;
}

.letter-card-body {
  display: grid;
  flex: 1;
  place-items: center;
  border: none;
  background: transparent;
  font: inherit;
  color: inherit;
}

.letter-card-char {
  font-size: clamp(96px, 18vw, 200px);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -4px;
  color: var(--accent);
  text-shadow: 0 10px 24px rgba(76, 154, 255, 0.22);
}

.letter-card-foot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.letter-card-speak {
  width: 100%;
}

.letter-card-example {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
  color: var(--text-muted);
  text-align: center;
}

.letter-card-example-word {
  color: var(--text);
  font-size: 17px;
  font-weight: 700;
}
</style>
