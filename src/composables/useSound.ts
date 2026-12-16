/**
 * 答题音效。
 *
 * 用 Web Audio 实时合成，不带任何音频文件：
 * - 零体积，App 体积不受影响
 * - 没有第三方素材的版权问题
 * - 音色可以精确控制
 *
 * 想要「有鼓励感」而不是「电子音阶测试」，靠三件事：
 * 1. 音符内部音高滑升（freqEnd），而不只是音符之间换音
 * 2. 叠一层泛音（overtone），纯正弦波太单薄
 * 3. 末音加颤音（vibrato），长音不至于呆板
 *
 * iOS 要求 AudioContext 必须在用户手势里创建/恢复，所以首次 pointerdown 时解锁。
 */

import { ref } from 'vue'

type Note = {
  /** 起始频率（Hz） */
  freq: number
  /** 结束频率（Hz）—— 音高在音符内部滑升，才有"推上去"的上扬感 */
  freqEnd?: number
  /** 相对开始的延迟（秒） */
  at: number
  /** 时长（秒） */
  dur: number
  /** 波形 */
  type?: OscillatorType
  /** 峰值音量 */
  gain?: number
  /** 颤音：让长音不呆板 */
  vibrato?: { rate: number; depth: number }
  /** 叠加的泛音，让声音更亮更饱满 */
  overtone?: { ratio: number; gain: number }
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
      const start = now + n.at
      const peak = Math.max(0.0002, n.gain ?? 0.16)

      // ---- 主音 ----
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      osc.type = n.type ?? 'sine'
      osc.frequency.setValueAtTime(n.freq, start)
      if (n.freqEnd && n.freqEnd > 0) {
        // 音符内部音高滑升 —— 上扬感的关键
        osc.frequency.exponentialRampToValueAtTime(n.freqEnd, start + n.dur)
      }
      // 起音快、收音柔的包络，避免爆音和生硬
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur)
      osc.connect(gain)
      gain.connect(ac.destination)

      // ---- 泛音：纯正弦波太单薄，叠一层让声音更亮 ----
      if (n.overtone) {
        const overtone = ac.createOscillator()
        const oGain = ac.createGain()
        overtone.type = 'sine'
        overtone.frequency.setValueAtTime(n.freq * n.overtone.ratio, start)
        if (n.freqEnd && n.freqEnd > 0) {
          overtone.frequency.exponentialRampToValueAtTime(
            n.freqEnd * n.overtone.ratio,
            start + n.dur,
          )
        }
        oGain.gain.setValueAtTime(0.0001, start)
        oGain.gain.exponentialRampToValueAtTime(
          Math.max(0.0002, peak * n.overtone.gain),
          start + 0.012,
        )
        oGain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur)
        overtone.connect(oGain)
        oGain.connect(ac.destination)
        overtone.start(start)
        overtone.stop(start + n.dur + 0.02)
      }

      // ---- 颤音：长音不至于呆板 ----
      if (n.vibrato) {
        const lfo = ac.createOscillator()
        const lfoGain = ac.createGain()
        lfo.frequency.value = n.vibrato.rate
        lfoGain.gain.value = n.vibrato.depth
        lfo.connect(lfoGain)
        lfoGain.connect(osc.frequency)
        lfo.start(start)
        lfo.stop(start + n.dur + 0.05)
      }

      osc.start(start)
      osc.stop(start + n.dur + 0.02)
    }
  }

  /** 答对：两个音都略微上扬，轻快但不喧宾夺主 */
  function playCorrect() {
    play([
      {
        freq: 659.25,
        freqEnd: 783.99,
        at: 0,
        dur: 0.11,
        type: 'triangle',
        gain: 0.12,
        overtone: { ratio: 2, gain: 0.25 },
      },
      {
        freq: 783.99,
        freqEnd: 987.77,
        at: 0.1,
        dur: 0.17,
        type: 'triangle',
        gain: 0.13,
        overtone: { ratio: 2, gain: 0.25 },
      },
    ])
  }

  /** 答错：柔和下行，别太打击人 */
  function playWrong() {
    play([
      { freq: 440, freqEnd: 392, at: 0, dur: 0.14, type: 'triangle', gain: 0.11 },
      { freq: 349.23, freqEnd: 311.13, at: 0.12, dur: 0.26, type: 'triangle', gain: 0.11 },
    ])
  }

  /**
   * 达成连对里程碑：快速上行琶音 + 末音长颤音。
   *
   * 七个音以 52ms 间隔连着往上冲，最后一个音拖长并带颤音 ——
   * 这是游戏里"成就达成"最经典的那声"哇！"。
   */
  function playMilestone() {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1318.51]
    const last = scale.length - 1
    play(
      scale.map((f, i) => ({
        freq: f,
        // 每个音内部再上滑一点，叠起来是连续的上扬而不是跳
        freqEnd: f * 1.07,
        at: i * 0.052,
        dur: i === last ? 0.55 : 0.085,
        type: 'triangle' as OscillatorType,
        gain: i === last ? 0.17 : 0.1,
        overtone: { ratio: 2, gain: 0.3 },
        vibrato: i === last ? { rate: 6.5, depth: 9 } : undefined,
      })),
    )
  }

  /** 点字母的轻微反馈音（连续打字时别太吵） */
  function playTap() {
    play([{ freq: 720, freqEnd: 790, at: 0, dur: 0.045, type: 'sine', gain: 0.04 }])
  }

  return {
    soundEnabled,
    setSoundEnabled,
    playCorrect,
    playWrong,
    playMilestone,
    playTap,
  }
}
