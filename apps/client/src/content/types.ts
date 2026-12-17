/** 题材预设：供题材选择页展示 */
export interface ThemePreset {
  id: string
  title: string
  tagline: string
  description: string
  tags: string[]
  difficulty: '轻松' | '进阶' | '烧脑'
  players: string
  duration: string
  /** 卡片视觉基调，映射到主题 token */
  accent: 'ink' | 'lunar' | 'neon' | 'custom'
}

export interface CharacterCard {
  id: string
  name: string
  identity: string
  age: string
  publicProfile: string
}

export interface Clue {
  id: string
  title: string
  detail: string
  source: string
}

export interface SearchSpot {
  id: string
  name: string
  description: string
  clueId: string
}

export interface Testimony {
  id: string
  speaker: string
  publicLine: string
  followUp: string
}

export type ActKind = 'opening' | 'investigation' | 'discussion' | 'accusation'

export interface Act {
  id: number
  /** 0 基下标，对应五幕 */
  index: number
  kind: ActKind
  title: string
  scene: string
  narration: string
  objectives: string[]
  spots?: SearchSpot[]
  testimonies?: Testimony[]
  discussionPrompt?: string
  suspicionPrompt?: string
}

export interface ScriptTruth {
  culpritId: string
  motive: string
  method: string
  review: string
  keyClues: string[]
}

export interface ScriptPack {
  seedId: string
  themeId: string
  themeTitle: string
  title: string
  logline: string
  background: string
  victim: string
  victimProfile: string
  style: string
  characters: CharacterCard[]
  acts: Act[]
  clues: Clue[]
  truth: ScriptTruth
  createdAt: string
}

export interface GameSummary {
  id: string
  title: string
  themeTitle: string
  style: string
  status: 'playing' | 'finished'
  createdAt: string
  finishedAt?: string
  score?: number
  correct?: boolean
  /** 已抵达第几幕（1-5） */
  actReached: number
}

export interface GameBundle {
  game: GameSummary
  script: ScriptPack
}

export interface GameRecord extends GameSummary {}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  act: number
}

export interface AskResponse {
  answer: string
  remaining: number
}

export interface QuotaInfo {
  date: string
  limit: number
  used: number
  remaining: number
  resetAt: string
  scope: 'guest' | 'user'
}

export interface UserProfile {
  id: string
  nickname: string
  avatarUrl?: string
  provider: 'wechat' | 'mock'
  role: 'user' | 'admin'
  createdAt?: string
}

export interface AuthResponse {
  user: UserProfile
  accessToken: string
  refreshToken: string
  expiresIn: number
}

export interface ReviewResult {
  correct: boolean
  score: number
  accusedId: string
  accusedName: string
  culprit: CharacterCard
  truth: ScriptTruth
  stats: {
    clues: number
    asked: number
    acts: number
  }
}

export interface FinishResponse {
  game: GameSummary
  review: ReviewResult
}
