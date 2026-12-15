<script setup lang="ts">
import { computed, ref } from 'vue'
import { useSpeech } from '@/composables/useSpeech'
import { useSettingsStore } from '@/stores/settings'
import type { LexiconWord } from '@/types'

const props = defineProps<{
  word: LexiconWord | null
}>()

const emit = defineEmits<{
  (e: 'speak', word: string): void
  (e: 'next'): void
}>()

const settings = useSettingsStore()
const speech = useSpeech()
// 手动解包：模板里 speech.lastError 是嵌套在普通对象中的 ref，不会自动解包
const { lastError } = speech
const showChinese = ref(false)

const chineseVisible = computed(
  () => settings.chineseMode === 'always' || (settings.chineseMode === 'tap' && showChinese.value),
)

function readWord() {
  if (!props.word) return
  speech.speakEnglish(props.word.w)
  emit('speak', props.word.w)
}

function readMeaning() {
  if (!props.word) return
  speech.speakChinese(props.word.t)
}

defineExpose({ readWord })
</script>

<template>
  <section class="card word-card">
    <div v-if="!word" class="empty">这个词库里还没有词条</div>

    <template v-else>
      <div class="word-card-top">
        <span class="word-card-tag">随机单词</span>
        <button
          class="word-card-speak"
          :class="{ 'is-error': Boolean(lastError) }"
          type="button"
          aria-label="朗读单词"
          @click="readWord"
        >
          🔊
        </button>
      </div>

      <p v-if="lastError" class="word-card-error">
        没发出声音（{{ lastError }}）—— 到「词库 → 偏好设置」检查本机的英文语音包
      </p>

      <button class="word-card-body" type="button" @click="readWord">
        <span class="word-card-text">{{ word.w }}</span>
        <span v-if="word.p" class="word-card-phonetic">{{ word.p }}</span>
      </button>

      <div class="word-card-meaning">
        <template v-if="word.t && chineseVisible">
          <span class="word-card-cn">{{ word.t }}</span>
          <button class="word-card-cn-speak" type="button" @click="readMeaning">🔈 中文</button>
        </template>
        <button
          v-else-if="word.t && settings.chineseMode === 'tap'"
          class="btn btn--ghost word-card-reveal"
          type="button"
          @click="showChinese = true"
        >
          显示中文
        </button>
        <span v-else-if="!word.t" class="word-card-cn word-card-cn--muted">这个词库里没有中文释义</span>
      </div>

      <button class="btn btn--primary btn--big word-card-next" type="button" @click="emit('next')">
        下一个
      </button>
    </template>
  </section>
</template>

<style scoped>
.word-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 420px;
}

.word-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.word-card-tag {
  padding: 6px 14px;
  border-radius: 999px;
  background: var(--surface-soft);
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 700;
}

.word-card-speak {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border: none;
  border-radius: 22px;
  background: var(--primary);
  font-size: 30px;
  box-shadow: 0 8px 18px rgba(255, 138, 76, 0.35);
  transition: transform 0.12s ease;
}

.word-card-speak:active {
  transform: scale(0.92);
}

.word-card-speak.is-error {
  background: var(--danger);
  box-shadow: 0 8px 18px rgba(255, 59, 48, 0.35);
}

.word-card-error {
  margin: 0;
  padding: 8px 12px;
  border-radius: 12px;
  background: #ffe9e7;
  color: #b3261e;
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
}

.word-card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 20px 0;
  border: none;
  background: transparent;
  font: inherit;
  color: inherit;
}

.word-card-text {
  font-size: clamp(48px, 9vw, 96px);
  font-weight: 800;
  letter-spacing: -2px;
  line-height: 1.05;
  word-break: break-word;
  text-align: center;
}

.word-card-phonetic {
  color: var(--text-muted);
  font-size: clamp(18px, 2.4vw, 26px);
  font-weight: 500;
}

.word-card-meaning {
  display: flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  gap: 12px;
  text-align: center;
}

.word-card-cn {
  font-size: clamp(22px, 3vw, 32px);
  font-weight: 700;
  line-height: 1.35;
}

.word-card-cn--muted {
  color: var(--text-muted);
  font-size: 16px;
  font-weight: 500;
}

.word-card-cn-speak {
  padding: 8px 14px;
  border: none;
  border-radius: 12px;
  background: var(--surface-soft);
  color: var(--text-muted);
  font-size: 14px;
  font-weight: 600;
}

.word-card-reveal {
  min-height: 48px;
  font-size: 16px;
}

.word-card-next {
  width: 100%;
}
</style>
