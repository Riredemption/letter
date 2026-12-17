import { useDidShow } from '@tarojs/taro'
import { useCallback, useEffect, useState } from 'react'

import type { QuotaInfo } from '@/content'
import { apiFetchQuota } from '@/services/api'

/** 每日额度：每次回到页面都刷新，创建对局后由页面主动 refresh */
export function useQuota() {
  const [quota, setQuota] = useState<QuotaInfo | null>(null)
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setQuota(await apiFetchQuota())
    } catch (error) {
      console.warn('[quota] 额度加载失败', error)
      setQuota(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useDidShow(() => {
    void refresh()
  })

  return { quota, loading, refresh }
}
