import { useDidShow } from '@tarojs/taro'
import { useCallback, useEffect, useState } from 'react'

import type { QuotaInfo } from '@/content'
import { apiFetchQuota, isApiConfigured } from '@/services/api'
import { ApiAuthError } from '@/services/http'
import { guestQuotaFallback } from '@/services/progress'
import { getStoredUser } from '@/store/auth'

/**
 * 每日额度：
 * - 已登录：GET /api/quota，使用服务端 scope/limit/used/remaining/unlimited；
 * - 游客：服务端额度接口要求 Bearer，这里按本机试玩局数展示游客额度；
 * - Mock / 断网：回退本地 Mock 额度。
 */
export function useQuota() {
  const [quota, setQuota] = useState<QuotaInfo | null>(null)
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    const user = getStoredUser()
    if (isApiConfigured() && !user) {
      setQuota({ ...guestQuotaFallback(), unlimited: false })
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      setQuota(await apiFetchQuota())
    } catch (error) {
      console.warn('[quota] 额度加载失败', error)
      if (error instanceof ApiAuthError || !user) {
        setQuota({ ...guestQuotaFallback(), unlimited: false })
      } else {
        setQuota(null)
      }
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
