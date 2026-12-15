<script setup lang="ts">
import { onMounted } from 'vue'
import { useLexiconStore } from '@/stores/lexicon'
import { useProgressStore } from '@/stores/progress'
import { useOfflinePack } from '@/composables/useOfflinePack'

const lexicon = useLexiconStore()
const progress = useProgressStore()
const offlinePack = useOfflinePack()

onMounted(async () => {
  await Promise.all([lexicon.loadMetas(), progress.load()])
  // iOS 上 PWA 存储 7 天不访问会被清掉，尽量申请持久化
  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist()
    } catch {
      /* 忽略 */
    }
  }
  // 当前词库先缓存住，其余词库在后台慢慢补齐。
  // 弱网下这不会阻塞使用 —— 补齐后依然完全离线。
  await offlinePack.refresh()
  const builtinIds = lexicon.builtinMetas.map((m) => m.id)
  if (lexicon.currentId) {
    void offlinePack.ensureCached(lexicon.currentId)
  }
  if (offlinePack.autoPrefetch.value) {
    void offlinePack.prefetchAll(builtinIds)
  }
})
</script>

<template>
  <main class="page">
    <header class="app-header">
      <div class="app-header-brand">
        <span class="app-header-logo">Aa</span>
        <div>
          <h1 class="app-header-title">背单词</h1>
          <p class="app-header-sub">
            {{ lexicon.currentMeta?.name ?? '正在加载词库…' }}
            <template v-if="lexicon.currentMeta">
              · {{ lexicon.currentMeta.count }} 词
            </template>
          </p>
        </div>
      </div>
    </header>

    <p v-if="lexicon.error" class="app-error">{{ lexicon.error }}</p>

    <RouterView />

    <nav class="tabbar">
      <RouterLink to="/learn"><span class="tabbar-icon">📖</span>学习</RouterLink>
      <RouterLink to="/game"><span class="tabbar-icon">🎯</span>拼写</RouterLink>
      <RouterLink to="/lexicon"><span class="tabbar-icon">📚</span>词库</RouterLink>
      <RouterLink to="/stats"><span class="tabbar-icon">📊</span>统计</RouterLink>
    </nav>
  </main>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}

.app-header-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.app-header-logo {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 16px;
  background: var(--primary);
  color: #fff;
  font-size: 20px;
  font-weight: 800;
  box-shadow: 0 8px 18px rgba(255, 138, 76, 0.35);
}

.app-header-title {
  margin: 0;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.3px;
}

.app-header-sub {
  margin: 2px 0 0;
  color: var(--text-muted);
  font-size: 13px;
}

.app-error {
  margin: 0 0 16px;
  padding: 12px 16px;
  border-radius: 14px;
  background: #ffe9e7;
  color: #b3261e;
  font-size: 14px;
}
</style>
