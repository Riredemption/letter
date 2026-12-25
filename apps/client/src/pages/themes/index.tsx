import { Input, Text, View } from '@tarojs/components'
import { useEffect, useState } from 'react'

import AppButton from '@/components/AppButton'
import LoadingState from '@/components/LoadingState'
import PaperCard from '@/components/PaperCard'
import QuotaBadge from '@/components/QuotaBadge'
import ScreenShell from '@/components/ScreenShell'
import Tag from '@/components/Tag'
import TopBar from '@/components/TopBar'
import type { ThemePreset } from '@/content'
import { useAuth } from '@/hooks/useAuth'
import { useQuota } from '@/hooks/useQuota'
import { apiFetchQuota } from '@/services/api'
import { createNewGame, loadThemes, type DataSource } from '@/services/game'
import { ApiNetworkError, toErrorMessage } from '@/services/http'
import { getOrCreateGameProgress } from '@/store/progress'
import { goBack, replaceScreen } from '@/utils/navigation'
import { routes } from '@/utils/routes'

import './index.scss'

const FALLBACK_STYLES = ['本格推理', '情感沉浸', '轻喜剧']

export default function ThemesPage() {
  const auth = useAuth()
  const [themes, setThemes] = useState<ThemePreset[]>([])
  const [source, setSource] = useState<DataSource>('remote')
  const [selectedId, setSelectedId] = useState('')
  const [mode, setMode] = useState<'preset' | 'custom'>('preset')
  const [customTitle, setCustomTitle] = useState('')
  const [style, setStyle] = useState(FALLBACK_STYLES[0])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const { quota, refresh: refreshQuota } = useQuota()

  const selectedTheme = themes.find(theme => theme.id === selectedId)
  const styleOptions = selectedTheme?.styles?.length ? selectedTheme.styles : FALLBACK_STYLES
  const customEnabled = auth.isMockMode
  const offlineUnavailable = !auth.isMockMode && source !== 'remote'

  useEffect(() => {
    let active = true

    void loadThemes()
      .then(result => {
        if (!active) return
        setThemes(result.themes)
        setSource(result.source)
        setSelectedId(current => current || result.themes[0]?.id || '')
      })
      .catch(err => {
        if (active) setError(toErrorMessage(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!styleOptions.includes(style)) setStyle(styleOptions[0])
  }, [style, styleOptions])

  const create = async () => {
    if (creating) return
    if (offlineUnavailable) {
      setError('当前为离线回退：本地题材仅供查看，联网后才能生成新剧本')
      return
    }
    if (mode === 'custom' && !customEnabled) {
      setError('服务端只接受预设题材，自定义题材仅在本地 Mock / 离线模式可用')
      return
    }
    if (!auth.isMockMode && !auth.isLoggedIn) {
      setError('请先完成登录，再生成剧本')
      if (auth.canDemoLogin) {
        void auth.loginDemo()
      } else {
        void auth.login()
      }
      return
    }

    const preset = themes.find(theme => theme.id === selectedId)
    if (mode === 'preset' && !preset) {
      setError('请选择一个题材')
      return
    }
    if (mode === 'custom' && !customTitle.trim()) {
      setError('请输入自定义题材')
      return
    }

    setCreating(true)
    setError('')
    try {
      const bundle = await createNewGame(
        mode === 'preset'
          ? { theme: preset?.id ?? '', themeId: preset?.id, style }
          : { theme: customTitle.trim(), style }
      )
      getOrCreateGameProgress(bundle)
      void refreshQuota()
      replaceScreen(routes.intro, { id: bundle.game.id })
    } catch (err) {
      // 429 在部分 CORS 配置下会表现为网络错误，这里补一次额度探测
      if (err instanceof ApiNetworkError) {
        try {
          const latest = await apiFetchQuota()
          if (latest.remaining <= 0) {
            setError(`今日额度已用完（${latest.used}/${latest.limit}），请等 ${latest.resetAt} 后重试`)
            setCreating(false)
            void refreshQuota()
            return
          }
        } catch {
          // 探测失败仍按原错误展示
        }
      }
      setError(toErrorMessage(err))
      void refreshQuota()
    } finally {
      setCreating(false)
    }
  }

  const quotaNote = quota
    ? quota.unlimited
      ? '今日额度不限'
      : quota.scope === 'guest'
        ? `游客试玩：今日剩余 ${quota.remaining} 次（登录后使用账号额度）`
        : `今日剩余 ${quota.remaining} / ${quota.limit} 局`
    : '额度信息加载中'

  return (
    <ScreenShell align='top' className='themes-page'>
      <TopBar
        title='选择题材'
        subtitle={source === 'remote' ? '题材与风格来自服务端' : '本地题材回退'}
        onBack={goBack}
        right={<QuotaBadge quota={quota} />}
      />

      {loading ? (
        <LoadingState text='正在翻找卷宗…' />
      ) : (
        <View>
          <View className='themes-page__mode'>
            <View
              className={`themes-page__mode-item ${mode === 'preset' ? 'is-active' : ''}`.trim()}
              onClick={() => setMode('preset')}
            >
              <Text>预设题材</Text>
            </View>
            <View
              className={`themes-page__mode-item ${mode === 'custom' ? 'is-active' : ''} ${
                customEnabled ? '' : 'is-disabled'
              }`.trim()}
              onClick={() => setMode('custom')}
            >
              <Text>自定义题材</Text>
            </View>
          </View>

          {source !== 'remote' ? (
            <Text className='themes-page__source'>
              {auth.isMockMode
                ? '本地 Mock 题材：不请求服务端，可离线体验。'
                : '离线回退：以下是本地题材，仅供查看；联网后才能生成新剧本。'}
            </Text>
          ) : null}

          {mode === 'preset' ? (
            <View className='themes-page__list'>
              {themes.map(theme => {
                const active = theme.id === selectedId
                return (
                  <PaperCard
                    key={theme.id}
                    tone='night'
                    className={`themes-page__theme themes-page__theme--${theme.accent} ${active ? 'is-active' : ''}`.trim()}
                  >
                    <View onClick={() => setSelectedId(theme.id)}>
                      <View className='themes-page__theme-head'>
                        <Text className='themes-page__theme-title'>{theme.name || theme.title}</Text>
                        <Tag tone={active ? 'gold' : 'muted'}>{active ? '已选中' : theme.difficulty}</Tag>
                      </View>
                      <Text className='themes-page__theme-tagline'>{theme.tagline || theme.description}</Text>
                      <Text className='themes-page__theme-desc'>{theme.description}</Text>
                      <View className='themes-page__theme-meta'>
                        {theme.tags.map(tag => (
                          <Tag key={tag} tone='jade'>
                            {tag}
                          </Tag>
                        ))}
                      </View>
                      <Text className='themes-page__theme-foot'>
                        {theme.players} · {theme.duration} · {theme.difficulty}
                      </Text>
                    </View>
                  </PaperCard>
                )
              })}
            </View>
          ) : (
            <PaperCard tone='night' className='themes-page__custom'>
              <Text className='themes-page__custom-label'>输入你想进入的世界</Text>
              <Input
                className='themes-page__input'
                value={customTitle}
                placeholder='例如：深海研究所、1999 年的录像厅'
                placeholderClass='themes-page__input-placeholder'
                maxlength={24}
                disabled={!customEnabled}
                onInput={event => setCustomTitle(event.detail.value)}
              />
              <Text className='themes-page__custom-tip'>
                {customEnabled
                  ? '自定义题材只在本地 Mock / 离线模式生效，不提交到服务端。'
                  : '服务端只接受 GET /api/themes 返回的预设题材，自定义输入在此模式下不可用。'}
              </Text>
            </PaperCard>
          )}

          <View className='themes-page__styles'>
            <Text className='themes-page__styles-title'>叙事风格</Text>
            <View className='themes-page__styles-list'>
              {styleOptions.map(option => (
                <View
                  key={option}
                  className={`themes-page__style ${style === option ? 'is-active' : ''}`.trim()}
                  onClick={() => setStyle(option)}
                >
                  <Text>{option}</Text>
                </View>
              ))}
            </View>
            <Text className='themes-page__styles-hint'>风格必须属于当前题材，开局时与题材 id 一起提交</Text>
          </View>

          {error ? <Text className='themes-page__error'>{error}</Text> : null}

          <AppButton className='themes-page__create' onClick={create} disabled={creating || offlineUnavailable}>
            {creating
              ? '正在生成剧本…'
              : offlineUnavailable
                ? '离线仅供查看'
                : !auth.isMockMode && !auth.isLoggedIn
                  ? '登录后生成剧本'
                  : '生成剧本并进入'}
          </AppButton>
          <Text className='themes-page__quota-note'>{quotaNote}</Text>
        </View>
      )}
    </ScreenShell>
  )
}
