import { Text, View } from '@tarojs/components'

import PaperCard from '../PaperCard'
import AppButton from '../AppButton'

import './index.scss'

interface LoginGateProps {
  visible: boolean
  busy: boolean
  error: string
  mockMode: boolean
  demoLogin?: boolean
  onLogin: () => void
  onClose: () => void
}

/** 游客推进到第二幕时的登录门槛 */
export default function LoginGate({
  visible,
  busy,
  error,
  mockMode,
  demoLogin = false,
  onLogin,
  onClose
}: LoginGateProps) {
  if (!visible) return null

  const demo = mockMode || demoLogin
  const loginLabel = mockMode ? '离线体验登录（Mock）' : demo ? '开发演示登录' : '微信登录'

  return (
    <View className='login-gate'>
      <PaperCard className='login-gate__card'>
        <Text className='login-gate__eyebrow'>第二幕起需要登录</Text>
        <Text className='login-gate__title'>把故事读完</Text>
        <Text className='login-gate__desc'>
          游客可以完整试玩第一幕。登录后会同步本机进度，解锁后续四幕、每日额度与对局记录。
        </Text>
        {demo ? (
          <Text className='login-gate__hint'>
            {mockMode ? '当前为本地 Mock 模式，可直接使用体验账号登录。' : '演示登录使用服务端微信 Mock 驱动。'}
          </Text>
        ) : null}
        {error ? <Text className='login-gate__error'>{error}</Text> : null}

        <AppButton className='login-gate__login' onClick={onLogin} disabled={busy}>
          {busy ? '正在登录…' : loginLabel}
        </AppButton>
        <AppButton className='login-gate__close' variant='ghost' size='compact' onClick={onClose}>
          继续留在第一幕
        </AppButton>
      </PaperCard>
    </View>
  )
}
