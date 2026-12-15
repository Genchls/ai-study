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
