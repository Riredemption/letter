import { themePresets, type GameBundle, type GameRecord, type ThemePreset } from '@/content'
import { readProgress, toLocalRecords } from '@/store/progress'
import { readStorageValue, writeStorageValue } from '@/store/storage'

import { apiCreateGame, apiFetchGame, apiFetchGames, apiFetchThemes } from './api'
import type { CreateGamePayload } from './api'

const PACK_CACHE_KEY = 'scriptkill_pack_cache_v1'
const THEME_CACHE_KEY = 'scriptkill_themes_cache_v1'
const MAX_CACHED_GAMES = 6

interface PackCacheEntry {
  bundle: GameBundle
  cachedAt: number
}

type PackCache = Record<string, PackCacheEntry>

export type DataSource = 'remote' | 'cache' | 'local'

function readPackCache(): PackCache {
  const raw = readStorageValue<PackCache>(PACK_CACHE_KEY)
  return raw && typeof raw === 'object' ? raw : {}
}

export function cacheGameBundle(bundle: GameBundle): void {
  const cache = readPackCache()
  cache[bundle.game.id] = { bundle, cachedAt: Date.now() }

  const trimmed = Object.keys(cache)
    .sort((a, b) => cache[b].cachedAt - cache[a].cachedAt)
    .slice(0, MAX_CACHED_GAMES)
    .reduce<PackCache>((result, key) => {
      result[key] = cache[key]
      return result
    }, {})

  writeStorageValue(PACK_CACHE_KEY, trimmed)
}

export function readCachedGame(gameId: string): GameBundle | null {
  const entry = readPackCache()[gameId]
  return entry?.bundle ?? null
}

export function cacheThemes(themes: ThemePreset[]): void {
  writeStorageValue(THEME_CACHE_KEY, themes)
}

export function readCachedThemes(): ThemePreset[] | null {
  const themes = readStorageValue<ThemePreset[]>(THEME_CACHE_KEY)
  return Array.isArray(themes) && themes.length > 0 ? themes : null
}

/** 题材列表：远端失败时依次回退缓存、内置预设 */
export async function loadThemes(): Promise<{ themes: ThemePreset[]; source: DataSource }> {
  try {
    const themes = await apiFetchThemes()
    if (Array.isArray(themes) && themes.length > 0) {
      cacheThemes(themes)
      return { themes, source: 'remote' }
    }
  } catch (error) {
    console.warn('[themes] 远端题材加载失败', error)
  }

  const cached = readCachedThemes()
  if (cached) return { themes: cached, source: 'cache' }
  return { themes: themePresets, source: 'local' }
}

export async function createNewGame(payload: CreateGamePayload): Promise<GameBundle> {
  const bundle = await apiCreateGame(payload)
  cacheGameBundle(bundle)
  return bundle
}

/** 剧本包：缓存优先（剧本内容不可变），未命中再请求远端；断网也能继续推理 */
export async function loadGameBundle(gameId: string): Promise<{ bundle: GameBundle; source: DataSource }> {
  const cached = readCachedGame(gameId)
  if (cached) return { bundle: cached, source: 'cache' }

  try {
    const bundle = await apiFetchGame(gameId)
    cacheGameBundle(bundle)
    return { bundle, source: 'remote' }
  } catch (error) {
    console.warn('[game] 远端不可用且没有本地缓存', error)
    throw error
  }
}

/** 对局记录：远端失败时退回本地进度生成的记录 */
export async function loadGameRecords(): Promise<{ records: GameRecord[]; source: DataSource }> {
  try {
    const records = await apiFetchGames()
    return { records, source: 'remote' }
  } catch (error) {
    console.warn('[games] 对局记录加载失败，使用本地进度', error)
    return { records: toLocalRecords(readProgress()), source: 'local' }
  }
}
