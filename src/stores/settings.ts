import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { ChineseMode, SpellingDifficulty } from '@/types'

const STORAGE_KEY = 'ai-study:settings'

interface SettingsState {
  /** 英文音色 lang，如 en-US */
  enVoice: string
  /** 中文音色 lang，如 zh-CN */
  zhVoice: string
  /** 语速 */
  rate: number
  /** 中文释义显示策略 */
  chineseMode: ChineseMode
  /** 出新词时自动朗读（仅在用户有过交互后生效） */
  autoSpeak: boolean
  /** 字母卡显示大写还是小写 */
  letterCase: 'upper' | 'lower'
  /** 拼写挑战难度 */
  spellingDifficulty: SpellingDifficulty
}

const DEFAULTS: SettingsState = {
  enVoice: 'en-US',
  zhVoice: 'zh-CN',
  rate: 0.85,
  chineseMode: 'always',
  autoSpeak: false,
  letterCase: 'upper',
  spellingDifficulty: 'easy',
}

function load(): SettingsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULTS }
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<SettingsState>) }
  } catch {
    return { ...DEFAULTS }
  }
}

export const useSettingsStore = defineStore('settings', () => {
  const state = ref<SettingsState>(load())

  watch(
    state,
    (value) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
      } catch {
        // 隐私模式下 localStorage 可能不可写，忽略即可
      }
    },
    { deep: true },
  )

  return {
    enVoice: computed(() => state.value.enVoice),
    zhVoice: computed(() => state.value.zhVoice),
    rate: computed(() => state.value.rate),
    chineseMode: computed(() => state.value.chineseMode),
    autoSpeak: computed(() => state.value.autoSpeak),
    letterCase: computed(() => state.value.letterCase),
    spellingDifficulty: computed(() => state.value.spellingDifficulty),
    set<K extends keyof SettingsState>(key: K, value: SettingsState[K]) {
      state.value[key] = value
    },
    reset() {
      state.value = { ...DEFAULTS }
    },
  }
})
