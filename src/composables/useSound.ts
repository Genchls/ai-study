/**
 * 答题音效。
 *
 * 用 Web Audio 实时合成，不带任何音频文件：
 * - 零体积，App 体积不受影响
 * - 没有第三方素材的版权问题
 * - 音色可以精确控制
 *
 * iOS 要求 AudioContext 必须在用户手势里创建/恢复，所以首次 pointerdown 时解锁。
 */

import { ref } from 'vue'

type Note = {
  /** 频率（Hz） */
  freq: number
  /** 相对开始的延迟（秒） */
  at: number
  /** 时长（秒） */
  dur: number
  /** 波形 */
  type?: OscillatorType
  /** 峰值音量 */
  gain?: number
}

let ctx: AudioContext | null = null
let unlocked = false

const STORAGE_KEY = 'ai-study:sound'

/** 音效开关（持久化） */
export const soundEnabled = ref(readSoundSetting())

function readSoundSetting(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

/** 设置音效开关 */
export function setSoundEnabled(value: boolean) {
  soundEnabled.value = value
  try {
    localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off')
  } catch {
    /* 隐私模式下可能不可写，忽略 */
  }
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  if (!ctx) {
    try {
      ctx = new AC()
    } catch {
      return null
    }
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

export function useSound() {
  // iOS：首次交互时解锁音频上下文
  if (typeof window !== 'undefined' && !unlocked) {
    unlocked = true
    const unlock = () => {
      getContext()
    }
    window.addEventListener('pointerdown', unlock, { once: true, passive: true })
    window.addEventListener('touchstart', unlock, { once: true, passive: true })
  }

  function play(notes: Note[]) {
    if (!soundEnabled.value) return
    const ac = getContext()
    if (!ac) return
    const now = ac.currentTime
    for (const n of notes) {
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      osc.type = n.type ?? 'sine'
      osc.frequency.setValueAtTime(n.freq, now + n.at)
      // exponentialRamp 不接受 0，兜底一个极小值
      const peak = Math.max(0.0002, n.gain ?? 0.16)
      // 短促的包络，避免爆音
      gain.gain.setValueAtTime(0.0001, now + n.at)
      gain.gain.exponentialRampToValueAtTime(peak, now + n.at + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.dur)
      osc.connect(gain)
      gain.connect(ac.destination)
      osc.start(now + n.at)
      osc.stop(now + n.at + n.dur + 0.02)
    }
  }

  /** 答对：明亮的上行三音 */
  function playCorrect() {
    play([
      { freq: 523.25, at: 0, dur: 0.13, type: 'sine', gain: 0.15 },
      { freq: 659.25, at: 0.09, dur: 0.13, type: 'sine', gain: 0.15 },
      { freq: 783.99, at: 0.18, dur: 0.24, type: 'sine', gain: 0.18 },
    ])
  }

  /** 答错：柔和的下行两音，不刺耳 */
  function playWrong() {
    play([
      { freq: 392.0, at: 0, dur: 0.16, type: 'triangle', gain: 0.12 },
      { freq: 261.63, at: 0.13, dur: 0.28, type: 'triangle', gain: 0.12 },
    ])
  }

  /**
   * 达成连对里程碑：更长的上行琶音，最后一个音拖长。
   * 比普通答对音更"隆重"，配合屏幕上的鼓励语。
   */
  function playMilestone() {
    play([
      { freq: 523.25, at: 0, dur: 0.13, type: 'sine', gain: 0.15 },
      { freq: 659.25, at: 0.09, dur: 0.13, type: 'sine', gain: 0.15 },
      { freq: 783.99, at: 0.18, dur: 0.14, type: 'sine', gain: 0.16 },
      { freq: 1046.5, at: 0.28, dur: 0.42, type: 'sine', gain: 0.2 },
    ])
  }

  /** 点字母的轻微反馈音（连续打字时别太吵） */
  function playTap() {
    play([{ freq: 660, at: 0, dur: 0.05, type: 'sine', gain: 0.045 }])
  }

  return { soundEnabled, setSoundEnabled, playCorrect, playWrong, playMilestone, playTap }
}
