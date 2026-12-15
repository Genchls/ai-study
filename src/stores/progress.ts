import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { get, set } from 'idb-keyval'
import type { ProgressMap, WordProgress } from '@/types'

const STORAGE_KEY = 'ai-study:progress'

function emptyRecord(): WordProgress {
  return { seen: 0, correct: 0, wrong: 0, lastAt: 0 }
}

/**
 * 落库前脱掉 Vue 的响应式代理 —— Proxy 无法被 structured clone，
 * 直接写 IndexedDB 会报 "could not be cloned"。
 */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export const useProgressStore = defineStore('progress', () => {
  /** 词库 id -> { 单词: 记录 } */
  const all = ref<ProgressMap>({})
  const loaded = ref(false)

  async function load() {
    if (loaded.value) return
    const stored = await get<ProgressMap>(STORAGE_KEY)
    if (stored) all.value = stored
    loaded.value = true
  }

  async function persist() {
    try {
      await set(STORAGE_KEY, plain(all.value))
    } catch (e) {
      // 写库失败不应该打断学习流程
      console.warn('学习记录保存失败', e)
    }
  }

  function bucket(lexiconId: string): Record<string, WordProgress> {
    if (!all.value[lexiconId]) all.value[lexiconId] = {}
    return all.value[lexiconId]
  }

  function recordOf(lexiconId: string, word: string): WordProgress {
    const b = bucket(lexiconId)
    if (!b[word]) b[word] = emptyRecord()
    return b[word]!
  }

  async function markSeen(lexiconId: string, word: string) {
    const r = recordOf(lexiconId, word)
    r.seen += 1
    r.lastAt = Date.now()
    await persist()
  }

  async function markAnswer(lexiconId: string, word: string, correct: boolean) {
    const r = recordOf(lexiconId, word)
    r.seen += 1
    if (correct) r.correct += 1
    else r.wrong += 1
    r.lastAt = Date.now()
    await persist()
  }

  /** 某词库的统计 */
  function statsOf(lexiconId: string) {
    const b = all.value[lexiconId] ?? {}
    const entries = Object.entries(b)
    let seen = 0
    let correct = 0
    let wrong = 0
    for (const [, r] of entries) {
      seen += r.seen
      correct += r.correct
      wrong += r.wrong
    }
    const practiced = entries.length
    const mastered = entries.filter(([, r]) => r.correct >= 2 && r.wrong === 0).length
    return { practiced, seen, correct, wrong, mastered }
  }

  /** 错词本：拼错过至少一次 */
  function wrongWords(lexiconId: string): string[] {
    const b = all.value[lexiconId] ?? {}
    return Object.entries(b)
      .filter(([, r]) => r.wrong > 0)
      .sort((a, b2) => b2[1].lastAt - a[1].lastAt)
      .map(([w]) => w)
  }

  /** 某个词在本词库里的记录 */
  function recordFor(lexiconId: string, word: string): WordProgress | undefined {
    return all.value[lexiconId]?.[word]
  }

  async function clearLexicon(lexiconId: string) {
    delete all.value[lexiconId]
    await persist()
  }

  const totalWords = computed(() =>
    Object.values(all.value).reduce((acc, b) => acc + Object.keys(b).length, 0),
  )

  return {
    all,
    loaded,
    load,
    markSeen,
    markAnswer,
    statsOf,
    wrongWords,
    recordFor,
    clearLexicon,
    totalWords,
  }
})
