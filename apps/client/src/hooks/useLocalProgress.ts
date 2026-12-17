import { useDidShow } from '@tarojs/taro'
import { useCallback, useState } from 'react'

import { readProgress, type ProgressState } from '@/store/progress'

/** 本地进度快照：页面回到前台时重新读取，避免从子页返回后数据陈旧 */
export function useLocalProgress() {
  const [progress, setProgress] = useState<ProgressState>(readProgress)

  const reload = useCallback(() => {
    setProgress(readProgress())
  }, [])

  useDidShow(reload)

  return { progress, reload }
}
