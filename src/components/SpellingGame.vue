<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSpeech } from '@/composables/useSpeech'
import { useLexiconStore } from '@/stores/lexicon'
import { useProgressStore } from '@/stores/progress'
import { useSettingsStore } from '@/stores/settings'
import { DIFFICULTIES, KEYBOARD_ROWS, MAX_STREAK_AT, streakMessage } from '@/constants/spelling'
import { useSound } from '@/composables/useSound'
import type { LexiconWord } from '@/types'

const lexicon = useLexiconStore()
const progress = useProgressStore()
const settings = useSettingsStore()
const speech = useSpeech()
const sound = useSound()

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
/** 本题达成的连对里程碑（只在这一题达成时非空） */
const milestone = ref<{ en: string; zh: string; emoji: string } | null>(null)

const config = computed(() => DIFFICULTIES[settings.spellingDifficulty])
/** 挑战模式：全部挖空，用自绘键盘拼出整个单词 */
const isChallenge = computed(() => Boolean(config.value.keyboard))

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
  let blanks: number[]
  if (isChallenge.value) {
    // 挑战模式：整词都要自己拼
    blanks = [...alphaPositions]
  } else {
    // 至少留一个可见字母，否则完全没提示
    const maxBlanks = Math.max(1, Math.min(blankCount, alphaPositions.length - 1))
    blanks = chooseBlanks(
      alphaPositions,
      maxBlanks,
      settings.spellingDifficulty === 'easy',
    )
  }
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
  milestone.value = null
}

/** 填入一个字母（字母砖和自绘键盘共用）：填进当前聚焦的空，并自动跳到下一个没填的空 */
function placeLetter(letter: string) {
  if (!task.value || result.value) return
  const t = task.value
  t.filled[active.value] = letter
  sound.playTap()
  // 跳到下一个未填的空；都填满了就停在当前
  const next = t.filled.findIndex((f, i) => !f && i !== active.value)
  if (next >= 0) {
    active.value = next
  }
}

/** 退格：撤销最后一次填写 */
function backspace() {
  if (!task.value || result.value) return
  const t = task.value
  for (let i = t.filled.length - 1; i >= 0; i--) {
    if (t.filled[i]) {
      t.filled[i] = ''
      active.value = i
      return
    }
  }
}

/** 点槽位：聚焦它；如果本来就是聚焦的，再点一次就清空 */
function focusBlank(slotIdx: number) {
  if (!task.value || result.value || isChallenge.value) return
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
    // 跨过连对门槛时给一句鼓励语 + 隆重的音效
    const hit = streakMessage(streak.value)
    // 恰好达到某一级 = 新成就；超过最高级 = 继续保持那一档的鼓励语
    const crossedNew = hit !== null && streak.value === hit.at
    const keepTop =
      hit !== null && hit.at === MAX_STREAK_AT && streak.value > MAX_STREAK_AT
    milestone.value = crossedNew || keepTop ? hit : null
    if (crossedNew) {
      // 鼓励语读出来 —— 在点击的同步栈里调用，iOS 才认这个手势
      speech.speakEnthusiastic(hit.en)
      // 音效延后一点，避开语音开头
      window.setTimeout(() => sound.playMilestone(), 260)
    } else {
      // 答对：放庆祝音，不再读单词（他会读了，叠在一起反而吵）
      sound.playCorrect()
    }
  } else {
    streak.value = 0
    milestone.value = null
    // 答错：低沉音 + 稍后读一遍正确发音
    sound.playWrong()
    window.setTimeout(() => {
      if (task.value) speech.speakEnglish(task.value.word.w)
    }, 450)
  }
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

      <!-- 连对里程碑的鼓励语。放在卡片上部而不是结果区末尾 ——
           结果区在长页面底部，会被固定的底部标签栏挡住看不见 -->
      <Transition name="cheer">
        <button
          v-if="milestone"
          class="game-cheer"
          type="button"
          aria-label="再听一次鼓励语"
          @click="speech.speakEnthusiastic(milestone.en)"
        >
          <span class="game-cheer-emoji">{{ milestone.emoji }}</span>
          <div class="game-cheer-words">
            <span class="game-cheer-en">{{ milestone.en }}</span>
            <span class="game-cheer-zh">{{ milestone.zh }}</span>
          </div>
          <span class="game-cheer-streak">{{ streak }} 连对</span>
          <span class="game-cheer-replay">🔊</span>
        </button>
      </Transition>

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
              'is-active': blankIndexOf.get(i) === active && !result && !isChallenge,
              'is-clickable': !result && !isChallenge,
            }"
            type="button"
            :disabled="Boolean(result) || isChallenge"
            :aria-label="ch ? `第 ${blankIndexOf.get(i)! + 1} 个空，已填 ${ch}` : '待填的字母'"
            @click="focusBlank(blankIndexOf.get(i)!)"
          >
            {{ ch || '?' }}
          </button>
          <span v-else class="game-slot">{{ ch }}</span>
        </template>
      </div>

      <!-- 挑战模式：操作按钮放在键盘上方，省得滚动才够得着提交 -->
      <div v-if="isChallenge" class="game-actions">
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

      <!-- 挑战模式：自绘 26 字母键盘（不用系统键盘，避免联想提示泄题） -->
      <div v-if="isChallenge" class="game-keyboard">
        <div v-for="(row, ri) in KEYBOARD_ROWS" :key="ri" class="game-keyboard-row">
          <button
            v-for="key in row"
            :key="key"
            class="game-key"
            type="button"
            :disabled="Boolean(result) || filledCount >= totalBlanks"
            @click="placeLetter(key)"
          >
            {{ key }}
          </button>
        </div>
        <div class="game-keyboard-row game-keyboard-row--last">
          <button
            class="game-key game-key--wide"
            type="button"
            :disabled="Boolean(result) || filledCount === 0"
            @click="backspace"
          >
            ⌫ 删除
          </button>
        </div>
      </div>

      <!-- 填空模式：字母砖 -->
      <div v-else class="game-options">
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
          @click="placeLetter(brick)"
        >
          {{ brick }}
        </button>
      </div>

      <!-- 固定高度的占位槽：这行提示是填了字才出现的，
           如果让它撑开/收起，下方的「提交」按钮会上下跳动，
           跳动到固定标签栏的位置时点击就会被导航链接截走 -->
      <div class="game-hint-slot">
        <p v-if="filledCount > 0 && !result" class="game-hint-line">
          <template v-if="isChallenge">用键盘把单词拼完整</template>
          <template v-else>点字母填进高亮的空，点字母框可以切换要改的位置</template>
          <button class="game-clear" type="button" @click="clearAll">清空</button>
        </p>
      </div>

      <!-- 填空模式：操作按钮在字母砖下方 -->
      <div v-if="!isChallenge" class="game-actions game-actions--inline">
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

.game-hint-slot {
  display: flex;
  min-height: 26px;
  align-items: center;
  justify-content: center;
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

/*
 * 填空模式的操作区在卡片下部，可能和底部固定标签栏重叠 ——
 * 那样点击会落在导航链接上（跳到别的页面）而不是提交。
 * 底部留出标签栏的高度，保证按钮始终在它上面。
 * 挑战模式的操作区在键盘上方，位置居中，不需要这段留白。
 */
/*
 * 填空模式的操作区用 sticky 吸附在底部标签栏上方。
 *
 * 单纯加 margin-bottom 没用 —— margin 加在按钮之后只会让卡片变高，
 * 按钮本身不会上移。sticky 则会把按钮拉到底部导航上方的固定位置，
 * 无论上方内容怎么增删都不会被导航遮住。
 */
.game-actions--inline {
  position: sticky;
  bottom: calc(var(--safe-bottom) + 96px);
  z-index: 2;
}

/* ---------- 自绘键盘（挑战模式） ---------- */
.game-keyboard {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: var(--radius-md);
  background: var(--surface-soft);
}

.game-keyboard-row {
  display: flex;
  justify-content: center;
  gap: 6px;
}

.game-key {
  display: grid;
  flex: 1 1 0;
  min-width: 0;
  max-width: 76px;
  height: 52px;
  place-items: center;
  border: none;
  border-radius: 12px;
  background: #fff;
  color: var(--text);
  font-size: 22px;
  font-weight: 700;
  text-transform: lowercase;
  box-shadow: 0 2px 6px rgba(180, 110, 60, 0.12);
  transition: transform 0.08s ease, background 0.08s ease;
}

.game-key:active {
  transform: scale(0.93);
  background: #ffe9d6;
}

.game-key[disabled] {
  opacity: 0.4;
  pointer-events: none;
}

.game-key--wide {
  flex: 0 0 auto;
  min-width: 132px;
  max-width: none;
  padding: 0 20px;
  background: #ffe0c4;
  font-size: 16px;
  font-weight: 700;
  text-transform: none;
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

/* ---------- 连对鼓励语 ---------- */
.game-cheer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  width: 100%;
  padding: 16px 20px;
  border: none;
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, #fff2d6, #ffe0c4);
  box-shadow: 0 8px 22px rgba(242, 106, 38, 0.18);
  font: inherit;
  cursor: pointer;
  transition: transform 0.12s ease;
}

.game-cheer:active {
  transform: scale(0.985);
}

.game-cheer-replay {
  font-size: 20px;
  opacity: 0.55;
}

.game-cheer-emoji {
  font-size: 38px;
  line-height: 1;
}

.game-cheer-words {
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
}

.game-cheer-en {
  font-size: 30px;
  font-weight: 800;
  letter-spacing: -0.5px;
  color: var(--primary-dark);
  line-height: 1.1;
}

.game-cheer-zh {
  color: var(--text-muted);
  font-size: 14px;
  font-weight: 600;
}

.game-cheer-streak {
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.75);
  color: var(--primary-dark);
  font-size: 13px;
  font-weight: 700;
}

/* 出现时的弹入动画 */
.cheer-enter-active {
  transition: transform 0.34s cubic-bezier(0.22, 1.4, 0.36, 1), opacity 0.28s ease;
}

.cheer-enter-from {
  transform: scale(0.82) translateY(10px);
  opacity: 0;
}

.cheer-leave-active {
  transition: opacity 0.2s ease;
}

.cheer-leave-to {
  opacity: 0;
}
</style>
