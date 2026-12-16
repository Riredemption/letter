import { useEffect, useState } from 'react'

import type { LetterContent } from '@/content'
import { loadContent, type ContentSource } from '@/services/content'

interface ContentState {
  content: LetterContent | null
  source: ContentSource | null
}

/** 页面统一通过该 hook 取内容：远端优先、本地兜底，进程内缓存 */
export function useLetterContent(): ContentState {
  const [state, setState] = useState<ContentState>({ content: null, source: null })

  useEffect(() => {
    let active = true
    void loadContent().then(result => {
      if (active) setState(result)
    })
    return () => {
      active = false
    }
  }, [])

  return state
}
