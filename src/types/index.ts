/** 词条。字段用短名，因为词库 JSON 会被整体打进 PWA 缓存，体积敏感。 */
export interface LexiconWord {
  /** 单词 */
  w: string
  /** 音标 */
  p?: string
  /** 中文释义 */
  t?: string
  /** 词频排名，数字越小越常见 */
  f?: number
  /** 柯林斯星级 0-5 */
  c?: number
}

/** 一套词库 */
export interface Lexicon {
  id: string
  name: string
  desc?: string
  /** 内置词库为 true，自定义导入为 false */
  builtin?: boolean
  words: LexiconWord[]
}

/** 词库清单条目（不含词条正文，用于快速渲染列表） */
export interface LexiconMeta {
  id: string
  name: string
  desc?: string
  count: number
  builtin: boolean
}

/** 中文释义的显示策略 */
export type ChineseMode = 'always' | 'tap' | 'hidden'

/** 拼写挑战的难度 */
export type SpellingDifficulty = 'easy' | 'medium' | 'hard' | 'challenge'

/** 单个词的学习记录 */
export interface WordProgress {
  /** 出现过几次 */
  seen: number
  /** 拼写答对次数 */
  correct: number
  /** 拼写答错次数 */
  wrong: number
  /** 最近一次时间戳 */
  lastAt: number
}

/** 词库 id -> { 单词: 记录 } */
export type ProgressMap = Record<string, Record<string, WordProgress>>
