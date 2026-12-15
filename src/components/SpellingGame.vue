<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSpeech } from '@/composables/useSpeech'
import { useLexiconStore } from '@/stores/lexicon'
import { useProgressStore } from '@/stores/progress'
import { useSettingsStore } from '@/stores/settings'
import type { LexiconWord } from '@/types'

const lexicon = useLexiconStore()
const progress = useProgressStore()
const settings = useSettingsStore()
const speech = useSpeech()

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('')

interface Task {
  word: LexiconWord
  letters: string[]
  blankIndex: number
  answer: string
  options: string[]
}

const task = ref<Task | null>(null)
const picked = ref('')
const result = ref<'correct' | 'wrong' | null>(null)
const streak = ref(0)
const best = ref(0)
const showHint = ref(false)

const slots = computed(() => {
  if (!task.value) return []
  return task.value.letters.map((ch, i) => {
    if (i !== task.value!.blankIndex) return ch
    return picked.value || ''
  })
})

const filled = computed(() => picked.value.length > 0)

function makeTask(): Task | null {
  const word = lexicon.pickSpellable()
  if (!word) return null
  const letters = word.w.split('')
  const alphaPositions = letters
    .map((c, i) => (/[a-zA-Z]/.test(c) ? i : -1))
    .filter((i) => i >= 0)
  if (alphaPositions.length === 0) return null

  const blankIndex = alphaPositions[Math.floor(Math.random() * alphaPositions.length)]!
  const answer = letters[blankIndex]!.toLowerCase()

  const options = new Set<string>([answer])
  let guard = 0
  while (options.size < 3 && guard < 60) {
    options.add(ALPHABET[Math.floor(Math.random() * ALPHABET.length)]!)
    guard++
  }

  return { word, letters, blankIndex, answer, options: [...options].sort(() => Math.random() - 0.5) }
}

function newTask() {
  task.value = makeTask()
  picked.value = ''
  result.value = null
  showHint.value = false
}

function choose(letter: string) {
  // 提交前都可以改选：点别的字母就替换当前选择
  if (result.value) return
  picked.value = letter
}

/** 清空已选字母，重新挑 */
function clearPick() {
  if (result.value) return
  picked.value = ''
}

function submit() {
  if (!task.value || !filled.value || result.value) return
  const ok = picked.value === task.value.answer
  result.value = ok ? 'correct' : 'wrong'
  if (lexicon.currentId) {
    void progress.markAnswer(lexicon.currentId, task.value.word.w, ok)
  }
  if (ok) {
    streak.value += 1
    best.value = Math.max(best.value, streak.value)
  } else {
    streak.value = 0
  }
  // 无论对错都读一遍单词，让他听到正确发音
  speech.speakEnglish(task.value.word.w)
}

function nextTask() {
  newTask()
}

function speakWord() {
  if (task.value) speech.speakEnglish(task.value.word.w)
}

newTask()

// 词库切换或异步加载完成后重新出题
watch(
  () => [lexicon.currentId, lexicon.words.length] as const,
  () => {
    if (lexicon.words.length > 0) newTask()
  },
)
</script>

<template>
  <section class="card game-card">
    <div v-if="!task" class="empty">这个词库里没有适合拼写的单词</div>

    <template v-else>
      <div class="game-top">
        <span class="game-tag">拼写挑战</span>
        <div class="game-stats">
          <span class="game-stat">连对 <b>{{ streak }}</b></span>
          <span class="game-stat">最高 <b>{{ best }}</b></span>
        </div>
      </div>

      <div v-if="settings.chineseMode !== 'hidden' && task.word.t" class="game-hint">
        <template v-if="settings.chineseMode === 'always' || showHint">
          <span class="game-hint-text">{{ task.word.t.split(/[；;。]/)[0] }}</span>
        </template>
        <button v-else class="btn btn--ghost game-hint-btn" type="button" @click="showHint = true">
          看提示
        </button>
      </div>

      <div class="game-slots" :class="{ 'is-wrong': result === 'wrong', 'is-correct': result === 'correct' }">
        <template v-for="(ch, i) in slots" :key="i">
          <button
            v-if="i === task.blankIndex"
            class="game-slot game-slot--blank"
            :class="{ 'is-filled': Boolean(ch), 'is-clickable': !result }"
            type="button"
            :disabled="Boolean(result) || !ch"
            :aria-label="ch ? '清除已选字母' : '待填的字母'"
            @click="clearPick"
          >
            {{ ch || '?' }}
          </button>
          <span v-else class="game-slot">{{ ch }}</span>
        </template>
      </div>

      <div class="game-options">
        <button
          v-for="opt in task.options"
          :key="opt"
          class="btn btn--big game-option"
          :class="{
            'is-picked': picked === opt,
            'is-right': result === 'correct' && opt === task.answer,
            'is-wrong': result === 'wrong' && picked === opt,
          }"
          type="button"
          :disabled="Boolean(result)"
          @click="choose(opt)"
        >
          {{ opt }}
        </button>
      </div>

      <p v-if="filled && !result" class="game-hint-line">
        点别的字母可以改，或点上面的字母框清除。
      </p>

      <div class="game-actions">
        <button class="btn btn--ghost" type="button" @click="speakWord">🔊 听单词</button>
        <button v-if="!result" class="btn btn--primary" type="button" :disabled="!filled" @click="submit">
          提交
        </button>
        <button v-else class="btn btn--primary" type="button" @click="nextTask">
          {{ result === 'correct' ? '下一个 ›' : '再试一个 ›' }}
        </button>
      </div>

      <p v-if="result" class="game-result" :class="`is-${result}`">
        <template v-if="result === 'correct'">✅ 答对了！{{ task.word.w }}</template>
        <template v-else>❌ 正确答案是 {{ task.answer }} —— {{ task.word.w }}</template>
      </p>
    </template>
  </section>
</template>

<style scoped>
.game-card {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.game-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.game-tag {
  padding: 6px 14px;
  border-radius: 999px;
  background: var(--surface-soft);
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 700;
}

.game-stats {
  display: flex;
  gap: 14px;
  color: var(--text-muted);
  font-size: 14px;
}

.game-stat b {
  color: var(--text);
  font-size: 18px;
}

.game-hint {
  display: flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.game-hint-text {
  font-size: 22px;
  font-weight: 700;
}

.game-hint-btn {
  min-height: 40px;
  font-size: 14px;
}

.game-slots {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  padding: 22px 0;
}

.game-slot {
  display: grid;
  min-width: 48px;
  height: 62px;
  place-items: center;
  border-radius: 14px;
  background: var(--surface-soft);
  font-size: 32px;
  font-weight: 800;
  text-transform: lowercase;
}

.game-slot--blank {
  border: 3px dashed var(--primary);
  background: #fff;
  color: var(--primary);
  font-family: inherit;
}

/* 槽位可点击清除时，给一点可交互的暗示 */
.game-slot--blank.is-clickable {
  cursor: pointer;
  transition: transform 0.12s ease;
}

.game-slot--blank.is-clickable:active {
  transform: scale(0.94);
}

.game-slot--blank.is-filled {
  border-style: solid;
}

.game-hint-line {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

.game-slots.is-correct .game-slot--blank {
  border-style: solid;
  border-color: var(--success);
  color: var(--success);
}

.game-slots.is-wrong .game-slot--blank {
  border-style: solid;
  border-color: var(--danger);
  color: var(--danger);
}

.game-options {
  display: flex;
  justify-content: center;
  gap: 14px;
}

.game-option {
  min-width: 92px;
  background: var(--surface-soft);
  font-size: 30px;
  text-transform: lowercase;
}

.game-option.is-picked {
  background: var(--primary);
  color: #fff;
}

.game-option.is-right {
  background: var(--success);
  color: #fff;
}

.game-option.is-wrong {
  background: var(--danger);
  color: #fff;
}

.game-actions {
  display: flex;
  justify-content: center;
  gap: 12px;
}

.game-result {
  margin: 0;
  text-align: center;
  font-size: 19px;
  font-weight: 700;
}

.game-result.is-correct {
  color: var(--success);
}

.game-result.is-wrong {
  color: var(--danger);
}
</style>
