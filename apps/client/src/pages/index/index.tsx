import { Text, View } from '@tarojs/components'
import { useEffect } from 'react'

import AppButton from '@/components/AppButton'
import PaperCard from '@/components/PaperCard'
import QuotaBadge from '@/components/QuotaBadge'
import ScreenShell from '@/components/ScreenShell'
import Tag from '@/components/Tag'
import { useAuth } from '@/hooks/useAuth'
import { useLocalProgress } from '@/hooks/useLocalProgress'
import { useQuota } from '@/hooks/useQuota'
import { getLastPlayable } from '@/store/progress'
import { pushScreen } from '@/utils/navigation'
import { routes } from '@/utils/routes'

import './index.scss'

export default function HomePage() {
  const auth = useAuth()
  const { quota, loading: quotaLoading, refresh: refreshQuota } = useQuota()
  const { progress } = useLocalProgress()

  const lastGame = getLastPlayable(progress)
  const finishedCount = Object.values(progress.games).filter(game => game.status === 'finished').length
  const initial = (auth.user?.nickname ?? '游').slice(0, 1)

  useEffect(() => {
    void refreshQuota()
  }, [auth.user?.id, refreshQuota])

  const handleLogin = () => {
    if (auth.canDemoLogin) {
      void auth.loginDemo()
      return
    }
    void auth.login()
  }

  const loginLabel = auth.isMockMode
    ? '离线体验登录（Mock）'
    : auth.canDemoLogin
      ? '开发演示登录'
      : '微信登录'

  return (
    <ScreenShell align='top' className='home-page'>
      <View className='home-page__hero'>
        <Text className='home-page__eyebrow'>MIST THEATER · AI 剧本杀</Text>
        <Text className='home-page__title'>今夜，你来断案</Text>
        <Text className='home-page__tagline'>AI 生成剧本 · 五幕搜证 · 一场只属于你的推理夜</Text>
      </View>

      <PaperCard tone='night' className='home-page__account'>
        <View className='home-page__account-row'>
          <View className='home-page__avatar'>
            <Text className='home-page__avatar-text'>{initial}</Text>
          </View>
          <View className='home-page__account-info'>
            <Text className='home-page__account-name'>{auth.user?.nickname ?? '游客侦探'}</Text>
            <View className='home-page__tags'>
              <Tag tone={auth.isGuest ? 'muted' : 'gold'}>{auth.isGuest ? '游客 · 仅第一幕' : '已登录'}</Tag>
              {auth.isMockMode ? <Tag tone='jade'>Mock 模式</Tag> : null}
              {auth.user?.role === 'admin' ? <Tag tone='crimson'>管理员</Tag> : null}
            </View>
          </View>
          <QuotaBadge quota={quota} loading={quotaLoading} />
        </View>

        {auth.isGuest ? (
          <View className='home-page__login'>
            <AppButton size='compact' onClick={handleLogin} disabled={auth.busy}>
              {auth.busy ? '正在登录…' : loginLabel}
            </AppButton>
            <Text className='home-page__login-tip'>
              {auth.isMockMode
                ? '后端未就绪：体验账号仅用于本地预览完整五幕。'
                : auth.canDemoLogin
                  ? '桌面 H5 演示入口：调用服务端微信 Mock 登录，便于联调。'
                  : '微信内可直接授权登录；微信外以游客身份试玩第一幕。'}
            </Text>
          </View>
        ) : null}

        {auth.error ? <Text className='home-page__error'>{auth.error}</Text> : null}
      </PaperCard>

      {lastGame ? (
        <PaperCard tone='night' className='home-page__continue'>
          <Text className='home-page__continue-label'>上次进行到 第 {lastGame.actIndex + 1} 幕</Text>
          <Text className='home-page__continue-title'>{lastGame.title}</Text>
          <Text className='home-page__continue-meta'>
            {lastGame.themeTitle} · 已获得 {lastGame.clues.length} 条线索
          </Text>
          <AppButton
            className='home-page__continue-action'
            onClick={() => pushScreen(routes.game, { id: lastGame.gameId })}
          >
            继续推理
          </AppButton>
          <AppButton
            className='home-page__new'
            variant='ghost'
            size='compact'
            onClick={() => pushScreen(routes.themes)}
          >
            开一个新剧本
          </AppButton>
        </PaperCard>
      ) : (
        <PaperCard tone='night' className='home-page__start'>
          <Text className='home-page__start-label'>SELECT A CASE</Text>
          <Text className='home-page__start-title'>选一个题材，让 AI 为你布一场局</Text>
          <Text className='home-page__start-desc'>
            每个剧本五幕：入局、搜证、讨论、深挖、指认。线索会留在本机，断网也能继续读。
          </Text>
          <AppButton className='home-page__start-action' onClick={() => pushScreen(routes.themes)}>
            开始新剧本
          </AppButton>
        </PaperCard>
      )}

      <View className='home-page__stats'>
        <View className='home-page__stat'>
          <Text className='home-page__stat-value'>{finishedCount}</Text>
          <Text className='home-page__stat-label'>已完结对局</Text>
        </View>
        <View className='home-page__stat-divider' />
        <View className='home-page__stat'>
          <Text className='home-page__stat-value'>{Object.keys(progress.games).length}</Text>
          <Text className='home-page__stat-label'>本地档案</Text>
        </View>
        <View className='home-page__stat-divider' />
        <View className='home-page__stat'>
          <Text className='home-page__stat-value'>5</Text>
          <Text className='home-page__stat-label'>幕式结构</Text>
        </View>
      </View>

      <View className='home-page__links'>
        <View className='home-page__link' onClick={() => pushScreen(routes.records)}>
          <Text className='home-page__link-title'>对局记录</Text>
          <Text className='home-page__link-desc'>回看每一场推理</Text>
        </View>
        <View className='home-page__link' onClick={() => pushScreen(routes.profile)}>
          <Text className='home-page__link-title'>个人中心</Text>
          <Text className='home-page__link-desc'>账号、额度与注销</Text>
        </View>
        <View className='home-page__link' onClick={() => pushScreen(routes.admin)}>
          <Text className='home-page__link-title'>管理员入口</Text>
          <Text className='home-page__link-desc'>占位 · 待接入权限</Text>
        </View>
      </View>

      <Text className='home-page__footnote'>
        {auth.isMockMode
          ? '内容与问答由本地 Mock 提供；配置 TARO_APP_API_BASE 后自动切换真实接口。'
          : '已连接服务端：题材、剧本、问答、额度与进度均按真实接口读写。'}
      </Text>
    </ScreenShell>
  )
}
