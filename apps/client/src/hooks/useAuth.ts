import { useDidShow } from '@tarojs/taro'
import { useCallback, useEffect, useState } from 'react'

import {
  consumeOAuthCallback,
  isDemoLoginAvailable,
  isMockAuthMode,
  restoreSession,
  signInDemo,
  signInWithWechat,
  signOut
} from '@/services/auth'
import { toErrorMessage } from '@/services/http'
import { readAuthSession } from '@/store/auth'

export interface UseAuthResult {
  user: ReturnType<typeof readAuthSession>['user']
  isLoggedIn: boolean
  isGuest: boolean
  isMockMode: boolean
  canDemoLogin: boolean
  busy: boolean
  error: string
  login: () => Promise<void>
  loginDemo: () => Promise<void>
  logout: () => void
  reload: () => void
  clearError: () => void
}

/** 登录态 hook：页面挂载时处理授权回跳与 token 续期，回到前台时重新读取 */
export function useAuth(): UseAuthResult {
  const [session, setSession] = useState(readAuthSession)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const reload = useCallback(() => setSession(readAuthSession()), [])
  const clearError = useCallback(() => setError(''), [])

  useDidShow(reload)

  useEffect(() => {
    let active = true

    const bootstrap = async () => {
      try {
        await consumeOAuthCallback()
        await restoreSession()
      } catch (err) {
        if (active) setError(toErrorMessage(err))
      }
      if (active) reload()
    }

    void bootstrap()
    return () => {
      active = false
    }
  }, [reload])

  const login = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      await signInWithWechat()
      setSession(readAuthSession())
    } catch (err) {
      setError(toErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }, [])

  const loginDemo = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      await signInDemo()
      setSession(readAuthSession())
    } catch (err) {
      setError(toErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }, [])

  const logout = useCallback(() => {
    signOut()
    setSession(readAuthSession())
    setError('')
  }, [])

  return {
    user: session.user,
    isLoggedIn: Boolean(session.user),
    isGuest: !session.user,
    isMockMode: isMockAuthMode(),
    canDemoLogin: isDemoLoginAvailable(),
    busy,
    error,
    login,
    loginDemo,
    logout,
    reload,
    clearError
  }
}
