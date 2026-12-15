/**
 * 离线包管理。
 *
 * 词库一共 4.7MB，如果全量预缓存，首次安装在弱网下会非常痛苦
 * （国内访问 GitHub 尤其明显）。所以改成：
 *
 *   - 首屏只预缓存 app shell（约 200KB）
 *   - 当前使用的词库立即下载并缓存
 *   - 其余词库在后台逐个静默补齐
 *
 * 补齐之后和全量预缓存的效果一致：完全离线。
 */

import { computed, ref } from 'vue'
import { assetUrl } from '@/stores/lexicon'

const CACHE_NAME = 'ai-study-lexicons'

/** 已缓存的词库 id */
const cachedIds = ref<Set<string>>(new Set())
/** 正在下载的词库 id */
const downloading = ref<string>('')
/** 后台预取是否已启动 */
const prefetching = ref(false)
/** 是否启用后台预取（设置项） */
const autoPrefetch = ref(true)

function lexiconIdFromUrl(url: string): string {
  const m = url.match(/\/lexicons\/([^/]+)\.json/)
  const id = m?.[1] ?? ''
  // manifest.json 是词库清单，不算一套词库
  return id === 'manifest' ? '' : id
}

async function readCache(): Promise<Set<string>> {
  if (typeof caches === 'undefined') return new Set()
  try {
    const cache = await caches.open(CACHE_NAME)
    const keys = await cache.keys()
    return new Set(keys.map((k) => lexiconIdFromUrl(k.url)).filter(Boolean))
  } catch {
    return new Set()
  }
}

export function useOfflinePack() {
  const supported = typeof caches !== 'undefined' && 'serviceWorker' in navigator

  /** 已缓存数量 */
  const cachedCount = computed(() => cachedIds.value.size)

  /** 某个词库是否已缓存（可离线使用） */
  function isCached(id: string): boolean {
    return cachedIds.value.has(id)
  }

  async function refresh() {
    cachedIds.value = await readCache()
  }

  /**
   * 把词库下载并写入 SW 缓存。
   * 注意：必须等 SW 接管后 fetch 才会被 runtimeCaching 规则拦下并缓存。
   */
  async function ensureCached(id: string): Promise<boolean> {
    if (!supported) return false
    if (cachedIds.value.has(id)) return true
    if (downloading.value) return false
    downloading.value = id
    try {
      // 等 SW 接管才能把词库写进缓存，但最多等 3 秒 ——
      // SW 注册失败时不能无限期挂起
      if ('serviceWorker' in navigator) {
        await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((r) => setTimeout(r, 3000)),
        ])
      }
      const res = await fetch(assetUrl(`lexicons/${id}.json`))
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      // 读掉 body，确保 SW 侧完整缓存
      await res.arrayBuffer()
      // 强制走一遍缓存确认写入
      const cache = await caches.open(CACHE_NAME)
      const hit = await cache.match(new URL(assetUrl(`lexicons/${id}.json`), location.href).href)
      if (hit) cachedIds.value = new Set([...cachedIds.value, id])
      return cachedIds.value.has(id)
    } catch {
      return false
    } finally {
      downloading.value = ''
    }
  }

  /** 后台逐个补齐其余词库 */
  async function prefetchAll(ids: string[]): Promise<void> {
    if (!supported || prefetching.value) return
    prefetching.value = true
    try {
      for (const id of ids) {
        if (cachedIds.value.has(id)) continue
        await ensureCached(id)
        // 让出主线程，别把交互卡住
        await new Promise((r) => setTimeout(r, 150))
      }
    } finally {
      prefetching.value = false
      await refresh()
    }
  }

  return {
    supported,
    cachedIds,
    cachedCount,
    downloading,
    prefetching,
    autoPrefetch,
    isCached,
    refresh,
    ensureCached,
    prefetchAll,
  }
}
