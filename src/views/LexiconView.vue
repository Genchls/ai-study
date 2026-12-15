<script setup lang="ts">
import { ref } from 'vue'
import { useLexiconStore } from '@/stores/lexicon'
import { useSettingsStore } from '@/stores/settings'
import { useSpeech } from '@/composables/useSpeech'
import { useOfflinePack } from '@/composables/useOfflinePack'
import { useSound } from '@/composables/useSound'
import type { ChineseMode } from '@/types'

const lexicon = useLexiconStore()
const settings = useSettingsStore()
// 解包出来，模板里才能直接用（嵌套在普通对象里的 ref 不会自动解包）
const { englishVoices, chineseVoices, supported, ready, hasEnglishVoice, lastError } =
  useSpeech()
// 解包出来，模板里才能直接用（嵌套在普通对象里的 ref 不会自动解包）
const {
  cachedCount,
  downloading,
  prefetching,
  supported: packSupported,
  isCached,
  refresh,
  prefetchAll,
} = useOfflinePack()
const { soundEnabled, setSoundEnabled } = useSound()

const builtinIds = lexicon.builtinMetas.map((m) => m.id)
const packTotal = builtinIds.length

async function downloadAll() {
  await refresh()
  await prefetchAll(builtinIds)
}

const fileInput = ref<HTMLInputElement | null>(null)
const importError = ref('')
const importInfo = ref('')
const busy = ref(false)

const CHINESE_MODES: { value: ChineseMode; label: string }[] = [
  { value: 'always', label: '一直显示' },
  { value: 'tap', label: '点击显示' },
  { value: 'hidden', label: '不显示' },
]

async function handleFiles(files: FileList | null) {
  if (!files || files.length === 0) return
  importError.value = ''
  importInfo.value = ''
  busy.value = true
  try {
    const file = files[0]!
    const raw = await file.text()
    const stored = await lexicon.importLexicon(raw, file.name)
    importInfo.value = `已导入「${stored.name}」，共 ${stored.words.length} 个词，当前已切换过去。`
  } catch (e) {
    importError.value = `导入失败：${(e as Error).message}`
  } finally {
    busy.value = false
    if (fileInput.value) fileInput.value.value = ''
  }
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  void handleFiles(input.files)
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  void handleFiles(e.dataTransfer?.files ?? null)
}

function exportCurrent() {
  if (!lexicon.currentId) return
  const { filename, content } = lexicon.exportLexicon(lexicon.currentId)
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function removeCustom(id: string) {
  const meta = lexicon.metas.find((m) => m.id === id)
  if (!meta) return
  if (!window.confirm(`确定删除自定义词库「${meta.name}」吗？`)) return
  await lexicon.removeCustom(id)
}
</script>

<template>
  <div class="lex">
    <h2 class="page-title">词库</h2>
    <p class="page-sub">切换词库，或导入自己的词表替换</p>

    <section class="card lex-section">
      <div class="lex-heading-row">
        <h3 class="lex-heading">内置词库</h3>
        <span class="lex-pack-state">
          已缓存 {{ cachedCount }} / {{ packTotal }} 套
          <span v-if="downloading" class="lex-pack-state-busy">下载中…</span>
          <span v-else-if="prefetching" class="lex-pack-state-busy">后台补齐中…</span>
        </span>
      </div>
      <ul class="lex-list">
        <li
          v-for="meta in lexicon.metas.filter((m) => m.builtin)"
          :key="meta.id"
          class="lex-item"
          :class="{ 'is-active': meta.id === lexicon.currentId }"
        >
          <div class="lex-item-info">
            <span class="lex-item-name">
              {{ meta.name }}
              <span class="lex-pack-dot" :class="{ 'is-cached': isCached(meta.id) }" />
            </span>
            <span class="lex-item-count">{{ meta.count }} 词</span>
            <span v-if="meta.desc" class="lex-item-desc">{{ meta.desc }}</span>
          </div>
          <button
            v-if="meta.id === lexicon.currentId"
            class="btn lex-item-btn is-current"
            type="button"
            disabled
          >
            使用中
          </button>
          <button v-else class="btn lex-item-btn" type="button" @click="lexicon.select(meta.id)">
            切换
          </button>
        </li>
      </ul>

      <div class="lex-pack">
        <p class="lex-pack-hint">
          词库缓存到本机后才能离线使用（App 本身已经缓存在设备上了）。
          <template v-if="cachedCount < packTotal">
            还差 {{ packTotal - cachedCount }} 套没下载完。
          </template>
          <template v-else>全部缓存完成，现在完全离线可用。</template>
        </p>
        <div class="row">
          <button
            class="btn"
            type="button"
            :disabled="prefetching || cachedCount >= packTotal"
            @click="downloadAll"
          >
            {{ cachedCount >= packTotal ? '已全部缓存' : '立即下载全部词库' }}
          </button>
          <span v-if="!packSupported" class="lex-tip">当前环境不支持离线缓存</span>
        </div>
      </div>
    </section>

    <section class="card lex-section">
      <h3 class="lex-heading">自定义词库</h3>

      <p v-if="lexicon.customLexicons.length === 0" class="lex-empty">
        还没有自定义词库。导入一个 JSON / CSV / 纯文本词表试试。
      </p>

      <ul v-else class="lex-list">
        <li
          v-for="meta in lexicon.metas.filter((m) => !m.builtin)"
          :key="meta.id"
          class="lex-item"
          :class="{ 'is-active': meta.id === lexicon.currentId }"
        >
          <div class="lex-item-info">
            <span class="lex-item-name">{{ meta.name }}</span>
            <span class="lex-item-count">{{ meta.count }} 词</span>
          </div>
          <div class="row">
            <button
              v-if="meta.id === lexicon.currentId"
              class="btn lex-item-btn is-current"
              type="button"
              disabled
            >
              使用中
            </button>
            <button v-else class="btn lex-item-btn" type="button" @click="lexicon.select(meta.id)">
              切换
            </button>
            <button class="btn btn--danger lex-item-btn" type="button" @click="removeCustom(meta.id)">
              删除
            </button>
          </div>
        </li>
      </ul>

      <div class="lex-import" @dragover.prevent @drop="onDrop">
        <input
          ref="fileInput"
          class="lex-file"
          type="file"
          accept=".json,.csv,.txt,application/json,text/csv,text/plain"
          @change="onFileChange"
        />
        <p class="lex-import-hint">
          点上面选文件，或直接把文件拖进来。<br />
          支持：JSON（<code>{name, words:[{w,p,t}]}</code>）、CSV（<code>单词,释义,音标</code>）、
          纯文本（一行一个单词）。<br />
          想接教材（Power Up 等）的词表，用
          <code>python3 tools/extract_wordlist.py 教材.pdf --name 名称 --out data/local/x.json</code>
          提取后再导入。
        </p>
      </div>

      <p v-if="importError" class="lex-msg lex-msg--error">{{ importError }}</p>
      <p v-if="importInfo" class="lex-msg lex-msg--ok">{{ importInfo }}</p>

      <div class="row">
        <button class="btn" type="button" :disabled="!lexicon.currentId" @click="exportCurrent">
          导出当前词库
        </button>
      </div>
      <p class="lex-tip">
        小提示：iPad 上如果导入后担心数据丢失，记得导出一份备份。Safari 对站点的本地存储有清理策略。
      </p>
    </section>

    <section class="card lex-section">
      <h3 class="lex-heading">偏好设置</h3>

      <div v-if="ready && !hasEnglishVoice" class="lex-msg lex-msg--error">
        本机没有找到英文发音音色，点击 🔊 不会有声音。<br />
        安卓：系统设置 → 文字转语音 / 语音助手 → 安装或下载<b>英语</b>语音包；
        鸿蒙：设置 → 智慧助手 → 语音朗读 → 检查英语语音包。<br />
        iPad / iPhone：设置 → 辅助功能 → 朗读内容 → 声音 → 英语（英语）。
      </div>

      <div v-else-if="lastError" class="lex-msg lex-msg--error">
        上次发音失败（{{ lastError }}）。若始终没声音，请到系统设置确认已安装对应语言的语音包。
      </div>

      <div class="lex-settings">
        <div class="field">
          <label>
            英文发音音色
            <span v-if="englishVoices.length" class="lex-voice-count">
              （本机 {{ englishVoices.length }} 个）
            </span>
          </label>
          <select
            :value="settings.enVoice"
            @change="settings.set('enVoice', ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="v in englishVoices" :key="v.lang" :value="v.lang">
              {{ v.name }} ({{ v.lang }})
            </option>
            <option v-if="englishVoices.length === 0" :value="settings.enVoice">
              {{ settings.enVoice }}（系统默认）
            </option>
          </select>
        </div>

        <div class="field">
          <label>中文发音音色</label>
          <select
            :value="settings.zhVoice"
            @change="settings.set('zhVoice', ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="v in chineseVoices" :key="v.lang" :value="v.lang">
              {{ v.name }} ({{ v.lang }})
            </option>
            <option v-if="chineseVoices.length === 0" :value="settings.zhVoice">
              {{ settings.zhVoice }}（系统默认）
            </option>
          </select>
        </div>

        <div class="field">
          <label>语速 {{ settings.rate.toFixed(2) }}×</label>
          <input
            type="range"
            min="0.5"
            max="1.2"
            step="0.05"
            :value="settings.rate"
            @input="settings.set('rate', Number(($event.target as HTMLInputElement).value))"
          />
        </div>

        <div class="field">
          <label>中文释义</label>
          <div class="segmented">
            <button
              v-for="m in CHINESE_MODES"
              :key="m.value"
              type="button"
              :class="{ 'is-active': settings.chineseMode === m.value }"
              @click="settings.set('chineseMode', m.value)"
            >
              {{ m.label }}
            </button>
          </div>
        </div>

        <div class="field">
          <label>字母卡大小写</label>
          <div class="segmented">
            <button
              type="button"
              :class="{ 'is-active': settings.letterCase === 'upper' }"
              @click="settings.set('letterCase', 'upper')"
            >
              大写 A
            </button>
            <button
              type="button"
              :class="{ 'is-active': settings.letterCase === 'lower' }"
              @click="settings.set('letterCase', 'lower')"
            >
              小写 a
            </button>
          </div>
        </div>

        <div class="field">
          <label>换词后自动朗读</label>
          <div class="segmented">
            <button
              type="button"
              :class="{ 'is-active': settings.autoSpeak }"
              @click="settings.set('autoSpeak', true)"
            >
              开
            </button>
            <button
              type="button"
              :class="{ 'is-active': !settings.autoSpeak }"
              @click="settings.set('autoSpeak', false)"
            >
              关
            </button>
          </div>
        </div>

        <div class="field">
          <label>答题音效</label>
          <div class="segmented">
            <button
              type="button"
              :class="{ 'is-active': soundEnabled }"
              @click="setSoundEnabled(true)"
            >
              开
            </button>
            <button
              type="button"
              :class="{ 'is-active': !soundEnabled }"
              @click="setSoundEnabled(false)"
            >
              关
            </button>
          </div>
        </div>
      </div>

      <p v-if="!supported" class="lex-msg lex-msg--error">
        当前浏览器不支持语音合成，发音功能不可用。
      </p>
      <p v-else-if="!ready" class="lex-msg">
        正在加载系统音色…（iPad 上第一次点一下屏幕就能听到声音）
      </p>
    </section>
  </div>
</template>

<style scoped>
.lex {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.lex-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.lex-heading {
  margin: 0;
  font-size: 19px;
  font-weight: 800;
}

.lex-heading-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.lex-pack-state {
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 600;
}

.lex-pack-state-busy {
  margin-left: 8px;
  color: var(--primary);
}

.lex-pack-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-left: 6px;
  border-radius: 50%;
  background: var(--line);
  vertical-align: middle;
}

.lex-pack-dot.is-cached {
  background: var(--success);
}

.lex-pack {
  padding: 14px 16px;
  border-radius: var(--radius-md);
  background: var(--surface-soft);
}

.lex-pack-hint {
  margin: 0 0 10px;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.6;
}

.lex-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.lex-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 16px;
  border: 2px solid var(--line);
  border-radius: var(--radius-md);
}

.lex-item.is-active {
  border-color: var(--primary);
  background: #fff8f3;
}

.lex-item-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.lex-item-name {
  font-size: 17px;
  font-weight: 700;
}

.lex-item-count {
  color: var(--text-muted);
  font-size: 13px;
}

.lex-item-desc {
  color: var(--text-muted);
  font-size: 12px;
}

.lex-item-btn {
  min-height: 44px;
  flex-shrink: 0;
  padding: 0 18px;
  font-size: 15px;
}

.lex-item-btn.is-current {
  background: var(--primary);
  color: #fff;
  opacity: 1;
}

.lex-empty {
  margin: 0;
  color: var(--text-muted);
  font-size: 15px;
}

.lex-import {
  padding: 16px;
  border: 2px dashed var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-soft);
}

.lex-file {
  width: 100%;
  font-size: 15px;
}

.lex-import-hint {
  margin: 10px 0 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.7;
}

.lex-import-hint code {
  padding: 1px 6px;
  border-radius: 6px;
  background: #fff;
  font-size: 12px;
}

.lex-msg {
  margin: 0;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--surface-soft);
  font-size: 14px;
}

.lex-msg--error {
  background: #ffe9e7;
  color: #b3261e;
}

.lex-msg--ok {
  background: #e7f8ec;
  color: #1b7a34;
}

.lex-voice-count {
  color: var(--text-muted);
  font-weight: 500;
}

.lex-tip {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.6;
}

.lex-settings {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 18px;
}
</style>
