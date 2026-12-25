import type { ChatMessage, GameBundle, GameRecord, ReviewResult } from '@/content'

import { readStorageValue, writeStorageValue } from './storage'

export const PROGRESS_STORAGE_KEY = 'scriptkill_progress_v1'
export const PROGRESS_VERSION = 1

export interface GameProgress {
  gameId: string
  themeTitle: string
  title: string
  /** 0 基：0 第一幕 … 4 第五幕 */
  actIndex: number
  status: 'playing' | 'finished'
  clues: string[]
  searched: string[]
  pressed: string[]
  accused?: string
  score?: number
  correct?: boolean
  /** 服务端复盘结果，跨刷新/跨端下也能直接展示 */
  review?: ReviewResult
  asked: number
  messages: ChatMessage[]
  updatedAt: string
}

export interface ProgressState {
  version: number
  updatedAt: string
  lastGameId: string | null
  games: Record<string, GameProgress>
}

function nowIso(): string {
  return new Date().toISOString()
}

function clampIndex(value: number): number {
  return Math.max(0, Math.min(4, Math.round(value)))
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function normalizeMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is ChatMessage => {
      if (!item || typeof item !== 'object') return false
      const message = item as Partial<ChatMessage>
      return (
        typeof message.id === 'string' &&
        (message.role === 'user' || message.role === 'assistant') &&
        typeof message.content === 'string'
      )
    })
    .map(message => ({
      ...message,
      createdAt: typeof message.createdAt === 'string' ? message.createdAt : nowIso(),
      act: typeof message.act === 'number' ? clampIndex(message.act) : 0
    }))
    .slice(-40)
}

function normalizeGame(raw: unknown): GameProgress | null {
  if (!raw || typeof raw !== 'object') return null
  const game = raw as Partial<GameProgress>
  if (typeof game.gameId !== 'string' || !game.gameId) return null
  if (typeof game.title !== 'string' || typeof game.themeTitle !== 'string') return null

  return {
    gameId: game.gameId,
    themeTitle: game.themeTitle,
    title: game.title,
    actIndex: typeof game.actIndex === 'number' ? clampIndex(game.actIndex) : 0,
    status: game.status === 'finished' ? 'finished' : 'playing',
    clues: stringArray(game.clues),
    searched: stringArray(game.searched),
    pressed: stringArray(game.pressed),
    accused: typeof game.accused === 'string' ? game.accused : undefined,
    score: typeof game.score === 'number' ? game.score : undefined,
    correct: typeof game.correct === 'boolean' ? game.correct : undefined,
    review:
      game.review && typeof game.review === 'object' && typeof game.review.score === 'number'
        ? game.review
        : undefined,
    asked: typeof game.asked === 'number' ? Math.max(0, Math.round(game.asked)) : 0,
    messages: normalizeMessages(game.messages),
    updatedAt: typeof game.updatedAt === 'string' ? game.updatedAt : nowIso()
  }
}

export function createEmptyProgress(): ProgressState {
  return { version: PROGRESS_VERSION, updatedAt: nowIso(), lastGameId: null, games: {} }
}

export function normalizeProgress(raw: unknown): ProgressState {
  if (!raw || typeof raw !== 'object') return createEmptyProgress()
  const record = raw as Partial<ProgressState>
  const games: Record<string, GameProgress> = {}

  if (record.games && typeof record.games === 'object') {
    Object.keys(record.games).forEach(key => {
      const game = normalizeGame((record.games as Record<string, unknown>)[key])
      if (game) games[game.gameId] = game
    })
  }

  const lastGameId =
    typeof record.lastGameId === 'string' && games[record.lastGameId] ? record.lastGameId : Object.keys(games)[0] ?? null

  return {
    version: PROGRESS_VERSION,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : nowIso(),
    lastGameId,
    games
  }
}

export function readProgress(): ProgressState {
  return normalizeProgress(readStorageValue<unknown>(PROGRESS_STORAGE_KEY))
}

export function writeProgress(state: ProgressState): ProgressState {
  const next: ProgressState = {
    version: PROGRESS_VERSION,
    updatedAt: nowIso(),
    lastGameId: state.lastGameId,
    games: state.games
  }
  writeStorageValue(PROGRESS_STORAGE_KEY, next)
  return next
}

export function createGameProgress(bundle: GameBundle): GameProgress {
  return {
    gameId: bundle.game.id,
    themeTitle: bundle.script.themeTitle,
    title: bundle.script.title,
    actIndex: 0,
    status: 'playing',
    clues: [],
    searched: [],
    pressed: [],
    asked: 0,
    messages: [],
    updatedAt: nowIso()
  }
}

export function getGameProgress(gameId: string): GameProgress | null {
  return readProgress().games[gameId] ?? null
}

export function saveGameProgress(game: GameProgress): ProgressState {
  const current = readProgress()
  const stamped: GameProgress = { ...game, updatedAt: nowIso() }
  return writeProgress({
    ...current,
    lastGameId: stamped.gameId,
    games: { ...current.games, [stamped.gameId]: stamped }
  })
}

export function getOrCreateGameProgress(bundle: GameBundle): GameProgress {
  return getGameProgress(bundle.game.id) ?? (() => {
    const created = createGameProgress(bundle)
    saveGameProgress(created)
    return created
  })()
}

export function mergeProgress(localRaw: unknown, remoteRaw: unknown): ProgressState {
  const local = normalizeProgress(localRaw)
  const remote = normalizeProgress(remoteRaw)
  const games: Record<string, GameProgress> = { ...local.games }

  Object.keys(remote.games).forEach(gameId => {
    const remoteGame = remote.games[gameId]
    const localGame = games[gameId]
    const remoteTime = Date.parse(remoteGame.updatedAt)
    const localTime = localGame ? Date.parse(localGame.updatedAt) : Number.NEGATIVE_INFINITY

    if (!localGame || !Number.isFinite(localTime) || remoteTime > localTime) {
      games[gameId] = remoteGame
    }
  })

  const preferredLast = local.lastGameId ?? remote.lastGameId
  const lastGameId = preferredLast && games[preferredLast] ? preferredLast : Object.keys(games)[0] ?? null

  return { version: PROGRESS_VERSION, updatedAt: nowIso(), lastGameId, games }
}

export function getLastPlayable(progress: ProgressState): GameProgress | null {
  if (progress.lastGameId) {
    const game = progress.games[progress.lastGameId]
    if (game && game.status === 'playing') return game
  }
  const playing = Object.values(progress.games)
    .filter(game => game.status === 'playing')
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  return playing[0] ?? null
}

/** 断网 / 未登录时的对局记录兜底，数据来自本地进度 */
export function toLocalRecords(progress: ProgressState): GameRecord[] {
  return Object.values(progress.games)
    .map(game => ({
      id: game.gameId,
      title: game.title,
      themeTitle: game.themeTitle,
      style: '',
      status: game.status,
      createdAt: game.updatedAt,
      finishedAt: game.status === 'finished' ? game.updatedAt : undefined,
      score: game.score,
      correct: game.correct,
      actReached: game.actIndex + 1
    }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
}
