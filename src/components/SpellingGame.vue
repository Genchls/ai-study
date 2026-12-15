<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSpeech } from '@/composables/useSpeech'
import { useLexiconStore } from '@/stores/lexicon'
import { useProgressStore } from '@/stores/progress'
import { useSettingsStore } from '@/stores/settings'
import { DIFFICULTIES } from '@/constants/spelling'
import type { LexiconWord } from '@/types'

const lexicon = useLexiconStore()
const progress = useProgressStore()
const settings = useSettingsStore()
const speech = useSpeech()

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('')

interface Task {
  word: LexiconWord
  /** 单词的每个字符 */
  letters: string[]
  /** 空位在 letters 中的索引（升序） */
  blanks: number[]
  /** 每个空位的正确答案（与 blanks 同序） */
  answers: string[]
  /** 每个空位当前填的字母（与 blanks 同序），空串表示未填 */
  filled: string[]
  /** 字母砖池 */
  bricks: string[]
}

const task = ref<Task | null>(null)
/** 当前聚焦的空位序号（在 blanks 数组中的下标） */
const active = ref(0)
const result = ref<'correct' | 'wrong' | null>(null)
const streak = ref(0)
const best = ref(0)
const showHint = ref(false)

const config = computed(() => DIFFICULTIES[settings.spellingDifficulty])

/** 每个位置显示什么：原字母，或已填的字母，或空 */
const slots = computed(() => {
  if (!task.value) return []
  return task.value.letters.map((ch, i) => {
    const blankSlot = task.value!.blanks.indexOf(i)
    if (blankSlot < 0) return ch
    return task.value!.filled[blankSlot] || ''
  })
})

/** 空位序号，用于模板上标 active */
const blankIndexOf = computed(() => {
  const map = new Map<number, number>()
  task.value?.blanks.forEach((letterIdx, slotIdx) => map.set(letterIdx, slotIdx))
  return map
})

const filledCount = computed(() => task.value?.filled.filter(Boolean).length ?? 0)
const totalBlanks = computed(() => task.value?.blanks.length ?? 0)
const allFilled = computed(() => filledCount.value === totalBlanks.value && totalBlanks.value > 0)

/**
 * 选空位位置。
 * - 避开首字母（简单难度尤其需要）
 * - 避开相邻位置（避免 "a_ple" 这种一眼看穿）
 */
function chooseBlanks(alphaPositions: number[], count: number, avoidFirst: boolean): number[] {
  const pool = alphaPositions.filter((i) => !(avoidFirst && i === 0))
  const usable = pool.length > 0 ? pool : alphaPositions
  const picked = new Set<number>()
  let guard = 0
  while (picked.size < Math.min(count, usable.length) && guard < 200) {
    guard++
    const candidate = usable[Math.floor(Math.random() * usable.length)]!
    // 不与已选的位置相邻
    const adjacent = [...picked].some((p) => Math.abs(p - candidate) === 1)
    if (adjacent && picked.size < usable.length) continue
    picked.add(candidate)
  }
  // 兜底：位置不够（单词太短）就直接取前几个
  if (picked.size < Math.min(count, usable.length)) {
    for (const p of usable) {
      if (picked.size >= Math.min(count, usable.length)) break
      picked.add(p)
    }
  }
  return [...picked].sort((a, b) => a - b)
}

function makeTask(): Task | null {
  const word = lexicon.pickSpellable()
  if (!word) return null
  const letters = word.w.split('')
  const alphaPositions = letters
    .map((c, i) => (/[a-zA-Z]/.test(c) ? i : -1))
    .filter((i) => i >= 0)
  if (alphaPositions.length === 0) return null

  const { blanks: blankCount, distractors } = config.value
  // 至少留一个可见字母，否则完全没提示
  const maxBlanks = Math.max(1, Math.min(blankCount, alphaPositions.length - 1))
  const blanks = chooseBlanks(
    alphaPositions,
    maxBlanks,
    settings.spellingDifficulty === 'easy',
  )
  const answers = blanks.map((i) => letters[i]!.toLowerCase())

  // 砖池：答案字母（每个位置一块，重复字母配多块）+ 干扰字母
  const bricks = [...answers]
  const used = new Set(answers)
  let guard = 0
  while (bricks.length < answers.length + distractors && guard < 80) {
    guard++
    const c = ALPHABET[Math.floor(Math.random() * ALPHABET.length)]!
    if (used.has(c)) continue
    used.add(c)
    bricks.push(c)
  }
  bricks.sort(() => Math.random() - 0.5)

  return {
    word,
    letters,
    blanks,
    answers,
    filled: blanks.map(() => ''),
    bricks,
  }
}

function newTask() {
  task.value = makeTask()
  active.value = 0
  result.value = null
  showHint.value = false
}

/** 点字母砖：填入当前聚焦的空，并自动跳到下一个还没填的空 */
function placeBrick(letter: string) {
  if (!task.value || result.value) return
  const t = task.value
  t.filled[active.value] = letter
  // 跳到下一个未填的空；都填满了就停在当前
  const next = t.filled.findIndex((f, i) => !f && i !== active.value)
  if (next >= 0) {
    active.value = next
  }
}

/** 点槽位：聚焦它；如果本来就是聚焦的，再点一次就清空 */
function focusBlank(slotIdx: number) {
  if (!task.value || result.value) return
  if (active.value === slotIdx) {
    task.value.filled[slotIdx] = ''
    // 退回到前一个已填的空继续
    const prev = task.value.filled
      .map((f, i) => (f ? i : -1))
      .filter((i) => i >= 0 && i < slotIdx)
      .pop()
    active.value = prev ?? slotIdx
  } else {
    active.value = slotIdx
  }
}

function clearAll() {
  if (!task.value || result.value) return
  task.value.filled = task.value.filled.map(() => '')
  active.value = 0
}

function submit() {
  if (!task.value || !allFilled.value || result.value) return
  const ok = task.value.filled.every((f, i) => f === task.value!.answers[i])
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

function speakWord() {
  if (task.value) speech.speakEnglish(task.value.word.w)
}

newTask()

// 词库切换、难度切换或异步加载完成后重新出题
watch(
  () => [lexicon.currentId, lexicon.words.length, settings.spellingDifficulty] as const,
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
        <span class="game-tag">
          拼写挑战 · {{ DIFFICULTIES[settings.spellingDifficulty].label }}
        </span>
        <div class="game-stats">
          <span class="game-stat">连对 <b>{{ streak }}</b></span>
          <span class="game-stat">最高 <b>{{ best }}</b></span>
        </div>
      </div>

      <div class="game-progress">
        已填 {{ filledCount }} / {{ totalBlanks }}
      </div>

      <div v-if="settings.chineseMode !== 'hidden' && task.word.t" class="game-hint">
        <template v-if="settings.chineseMode === 'always' || showHint">
          <span class="game-hint-text">{{ task.word.t.split(/[；;。]/)[0] }}</span>
        </template>
        <button v-else class="btn btn--ghost game-hint-btn" type="button" @click="showHint = true">
          看提示
        </button>
      </div>

      <div
        class="game-slots"
        :class="{ 'is-wrong': result === 'wrong', 'is-correct': result === 'correct' }"
      >
        <template v-for="(ch, i) in slots" :key="i">
          <button
            v-if="blankIndexOf.has(i)"
            class="game-slot game-slot--blank"
            :class="{
              'is-filled': Boolean(ch),
              'is-active': blankIndexOf.get(i) === active && !result,
              'is-clickable': !result,
            }"
            type="button"
            :disabled="Boolean(result)"
            :aria-label="ch ? `第 ${blankIndexOf.get(i)! + 1} 个空，已填 ${ch}` : '待填的字母'"
            @click="focusBlank(blankIndexOf.get(i)!)"
          >
            {{ ch || '?' }}
          </button>
          <span v-else class="game-slot">{{ ch }}</span>
        </template>
      </div>

      <div class="game-options">
        <button
          v-for="(brick, i) in task.bricks"
          :key="`${brick}-${i}`"
          class="btn btn--big game-option"
          :class="{
            'is-used': task.filled.includes(brick),
            'is-right': result === 'correct' && brick === task.answers[0],
            'is-wrong': result === 'wrong' && brick === task.answers[0],
          }"
          type="button"
          :disabled="Boolean(result)"
          @click="placeBrick(brick)"
        >
          {{ brick }}
        </button>
      </div>

      <p v-if="filledCount > 0 && !result" class="game-hint-line">
        点字母填进高亮的空，点字母框可以切换要改的位置
        <button class="game-clear" type="button" @click="clearAll">清空</button>
      </p>

      <div class="game-actions">
        <button class="btn btn--ghost" type="button" @click="speakWord">🔊 听单词</button>
        <button
          v-if="!result"
          class="btn btn--primary"
          type="button"
          :disabled="!allFilled"
          @click="submit"
        >
          提交
        </button>
        <button v-else class="btn btn--primary" type="button" @click="newTask">
          {{ result === 'correct' ? '下一个 ›' : '再试一个 ›' }}
        </button>
      </div>

      <p v-if="result" class="game-result" :class="`is-${result}`">
        <template v-if="result === 'correct'">✅ 答对了！{{ task.word.w }}</template>
        <template v-else>
          ❌ 正确答案是 {{ task.answers.join('') }} —— {{ task.word.w }}
        </template>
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

.game-progress {
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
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

/* 当前要填的空位 */
.game-slot--blank.is-active {
  border-color: var(--accent);
  color: var(--accent);
  box-shadow: 0 0 0 4px rgba(76, 154, 255, 0.16);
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
  flex-wrap: wrap;
  justify-content: center;
  gap: 14px;
}

.game-option {
  min-width: 88px;
  background: var(--surface-soft);
  font-size: 30px;
  text-transform: lowercase;
}

/* 已经被用过的字母（只是提示，不禁止再点） */
.game-option.is-used {
  background: #ffe9d6;
  color: var(--primary-dark);
}

.game-option.is-right {
  background: var(--success);
  color: #fff;
}

.game-option.is-wrong {
  background: var(--danger);
  color: #fff;
}

.game-hint-line {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
}

.game-clear {
  padding: 4px 12px;
  border: none;
  border-radius: 10px;
  background: var(--surface-soft);
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 600;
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
