import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { get, set } from 'idb-keyval'
import type { Lexicon, LexiconMeta, LexiconWord } from '@/types'

const CUSTOM_KEY = 'ai-study:custom-lexicons'
const CURRENT_KEY = 'ai-study:current-lexicon'

/** 拼出静态资源 URL，兼容 base='./' 的相对部署 */
export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base}${path}`.replace(/([^:])\/{2,}/g, '$1/')
}

export interface ImportReport {
  lexicon: Lexicon
  skipped: number
}

/**
 * 转成纯对象再写 IndexedDB。
 * Vue 的响应式对象是 Proxy，structured clone 无法克隆，会报
 * "could not be cloned"，所以落库前必须先脱掉代理。
 */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export const useLexiconStore = defineStore('lexicon', () => {
  const builtinMetas = ref<LexiconMeta[]>([])
  const customLexicons = ref<Lexicon[]>([])
  const currentId = ref<string>('')
  const words = ref<LexiconWord[]>([])
  const loading = ref(false)
  const error = ref<string>('')

  const metas = computed<LexiconMeta[]>(() => [
    ...builtinMetas.value,
    ...customLexicons.value.map((l) => ({
      id: l.id,
      name: l.name,
      desc: l.desc,
      count: l.words.length,
      builtin: false,
    })),
  ])

  const currentMeta = computed(() => metas.value.find((m) => m.id === currentId.value) ?? null)

  function isCustom(id: string): boolean {
    return customLexicons.value.some((l) => l.id === id)
  }

  async function loadMetas() {
    try {
      const res = await fetch(assetUrl('lexicons/manifest.json'))
      if (!res.ok) throw new Error(`manifest ${res.status}`)
      const data = (await res.json()) as { lexicons: LexiconMeta[] }
      builtinMetas.value = data.lexicons
    } catch (e) {
      error.value = `内置词库清单加载失败：${(e as Error).message}`
    }

    const stored = await get<Lexicon[]>(CUSTOM_KEY)
    if (stored) customLexicons.value = stored

    const saved = await get<string>(CURRENT_KEY)
    if (saved && metas.value.some((m) => m.id === saved)) {
      await select(saved)
    } else if (metas.value.length > 0) {
      await select(metas.value[0]!.id)
    }
  }

  async function select(id: string) {
    loading.value = true
    error.value = ''
    const name = metas.value.find((m) => m.id === id)?.name ?? id
    try {
      if (isCustom(id)) {
        const found = customLexicons.value.find((l) => l.id === id)
        words.value = found?.words ?? []
      } else {
        // 等 Service Worker 接管，fetch 才会走 CacheFirst 规则 ——
        // 这样离线时也能命中已缓存的词库
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.ready
        }
        const res = await fetch(assetUrl(`lexicons/${id}.json`))
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as Lexicon
        words.value = data.words
      }
      currentId.value = id
      await set(CURRENT_KEY, id)
    } catch (e) {
      // 离线且该词库没缓存过时，给出可操作的提示而不是原始报错
      error.value =
        !navigator.onLine && !isCustom(id)
          ? `「${name}」还没缓存到本机。联网状态下打开一次即可离线使用。`
          : `词库加载失败：${(e as Error).message}`
      words.value = []
    } finally {
      loading.value = false
    }
  }

  /** 随机取一个词，尽量不与上一个重复 */
  function pickRandom(exclude?: string): LexiconWord | null {
    const list = words.value
    if (list.length === 0) return null
    let candidate = list[Math.floor(Math.random() * list.length)]!
    if (list.length > 1 && candidate.w === exclude) {
      candidate = list[Math.floor(Math.random() * list.length)]!
    }
    return candidate
  }

  /** 取所有词里长度适合拼写挑战的（3-12 个字母） */
  function pickSpellable(exclude?: string): LexiconWord | null {
    const candidates = words.value.filter((w) => {
      const len = w.w.replace(/[^a-zA-Z]/g, '').length
      return len >= 3 && len <= 12 && w.w !== exclude
    })
    if (candidates.length === 0) return null
    return candidates[Math.floor(Math.random() * candidates.length)]!
  }

  function slugify(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
    return base || 'custom'
  }

  /**
   * 解析导入文件内容。支持三种格式：
   *  1. 本项目导出的 JSON：{ id, name, words: [{w,p,t}] }
   *  2. CSV：word,translation[,phonetic]
   *  3. 纯文本：一行一个单词（释义缺失）
   */
  function parseImport(raw: string, filename: string): ImportReport {
    const trimmed = raw.trim()
    if (!trimmed) throw new Error('文件是空的')

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      const data = JSON.parse(trimmed) as Lexicon | { words?: unknown[] } | unknown[]
      const list = Array.isArray(data) ? data : ((data as Lexicon).words ?? [])
      if (!Array.isArray(list)) throw new Error('JSON 里找不到词条数组')
      const parsed = list
        .map((item) => normalizeEntry(item as Record<string, unknown>))
        .filter((w): w is LexiconWord => w !== null)
      if (parsed.length === 0) throw new Error('没有解析出任何词条')
      const name =
        (Array.isArray(data) ? '' : ((data as Lexicon).name ?? '')) || filename.replace(/\.[^.]+$/, '')
      return { lexicon: { id: '', name, words: parsed }, skipped: list.length - parsed.length }
    }

    if (/\.csv$/i.test(filename) || trimmed.includes(',')) {
      const parsed: LexiconWord[] = []
      let skipped = 0
      for (const line of trimmed.split(/\r?\n/)) {
        if (!line.trim()) continue
        const cells = splitCsvLine(line)
        const w = (cells[0] ?? '').trim()
        if (!w) {
          skipped++
          continue
        }
        parsed.push({ w, t: (cells[1] ?? '').trim() || undefined, p: (cells[2] ?? '').trim() || undefined })
      }
      if (parsed.length === 0) throw new Error('没有解析出任何词条')
      const name = filename.replace(/\.csv$/i, '')
      return { lexicon: { id: '', name, words: parsed }, skipped }
    }

    const parsed: LexiconWord[] = []
    let skipped = 0
    for (const line of trimmed.split(/\r?\n/)) {
      const w = line.trim()
      if (!w) continue
      if (!/^[A-Za-z][A-Za-z'-]*$/.test(w)) {
        skipped++
        continue
      }
      parsed.push({ w })
    }
    if (parsed.length === 0) throw new Error('没有解析出任何词条')
    const name = filename.replace(/\.[^.]+$/, '')
    return { lexicon: { id: '', name, words: parsed }, skipped }
  }

  /** 导入并保存为自定义词库 */
  async function importLexicon(raw: string, filename: string): Promise<Lexicon> {
    const { lexicon } = parseImport(raw, filename)
    const id = `custom-${slugify(lexicon.name)}-${Date.now().toString(36)}`
    const stored: Lexicon = { ...lexicon, id, builtin: false }
    customLexicons.value = [...customLexicons.value, stored]
    await set(CUSTOM_KEY, plain(customLexicons.value))
    await select(id)
    return stored
  }

  async function removeCustom(id: string) {
    customLexicons.value = customLexicons.value.filter((l) => l.id !== id)
    await set(CUSTOM_KEY, plain(customLexicons.value))
    if (currentId.value === id) {
      const next = metas.value[0]
      if (next) await select(next.id)
    }
  }

  /** 导出当前词库为 JSON 文本 */
  function exportLexicon(id: string): { filename: string; content: string } {
    const meta = metas.value.find((m) => m.id === id)
    const source = isCustom(id)
      ? customLexicons.value.find((l) => l.id === id)
      : undefined
    const name = meta?.name ?? id
    const payload: Lexicon = {
      id,
      name,
      desc: meta?.desc,
      builtin: false,
      words: source?.words ?? words.value,
    }
    return {
      filename: `${name}.json`,
      content: JSON.stringify(payload, null, 2),
    }
  }

  return {
    builtinMetas,
    customLexicons,
    currentId,
    currentMeta,
    words,
    loading,
    error,
    metas,
    loadMetas,
    select,
    pickRandom,
    pickSpellable,
    parseImport,
    importLexicon,
    removeCustom,
    exportLexicon,
  }
})

function normalizeEntry(item: Record<string, unknown>): LexiconWord | null {
  if (!item || typeof item !== 'object') return null
  const w = String((item as { w?: unknown; word?: unknown }).w ?? (item as { word?: unknown }).word ?? '').trim()
  if (!w) return null
  const t = (item as { t?: unknown; translation?: unknown; meaning?: unknown }).t ??
    (item as { translation?: unknown }).translation ??
    (item as { meaning?: unknown }).meaning
  const p = (item as { p?: unknown; phonetic?: unknown }).p ?? (item as { phonetic?: unknown }).phonetic
  return {
    w,
    t: typeof t === 'string' && t.trim() ? t.trim() : undefined,
    p: typeof p === 'string' && p.trim() ? p.trim() : undefined,
  }
}

function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"'
          i++
        } else {
          quoted = false
        }
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out
}
