import type { SpellingDifficulty } from '@/types'

/**
 * 拼写挑战的难度配置。
 *
 * easy / medium / hard —— 挖掉几个字母，再给几个干扰字母
 * challenge             —— 全部挖空，用自绘键盘把整个单词拼出来
 *                         （不用系统键盘：系统键盘会联想提示，等于泄题）
 */
export const DIFFICULTIES: Record<
  SpellingDifficulty,
  { blanks: number; distractors: number; label: string; desc: string; keyboard?: boolean }
> = {
  easy: { blanks: 1, distractors: 2, label: '简单', desc: '挖 1 个字母，给 3 个字母选' },
  medium: { blanks: 2, distractors: 2, label: '中等', desc: '挖 2 个字母，给 4 个字母选' },
  hard: { blanks: 3, distractors: 2, label: '困难', desc: '挖 3 个字母，给 5 个字母选' },
  challenge: {
    blanks: 99,
    distractors: 0,
    label: '挑战',
    desc: '全部挖空，用键盘把整个单词拼出来',
    keyboard: true,
  },
}

export const DIFFICULTY_ORDER: SpellingDifficulty[] = ['easy', 'medium', 'hard', 'challenge']

/** 自绘键盘的按键布局（QWERTY） */
export const KEYBOARD_ROWS: string[][] = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
]

/**
 * 连对里程碑的鼓励语。
 *
 * 只在跨过这些门槛时才出现 —— 每题都显示会变成噪音。
 * 英文大字顺带让他多认几个词。
 */
export const STREAK_MESSAGES: {
  at: number
  en: string
  zh: string
  emoji: string
}[] = [
  { at: 2, en: 'Good', zh: '不错', emoji: '👍' },
  { at: 3, en: 'Excellent', zh: '太棒了', emoji: '🌟' },
  { at: 4, en: 'Great', zh: '很厉害', emoji: '🔥' },
  { at: 5, en: 'Amazing', zh: '真厉害', emoji: '🎉' },
  { at: 6, en: 'Superb', zh: '超优秀', emoji: '💪' },
  { at: 7, en: 'Brilliant', zh: '聪明极了', emoji: '🧠' },
  { at: 8, en: 'Outstanding', zh: '出类拔萃', emoji: '🌈' },
  { at: 9, en: 'Incredible', zh: '难以置信', emoji: '🚀' },
  { at: 10, en: 'Perfect', zh: '完美', emoji: '💯' },
  { at: 11, en: 'Unstoppable', zh: '势不可挡', emoji: '🔥' },
]

/** 最高一级门槛 */
export const MAX_STREAK_AT = STREAK_MESSAGES[STREAK_MESSAGES.length - 1]!.at

/**
 * 取连对数对应的鼓励语；没跨过门槛就返回 null。
 * 到达最高一级后会一直返回那一档（直到答错清零）。
 */
export function streakMessage(streak: number) {
  if (streak < STREAK_MESSAGES[0]!.at) return null
  let hit = STREAK_MESSAGES[0]!
  for (const m of STREAK_MESSAGES) {
    if (streak >= m.at) hit = m
    else break
  }
  return hit
}
