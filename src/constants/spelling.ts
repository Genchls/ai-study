import type { SpellingDifficulty } from '@/types'

/**
 * 拼写挑战的难度配置。
 *
 * blanks      —— 挖掉几个字母
 * distractors —— 给几个干扰字母（答案字母本身也各占一块砖）
 */
export const DIFFICULTIES: Record<
  SpellingDifficulty,
  { blanks: number; distractors: number; label: string; desc: string }
> = {
  easy: { blanks: 1, distractors: 2, label: '简单', desc: '挖 1 个字母，给 3 个字母选' },
  medium: { blanks: 2, distractors: 2, label: '中等', desc: '挖 2 个字母，给 4 个字母选' },
  hard: { blanks: 3, distractors: 2, label: '困难', desc: '挖 3 个字母，给 5 个字母选' },
}

export const DIFFICULTY_ORDER: SpellingDifficulty[] = ['easy', 'medium', 'hard']
