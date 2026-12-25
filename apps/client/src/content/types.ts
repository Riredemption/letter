/** 题材预设：remote 来自 GET /api/themes，local 仅用于 Mock / 离线 */
export interface ThemePreset {
  id: string
  name: string
  /** 展示名，等于 name；保留 title 兼容现有页面 */
  title: string
  description: string
  /** 服务端该题材可选风格；创建对局时 style 必须命中 */
  styles: string[]
  tagline: string
  tags: string[]
  difficulty: '轻松' | '进阶' | '烧脑'
  players: string
  duration: string
  /** 卡片视觉基调，映射到主题 token */
  accent: 'ink' | 'lunar' | 'neon' | 'custom'
  source?: 'remote' | 'local'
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
  isKey?: boolean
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
  /** 服务端下发的公开剧本不含真相；Mock 剧本才有 */
  truth?: ScriptTruth
  createdAt: string
}

export interface GameSummary {
  id: string
  title: string
  themeId?: string
  themeTitle: string
  style: string
  status: 'playing' | 'finished'
  createdAt: string
  finishedAt?: string
  score?: number
  correct?: boolean
  /** 已抵达第几幕（1-5）；服务端列表不返回，由本地进度补 */
  actReached: number
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  act: number
}

export interface GameBundle {
  game: GameSummary
  script: ScriptPack
  /** 服务端对局详情在结束后返回的复盘 */
  review?: ReviewResult
  /** 服务端对局详情里的历史问答 */
  messages?: ChatMessage[]
}

export interface GameRecord extends GameSummary {}

export interface AskResponse {
  answer: string
  remaining: number
  actId?: number
  askCount?: number
}

export interface QuotaInfo {
  date: string
  limit: number
  used: number
  remaining: number
  resetAt: string
  scope: 'guest' | 'user'
  unlimited?: boolean
}

export interface UserProfile {
  id: string
  nickname: string
  avatarUrl?: string
  provider: 'wechat' | 'mock'
  role: 'user' | 'admin'
  status?: string
  openidMasked?: string
  createdAt?: string
}

/** 服务端登录/刷新响应（字段可能随 envelope 解包后直接传入） */
export interface AuthResponse {
  user: UserProfile
  accessToken: string
  refreshToken: string
  tokenType?: string
  /** 服务端 ISO 时间 */
  accessExpiresAt?: string
  refreshExpiresAt?: string
  /** Mock 兼容字段 */
  expiresIn?: number
  isNewUser?: boolean
  session?: { id: string; deviceId: string; platform: string }
  progress?: { merged: boolean; revision: number }
}

export interface ReviewResult {
  correct: boolean
  score: number
  accusedId: string
  accusedName: string
  culprit: CharacterCard
  truth: ScriptTruth
  keyClues?: Clue[]
  summary?: string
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

/** 登录：小程序 platform 固定 miniapp，H5 固定 h5 */
export interface WechatLoginPayload {
  code: string
  platform: 'miniapp' | 'h5'
  deviceId?: string
  deviceName?: string
  nickname?: string
  avatarUrl?: string
}

/** 开局：theme 为服务端题材 id（Mock 下也用本地题材 id） */
export interface CreateGamePayload {
  theme: string
  style: string
  themeId?: string
}

export interface AskPayload {
  question: string
  /** 服务端字段 actId，1-5 */
  actId: number
}

export interface FinishPayload {
  culpritId: string
  reasoning?: string
}
