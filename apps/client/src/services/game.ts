import { themePresets, type GameBundle, type GameRecord, type ThemePreset } from '@/content'
import { readProgress, toLocalRecords } from '@/store/progress'
import { readStorageValue, writeStorageValue } from '@/store/storage'

import { apiCreateGame, apiFetchGame, apiFetchGames, apiFetchThemes, isApiConfigured } from './api'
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
  if (!isApiConfigured()) {
    return { themes: themePresets, source: 'local' }
  }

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

/** 剧本包：默认缓存优先（剧本内容不可变）；result 等需要复盘的页面可强制拉远端 */
export async function loadGameBundle(
  gameId: string,
  options: { preferRemote?: boolean } = {}
): Promise<{ bundle: GameBundle; source: DataSource }> {
  const cached = readCachedGame(gameId)
  if (cached && !options.preferRemote) return { bundle: cached, source: 'cache' }

  try {
    const bundle = await apiFetchGame(gameId)
    cacheGameBundle(bundle)
    return { bundle, source: 'remote' }
  } catch (error) {
    if (cached) {
      console.warn('[game] 远端剧本不可用，回退本地缓存', error)
      return { bundle: cached, source: 'cache' }
    }
    console.warn('[game] 远端不可用且没有本地缓存', error)
    throw error
  }
}

/** 对局记录：服务端 {items} 由 api 层取数组；失败时退回本地进度 */
export async function loadGameRecords(): Promise<{ records: GameRecord[]; source: DataSource }> {
  if (!isApiConfigured()) {
    return { records: toLocalRecords(readProgress()), source: 'local' }
  }
  try {
    const records = await apiFetchGames()
    return { records: Array.isArray(records) ? records : [], source: 'remote' }
  } catch (error) {
    console.warn('[games] 对局记录加载失败，使用本地进度', error)
    return { records: toLocalRecords(readProgress()), source: 'local' }
  }
}
