import type { GameBundle, GameSummary, QuotaInfo } from '@/content'
import { getStoredUser } from '@/store/auth'
import type { ProgressState } from '@/store/progress'
import { readStorageValue, writeStorageValue } from '@/store/storage'

const GAMES_KEY = 'scriptkill_mock_games_v1'
const PROGRESS_KEY = 'scriptkill_mock_progress_v1'
const ASK_KEY = 'scriptkill_mock_ask_v1'

export interface MockGameRecord {
  bundle: GameBundle
  owner: string
  createdDay: string
}

type MockGames = Record<string, MockGameRecord>

export function dayKey(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function secondsUntilReset(): number {
  const now = new Date()
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return Math.max(1, Math.round((tomorrow.getTime() - now.getTime()) / 1000))
}

export function createMockId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function ownerKey(): string {
  return getStoredUser()?.id ?? 'guest'
}

export function readMockGames(): MockGames {
  const raw = readStorageValue<MockGames>(GAMES_KEY)
  if (!raw || typeof raw !== 'object') return {}
  const result: MockGames = {}
  Object.keys(raw).forEach(id => {
    const record = raw[id]
    if (record && record.bundle && record.bundle.game && record.bundle.script) {
      result[id] = record
    }
  })
  return result
}

export function writeMockGames(games: MockGames): void {
  writeStorageValue(GAMES_KEY, games)
}

export function getMockGame(gameId: string): MockGameRecord | null {
  return readMockGames()[gameId] ?? null
}

export function saveMockGame(record: MockGameRecord): void {
  const games = readMockGames()
  games[record.bundle.game.id] = record
  writeMockGames(games)
}

export function listMockGames(): GameSummary[] {
  const user = getStoredUser()
  return Object.values(readMockGames())
    .filter(record => record.owner === ownerKey() || (!!user && record.owner === 'guest'))
    .map(record => record.bundle.game)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
}

export function currentQuota(): QuotaInfo {
  const user = getStoredUser()
  const today = dayKey()
  const used = Object.values(readMockGames()).filter(
    record => record.owner === ownerKey() && record.createdDay === today
  ).length
  const limit = user ? 5 : 1
  const reset = new Date()
  reset.setHours(24, 0, 0, 0)

  return {
    date: today,
    limit,
    used,
    remaining: Math.max(0, limit - used),
    resetAt: reset.toISOString(),
    scope: user ? 'user' : 'guest',
    unlimited: false
  }
}

type AskCounts = Record<string, number>

function readAskCounts(): AskCounts {
  const raw = readStorageValue<AskCounts>(ASK_KEY)
  return raw && typeof raw === 'object' ? raw : {}
}

export function getAskCount(gameId: string): number {
  return readAskCounts()[gameId] ?? 0
}

export function incrementAsk(gameId: string): number {
  const counts = readAskCounts()
  const next = (counts[gameId] ?? 0) + 1
  writeStorageValue(ASK_KEY, { ...counts, [gameId]: next })
  return next
}

export function readMockProgress(): ProgressState | null {
  return readStorageValue<ProgressState>(PROGRESS_KEY)
}

export function writeMockProgress(progress: ProgressState): void {
  writeStorageValue(PROGRESS_KEY, progress)
}
