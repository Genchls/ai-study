/**
 * Web Speech API 封装，专门对付 iPad / iOS Safari 的几个坑：
 *
 * 1. `getVoices()` 首次调用返回空数组，必须等 `voiceschanged` 事件或轮询到有值。
 * 2. iOS 要求「页面生命周期内的第一次发声」发生在用户手势的同步调用栈里，
 *    否则静默失败 —— 所以本模块不做任何自动朗读，自动播放由调用方在用户手势里触发。
 * 3. `cancel()` 之后 iOS 的合成器会进入暂停态，必须紧跟一次 `resume()` 才能再次发声。
 * 4. 长文本在部分 iOS 版本上会被截断，中文释义只念第一条。
 */

import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useSettingsStore } from '@/stores/settings'

export const speechSupported =
  typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined'

// 这些状态放在模块级：useSpeech() 会被多个组件分别调用，
// 如果每次都新建 ref，各组件之间的状态就是割裂的（错误提示会串台）
const voices = ref<SpeechSynthesisVoice[]>([])
/** 页面是否已经发生过用户交互；iOS 自动播放的前置条件 */
const userActivated = ref(false)
/** 最近一次朗读的错误码；空串表示没有错误 */
const lastError = ref<string>('')

function refreshVoices() {
  if (!speechSupported) return
  const list = window.speechSynthesis.getVoices()
  if (list.length > 0) voices.value = list
}

/** 按语言前缀挑一个音色，优先精确匹配 lang */
function pickVoice(lang: string, preferred?: string): SpeechSynthesisVoice | null {
  const list = voices.value
  if (list.length === 0) return null
  if (preferred) {
    const exact = list.find((v) => v.lang === preferred)
    if (exact) return exact
  }
  const lower = lang.toLowerCase()
  return (
    list.find((v) => v.lang.toLowerCase() === lower) ??
    list.find((v) => v.lang.toLowerCase().startsWith(lower.split('-')[0]!)) ??
    null
  )
}

/** 中文释义只取第一条，避免 iOS 长文本截断 */
export function firstMeaning(text?: string): string {
  if (!text) return ''
  const cut = text.split(/[；;。\n]/)[0] ?? ''
  return cut.trim() || text.trim()
}

export function useSpeech() {
  const settings = useSettingsStore()

  /** 可选的英文音色列表 */
  const englishVoices = computed(() =>
    voices.value.filter((v) => v.lang.toLowerCase().startsWith('en')),
  )
  const chineseVoices = computed(() =>
    voices.value.filter((v) => v.lang.toLowerCase().startsWith('zh')),
  )
  /** 音色列表是否已就绪（未就绪时按钮会提示先点一下屏幕） */
  const ready = computed(() => voices.value.length > 0)

  /** 本机是否具备英文发音能力（Android 各类 ROM 可能没装英文语音包） */
  const hasEnglishVoice = computed(() => englishVoices.value.length > 0)

  /**
   * 最近一次朗读的错误。
   * Android 上常见的：
   *   not-allowed            —— 没在用户手势里触发
   *   voice-unavailable      —— 选定的音色不可用（语音包没下载）
   *   synthesis-unavailable  —— 系统语音引擎没就绪
   *   synthesis-failed       —— 合成过程失败
   */
  function handleUtteranceError(event: { error?: string }) {
    const code = event.error ?? ''
    // cancel() 触发的中断不算失败；空码也忽略（部分浏览器在引擎被重置时会派发空错误）
    if (!code || code === 'canceled' || code === 'interrupted') return
    // iOS 要求发声必须在用户手势的同步栈里，偶发不满足时会报 not-allowed。
    // 这属于平台限制而非故障，报出来只会吓到用户，直接忽略。
    if (code === 'not-allowed') return
    lastError.value = code
  }

  function handleUtteranceStart() {
    // 一旦真的开始发声，之前残留的错误就作废了
    lastError.value = ''
  }

  /**
   * 朗读英文。
   * @param text 要读的文本
   * @param rate 语速，默认取设置项
   */
  function speakEnglish(text: string, rate?: number) {
    if (!speechSupported || !text) return
    lastError.value = ''
    const synth = window.speechSynthesis
    // cancel 之后 iOS 合成器会暂停，resume 必须紧跟着，否则后续 speak 无声
    synth.cancel()
    synth.resume()

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = settings.enVoice || 'en-US'
    utterance.rate = rate ?? settings.rate
    utterance.pitch = 1
    const voice = pickVoice(utterance.lang, settings.enVoice)
    if (voice) utterance.voice = voice
    utterance.onstart = handleUtteranceStart
    utterance.onerror = handleUtteranceError
    synth.speak(utterance)
  }

  /** 朗读中文释义（只念第一条释义） */
  function speakChinese(text?: string) {
    if (!speechSupported) return
    lastError.value = ''
    const meaning = firstMeaning(text)
    if (!meaning) return
    const synth = window.speechSynthesis
    synth.cancel()
    synth.resume()

    const utterance = new SpeechSynthesisUtterance(meaning)
    utterance.lang = 'zh-CN'
    utterance.rate = settings.rate
    utterance.pitch = 1
    const voice = pickVoice('zh-CN', settings.zhVoice)
    if (voice) utterance.voice = voice
    utterance.onstart = handleUtteranceStart
    utterance.onerror = handleUtteranceError
    synth.speak(utterance)
  }

  /** 朗读单个字母 */
  function speakLetter(letter: string) {
    speakEnglish(letter)
  }

  /**
   * 鼓励语：音调更高、语速稍快。
   *
   * 平时朗读的音调是平的，念 "Excellent" 听起来像在念课文；
   * 抬高一点音调、加快一点语速，才像在给鼓励。
   */
  function speakEnthusiastic(text: string) {
    if (!speechSupported || !text) return
    lastError.value = ''
    const synth = window.speechSynthesis
    synth.cancel()
    synth.resume()

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = settings.enVoice || 'en-US'
    utterance.rate = Math.min(1.1, settings.rate + 0.1)
    utterance.pitch = 1.12
    const voice = pickVoice(utterance.lang, settings.enVoice)
    if (voice) utterance.voice = voice
    utterance.onstart = handleUtteranceStart
    utterance.onerror = handleUtteranceError
    synth.speak(utterance)
  }

  /**
   * 自动朗读（换词后自动读）。
   * iOS 要求首次发声必须在用户手势里，页面刚打开时自动读会被静默忽略，
   * 所以用户还没交互过之前直接跳过。
   */
  function speakEnglishAuto(text: string) {
    if (!userActivated.value) return false
    speakEnglish(text)
    return true
  }

  /** 停止朗读 */
  function stop() {
    if (!speechSupported) return
    window.speechSynthesis.cancel()
  }

  onMounted(() => {
    if (!speechSupported) return
    refreshVoices()
    // iOS 上 voices 常常要等一小会儿才注入
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
    const timer = window.setInterval(refreshVoices, 800)
    window.setTimeout(() => window.clearInterval(timer), 4000)

    // 记录用户手势，解锁 iOS 的后续自动播放
    const mark = () => {
      userActivated.value = true
    }
    window.addEventListener('pointerdown', mark, { once: true, passive: true })
  })

  onUnmounted(() => {
    if (!speechSupported) return
    window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices)
  })

  return {
    supported: speechSupported,
    ready,
    voices,
    englishVoices,
    chineseVoices,
    hasEnglishVoice,
    lastError,
    userActivated,
    speakEnglish,
    speakEnglishAuto,
    speakEnthusiastic,
    speakChinese,
    speakLetter,
    stop,
  }
}
