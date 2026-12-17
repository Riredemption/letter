import {
  buildReview,
  createCustomSeed,
  createGameBundle,
  findSeed,
  findTheme,
  themePresets,
  type AskResponse,
  type AuthResponse,
  type FinishResponse,
  type GameBundle,
  type GameSummary,
  type QuotaInfo,
  type ScriptPack,
  type ThemePreset,
  type UserProfile
} from '@/content'
import { getStoredUser } from '@/store/auth'
import type { ProgressState } from '@/store/progress'

import { ApiAuthError, ApiError, ApiForbiddenError, ApiRateLimitError } from './http'
import {
  createMockId,
  currentQuota,
  dayKey,
  getAskCount,
  getMockGame,
  incrementAsk,
  listMockGames,
  ownerKey,
  readMockProgress,
  saveMockGame,
  secondsUntilReset,
  writeMockProgress
} from './mockStore'

export interface WechatLoginPayload {
  code: string
  platform: 'weapp' | 'h5'
}

export interface CreateGamePayload {
  theme: string
  themeId?: string
  style: string
}

export interface AskPayload {
  question: string
  /** 1-5，当前幕 */
  act: number
}

export interface FinishPayload {
  accusedId: string
  clueIds: string[]
  asked: number
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms)
  })
}

function requireUser(): UserProfile {
  const user = getStoredUser()
  if (!user) throw new ApiAuthError('请先登录后再继续')
  return user
}

function buildMockAuthResponse(user: UserProfile): AuthResponse {
  const stamp = Date.now()
  return {
    user,
    accessToken: `mock-access-${stamp}`,
    refreshToken: `mock-refresh-${stamp}`,
    expiresIn: 7 * 24 * 60 * 60
  }
}

export async function login(payload: WechatLoginPayload): Promise<AuthResponse> {
  await sleep(200)
  if (!payload.code || typeof payload.code !== 'string') {
    throw new ApiError('缺少微信授权码', 400)
  }

  return buildMockAuthResponse({
    id: 'mock-detective',
    nickname: '试用侦探',
    provider: 'mock',
    role: 'user',
    createdAt: new Date().toISOString()
  })
}

export async function refreshToken(refreshTokenValue: string): Promise<AuthResponse> {
  await sleep(120)
  if (!refreshTokenValue) throw new ApiAuthError('缺少刷新令牌')
  const user = getStoredUser()
  if (!user) throw new ApiAuthError('登录状态已失效，请重新登录')
  return buildMockAuthResponse(user)
}

export async function getMe(): Promise<UserProfile> {
  return requireUser()
}

export async function getThemes(): Promise<ThemePreset[]> {
  return themePresets.map(theme => ({ ...theme, tags: [...theme.tags] }))
}

export async function createGame(payload: CreateGamePayload): Promise<GameBundle> {
  await sleep(260)

  const preset = findTheme(payload.themeId)
  const themeTitle = (preset?.title ?? payload.theme ?? '').trim()
  if (!themeTitle) throw new ApiError('请选择一个题材或输入自定义题材', 400)

  const quota = currentQuota()
  if (quota.remaining <= 0) {
    throw new ApiRateLimitError('今日剧本额度已用完，明天再来', secondsUntilReset())
  }

  const seed = findSeed(preset?.id, themeTitle) ?? createCustomSeed(themeTitle)
  const style = (payload.style || '本格推理').trim()
  const bundle = createGameBundle(seed, style, createMockId('game'))

  saveMockGame({ bundle, owner: ownerKey(), createdDay: dayKey() })
  return bundle
}

export async function getGame(gameId: string): Promise<GameBundle> {
  const record = getMockGame(gameId)
  if (!record) throw new ApiError('剧本不存在或已被清理', 404)
  return record.bundle
}

export async function getGames(): Promise<GameSummary[]> {
  requireUser()
  return listMockGames()
}

export async function getQuota(): Promise<QuotaInfo> {
  return currentQuota()
}

export async function ask(gameId: string, payload: AskPayload): Promise<AskResponse> {
  const record = getMockGame(gameId)
  if (!record) throw new ApiError('对局不存在', 404)

  const question = payload.question.trim()
  if (!question) throw new ApiError('请输入问题', 400)

  const user = getStoredUser()
  if (!user && payload.act > 1) {
    throw new ApiForbiddenError('游客仅可试玩第一幕，登录后可继续提问')
  }
  if (record.bundle.game.status === 'finished') {
    throw new ApiForbiddenError('对局已结束，请到复盘页查看真相')
  }

  const limit = user ? 20 : 3
  const used = getAskCount(gameId)
  if (used >= limit) {
    throw new ApiRateLimitError('本局提问次数已用完', secondsUntilReset())
  }

  incrementAsk(gameId)
  await sleep(280)

  return {
    answer: answerQuestion(record.bundle.script, question, payload.act),
    remaining: Math.max(0, limit - used - 1)
  }
}

function answerQuestion(script: ScriptPack, question: string, act: number): string {
  const culprit = script.characters.find(character => character.id === script.truth.culpritId)
  const currentAct = Math.max(1, Math.min(5, act))

  if (/谁|凶手|真凶|指认/.test(question)) {
    if (currentAct >= 4) {
      return `所有证据都在往同一个人身上收拢：${culprit?.name ?? '还有人'}。但先别急着下结论，把关键线索和时间线再对一遍。`
    }
    return '现在下结论还太早。先把现场搜完，再对照每个人对那几分钟的说法。'
  }

  if (/动机|为什么|为何/.test(question)) {
    if (currentAct >= 3) return `动机藏在死者与他们的旧账里：${script.truth.motive}`
    return '动机还埋在证词里。试着追问每个人与死者的金钱、感情或旧怨。'
  }

  if (/手法|怎么|如何|杀死|作案|密室/.test(question)) {
    if (currentAct >= 3) return `目前的线索更支持这样的作案方式：${script.truth.method}`
    return '别先想复杂的手法。先确认死亡时间、现场出入口，以及谁有机会单独行动。'
  }

  if (/时间|几点|不在场|几分钟|七分钟/.test(question)) {
    return '把每个人的说法按时间排开，特别留意那些“恰好”对不上的几分钟。矛盾往往就藏在里面。'
  }

  const character = script.characters.find(item => question.includes(item.name))
  if (character) {
    return `${character.name}，${character.identity}。${character.publicProfile} 你可以继续追问 TA 与死者的关系。`
  }

  const clue = script.clues.find(item => question.includes(item.title.slice(0, 2)))
  if (clue) {
    return `关于「${clue.title}」：${clue.detail}`
  }

  const narration = script.acts[currentAct - 1]?.narration ?? ''
  return `${narration} 如果你想缩小范围，可以问我某个人、某件线索，或者“谁最可疑”。`
}

export async function finishGame(gameId: string, payload: FinishPayload): Promise<FinishResponse> {
  requireUser()
  const record = getMockGame(gameId)
  if (!record) throw new ApiError('对局不存在', 404)
  if (!payload.accusedId) throw new ApiError('请选择你要指认的人', 400)

  const review = buildReview(record.bundle.script, {
    accusedId: payload.accusedId,
    clues: Array.isArray(payload.clueIds) ? payload.clueIds : [],
    asked: typeof payload.asked === 'number' ? payload.asked : 0,
    actIndex: 4
  })

  const game: GameSummary = {
    ...record.bundle.game,
    status: 'finished',
    finishedAt: new Date().toISOString(),
    score: review.score,
    correct: review.correct,
    actReached: 5
  }

  saveMockGame({ ...record, bundle: { ...record.bundle, game } })
  return { game, review }
}

export async function getProgress(): Promise<ProgressState | null> {
  requireUser()
  return readMockProgress()
}

export async function saveProgress(progress: ProgressState): Promise<ProgressState> {
  requireUser()
  writeMockProgress(progress)
  return progress
}
