import Taro from '@tarojs/taro'

import { getDeviceId, getDeviceName } from '@/store/device'
import { clearAuthSession, isAccessTokenExpiring, readAuthSession, saveAuthSession } from '@/store/auth'

import { apiLoginDemo, apiLoginWechat, isApiConfigured, refreshSession } from './api'
import { ApiAuthError, ApiForbiddenError, toErrorMessage } from './http'
import { syncProgressAfterLogin } from './progress'

const OAUTH_STATE = 'scriptkill'

export function isMockAuthMode(): boolean {
  return !isApiConfigured()
}

export function isWechatWebView(): boolean {
  if (process.env.TARO_ENV !== 'h5' || typeof navigator === 'undefined') return false
  return /MicroMessenger/i.test(navigator.userAgent)
}

/** 桌面 H5 的开发/演示登录：本地 Mock，或服务端微信 mock 驱动 */
export function isDemoLoginAvailable(): boolean {
  return isMockAuthMode() || (process.env.TARO_ENV === 'h5' && !isWechatWebView())
}

function readH5OAuthCode(): string | null {
  if (process.env.TARO_ENV !== 'h5' || typeof window === 'undefined') return null

  const fromSearch = new URLSearchParams(window.location.search).get('code')
  if (fromSearch) return fromSearch

  const hash = window.location.hash
  const queryIndex = hash.indexOf('?')
  if (queryIndex >= 0) {
    const fromHash = new URLSearchParams(hash.slice(queryIndex + 1)).get('code')
    if (fromHash) return fromHash
  }
  return null
}

function clearOAuthQuery(): void {
  if (process.env.TARO_ENV !== 'h5' || typeof window === 'undefined') return
  const { pathname, hash, search } = window.location
  const params = new URLSearchParams(search)
  params.delete('code')
  params.delete('state')
  const cleanSearch = params.toString() ? `?${params.toString()}` : ''
  const cleanHash = hash.split('?')[0]
  window.history.replaceState(null, document.title, `${pathname}${cleanSearch}${cleanHash}`)
}

/** H5 微信内公众号授权：跳转微信授权页，回跳后由 consumeOAuthCallback 换 token */
export function startWechatOAuth(): void {
  const appId = (process.env.TARO_APP_OAUTH_APPID || '').trim()
  if (!appId) {
    throw new Error('未配置公众号 AppID（TARO_APP_OAUTH_APPID），请先用游客试玩或配置后重试')
  }
  if (typeof window === 'undefined') return

  const redirectUri = window.location.origin + window.location.pathname
  const url =
    'https://open.weixin.qq.com/connect/oauth2/authorize' +
    `?appid=${appId}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    '&response_type=code&scope=snsapi_userinfo' +
    `&state=${OAUTH_STATE}#wechat_redirect`

  window.location.replace(url)
}

async function afterLogin(): Promise<void> {
  try {
    await syncProgressAfterLogin()
  } catch (error) {
    console.warn('[auth] 登录后进度同步失败', error)
  }
}

export async function signInWithWechat(): Promise<void> {
  if (process.env.TARO_ENV === 'h5') {
    if (!isWechatWebView()) {
      throw new Error('微信外无法完成登录，游客可试玩第一幕；请用微信打开本页登录')
    }
    startWechatOAuth()
    throw new Error('正在跳转微信授权…')
  }

  const result = await Taro.login()
  if (!result.code) throw new Error('微信登录失败，请稍后重试')

  const response = await apiLoginWechat({
    code: result.code,
    platform: 'miniapp',
    deviceId: getDeviceId(),
    deviceName: getDeviceName()
  })
  saveAuthSession(response)
  await afterLogin()
}

/** 开发/演示登录：H5 桌面可用；小程序仅在本地 Mock 模式可用 */
export async function signInDemo(): Promise<void> {
  if (!isDemoLoginAvailable()) throw new Error('当前环境不提供演示登录，请使用微信登录')
  const response = await apiLoginDemo()
  saveAuthSession(response)
  await afterLogin()
}

/** 处理公众号授权回跳（H5）：换 token + 同步进度，成功后清理 URL 上的 code */
export async function consumeOAuthCallback(): Promise<boolean> {
  if (!isWechatWebView()) return false
  const code = readH5OAuthCode()
  if (!code) return false

  clearOAuthQuery()
  try {
    const response = await apiLoginWechat({
      code,
      platform: 'h5',
      deviceId: getDeviceId(),
      deviceName: getDeviceName()
    })
    saveAuthSession(response)
    await afterLogin()
    return true
  } catch (error) {
    console.warn('[auth] 公众号授权换取登录态失败', error)
    throw new Error(toErrorMessage(error))
  }
}

/** 启动时续期：access token 临近过期则用 refresh token 换新 */
export async function restoreSession(): Promise<void> {
  const session = readAuthSession()
  if (!session.refreshToken) return
  if (!isApiConfigured()) return
  if (!isAccessTokenExpiring()) return

  try {
    await refreshSession()
  } catch (error) {
    // 只有刷新明确失败（401/403）才清登录态；断网保留本地会话
    if (error instanceof ApiAuthError || error instanceof ApiForbiddenError) {
      console.warn('[auth] 刷新登录态失败，转为游客', error)
      clearAuthSession()
    }
  }
}

export function signOut(): void {
  clearAuthSession()
}
