import { Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'

import AppButton from '@/components/AppButton'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import Tag from '@/components/Tag'
import TopBar from '@/components/TopBar'
import type { UserProfile } from '@/content'
import { useAuth } from '@/hooks/useAuth'
import { useLocalProgress } from '@/hooks/useLocalProgress'
import { useQuota } from '@/hooks/useQuota'
import { apiFetchMe } from '@/services/api'
import { formatDate } from '@/utils/date'
import { goBack, pushScreen } from '@/utils/navigation'
import { routes } from '@/utils/routes'

import './index.scss'

export default function ProfilePage() {
  const auth = useAuth()
  const { quota, refresh: refreshQuota } = useQuota()
  const { progress } = useLocalProgress()
  const [profile, setProfile] = useState<UserProfile | null>(auth.user)

  useEffect(() => {
    setProfile(auth.user)
    if (!auth.isLoggedIn) return

    let active = true
    void apiFetchMe()
      .then(user => {
        if (active) setProfile(user)
      })
      .catch(error => {
        console.warn('[profile] /api/me 加载失败，使用本地登录态', error)
      })
    return () => {
      active = false
    }
  }, [auth.isLoggedIn, auth.user?.id])

  const games = Object.values(progress.games)
  const finished = games.filter(game => game.status === 'finished')
  const bestScore = finished.reduce((best, game) => Math.max(best, game.score ?? 0), 0)
  const initial = (profile?.nickname ?? '游').slice(0, 1)

  const handleLogin = () => {
    if (auth.isMockMode) {
      void auth.loginDemo()
      return
    }
    void auth.login()
  }

  const logout = async () => {
    const result = await Taro.showModal({
      title: '退出登录',
      content: '本地对局进度会保留，重新登录后会与 /api/progress 合并。',
      confirmText: '退出',
      cancelText: '取消'
    })
    if (!result.confirm) return

    auth.logout()
    setProfile(null)
    void refreshQuota()
  }

  return (
    <ScreenShell align='top' className='profile-page'>
      <TopBar title='个人中心' subtitle='账号、额度与本地档案' onBack={goBack} />

      <PaperCard tone='night' className='profile-page__user'>
        <View className='profile-page__user-row'>
          <View className='profile-page__avatar'>
            <Text className='profile-page__avatar-text'>{initial}</Text>
          </View>
          <View className='profile-page__user-info'>
            <Text className='profile-page__nickname'>{profile?.nickname ?? '游客侦探'}</Text>
            <View className='profile-page__tags'>
              <Tag tone={profile ? 'gold' : 'muted'}>{profile ? '已登录' : '游客'}</Tag>
              {profile ? <Tag tone='jade'>{profile.provider === 'wechat' ? '微信授权' : 'Mock 账号'}</Tag> : null}
              {profile?.role === 'admin' ? <Tag tone='crimson'>管理员</Tag> : null}
            </View>
          </View>
        </View>

        <View className='profile-page__meta'>
          <View className='profile-page__meta-row'>
            <Text className='profile-page__meta-label'>用户 ID</Text>
            <Text className='profile-page__meta-value'>{profile?.id ?? '—'}</Text>
          </View>
          <View className='profile-page__meta-row'>
            <Text className='profile-page__meta-label'>注册时间</Text>
            <Text className='profile-page__meta-value'>{formatDate(profile?.createdAt)}</Text>
          </View>
          <View className='profile-page__meta-row'>
            <Text className='profile-page__meta-label'>登录方式</Text>
            <Text className='profile-page__meta-value'>
              {profile ? (profile.provider === 'wechat' ? '微信授权' : '本地 Mock') : '未登录'}
            </Text>
          </View>
        </View>

        {auth.error ? <Text className='profile-page__error'>{auth.error}</Text> : null}

        {profile ? (
          <AppButton className='profile-page__auth-action' variant='ghost' size='compact' onClick={logout}>
            退出登录
          </AppButton>
        ) : (
          <AppButton className='profile-page__auth-action' onClick={handleLogin} disabled={auth.busy}>
            {auth.busy ? '正在登录…' : auth.isMockMode ? '离线体验登录（Mock）' : '微信登录'}
          </AppButton>
        )}

        {auth.isMockMode ? (
          <Text className='profile-page__mock-note'>
            当前未配置后端，登录态、额度与记录都存在本机；用于串联完整交互。
          </Text>
        ) : null}
      </PaperCard>

      <PaperCard tone='night' className='profile-page__quota'>
        <View className='profile-page__quota-head'>
          <Text className='profile-page__section-title'>每日额度</Text>
          <Tag tone='gold'>每日 00:00 重置</Tag>
        </View>
        <View className='profile-page__quota-row'>
          <Text className='profile-page__quota-value'>{quota ? quota.remaining : '—'}</Text>
          <Text className='profile-page__quota-total'>/ {quota ? quota.limit : '—'} 局</Text>
        </View>
        <Text className='profile-page__quota-desc'>
          {quota?.scope === 'guest'
            ? '游客每日 1 局；登录后每日 3 局，并可同步进度与记录。'
            : '额度用于 AI 生成剧本；已用完时可等次日重置。'}
        </Text>
      </PaperCard>

      <View className='profile-page__stats'>
        <View className='profile-page__stat'>
          <Text className='profile-page__stat-value'>{games.length}</Text>
          <Text className='profile-page__stat-label'>本地对局</Text>
        </View>
        <View className='profile-page__stat'>
          <Text className='profile-page__stat-value'>{finished.length}</Text>
          <Text className='profile-page__stat-label'>已完结</Text>
        </View>
        <View className='profile-page__stat'>
          <Text className='profile-page__stat-value'>{bestScore}</Text>
          <Text className='profile-page__stat-label'>最高分</Text>
        </View>
      </View>

      <View className='profile-page__links'>
        <View className='profile-page__link' onClick={() => pushScreen(routes.records)}>
          <Text className='profile-page__link-title'>对局记录</Text>
          <Text className='profile-page__link-arrow'>›</Text>
        </View>
        <View className='profile-page__link' onClick={() => pushScreen(routes.admin)}>
          <Text className='profile-page__link-title'>管理员入口</Text>
          <View className='profile-page__link-right'>
            <Tag tone='muted'>占位</Tag>
            <Text className='profile-page__link-arrow'>›</Text>
          </View>
        </View>
      </View>

      <Text className='profile-page__version'>MIST THEATER · CLIENT 0.2.0</Text>
    </ScreenShell>
  )
}
