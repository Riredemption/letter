import { isLetterContent, letterContent, type LetterContent } from '@/content'

import { isApiConfigured, request } from './http'

export type ContentSource = 'remote' | 'local'

export interface LoadedContent {
  content: LetterContent
  source: ContentSource
}

let cached: LoadedContent | null = null
let inflight: Promise<LoadedContent> | null = null

/**
 * 内容读取：优先 GET /api/content，失败或结构不合法时回退到本地配置。
 * 结果在进程内缓存，页面间切换不会重复请求。
 */
export function loadContent(): Promise<LoadedContent> {
  if (cached) return Promise.resolve(cached)
  if (!inflight) {
    inflight = fetchContent().finally(() => {
      inflight = null
    })
  }
  return inflight
}

async function fetchContent(): Promise<LoadedContent> {
  if (isApiConfigured()) {
    try {
      const remote = await request<unknown>('/api/content')
      if (isLetterContent(remote)) {
        cached = { content: remote, source: 'remote' }
        return cached
      }
      console.warn('[content] /api/content 返回结构不合法，已回退本地配置')
    } catch (error) {
      console.warn('[content] /api/content 拉取失败，已回退本地配置', error)
    }
  }

  cached = { content: letterContent, source: 'local' }
  return cached
}
