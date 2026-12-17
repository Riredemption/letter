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
import { useQuota } from '@/hooks/useQuota'
import { createNewGame, loadThemes } from '@/services/game'
import { toErrorMessage } from '@/services/http'
import { getOrCreateGameProgress } from '@/store/progress'
import { goBack, replaceScreen } from '@/utils/navigation'
import { routes } from '@/utils/routes'

import './index.scss'

const STYLE_OPTIONS = ['本格推理', '情感沉浸', '轻松欢乐']

export default function ThemesPage() {
  const [themes, setThemes] = useState<ThemePreset[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [mode, setMode] = useState<'preset' | 'custom'>('preset')
  const [customTitle, setCustomTitle] = useState('')
  const [style, setStyle] = useState(STYLE_OPTIONS[0])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const { quota, refresh: refreshQuota } = useQuota()

  useEffect(() => {
    let active = true

    void loadThemes()
      .then(result => {
        if (!active) return
        setThemes(result.themes)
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

  const create = async () => {
    if (creating) return

    const preset = themes.find(theme => theme.id === selectedId)
    const themeTitle = mode === 'custom' ? customTitle.trim() : preset?.title ?? ''
    if (!themeTitle) {
      setError('请选择一个题材，或输入自定义题材')
      return
    }

    setCreating(true)
    setError('')
    try {
      const bundle = await createNewGame({
        theme: themeTitle,
        themeId: mode === 'preset' ? preset?.id : undefined,
        style
      })
      getOrCreateGameProgress(bundle)
      void refreshQuota()
      replaceScreen(routes.intro, { id: bundle.game.id })
    } catch (err) {
      setError(toErrorMessage(err))
      void refreshQuota()
    } finally {
      setCreating(false)
    }
  }

  return (
    <ScreenShell align='top' className='themes-page'>
      <TopBar
        title='选择题材'
        subtitle='AI 会按题材生成五幕剧本'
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
              className={`themes-page__mode-item ${mode === 'custom' ? 'is-active' : ''}`.trim()}
              onClick={() => setMode('custom')}
            >
              <Text>自定义题材</Text>
            </View>
          </View>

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
                        <Text className='themes-page__theme-title'>{theme.title}</Text>
                        <Tag tone={active ? 'gold' : 'muted'}>{active ? '已选中' : theme.difficulty}</Tag>
                      </View>
                      <Text className='themes-page__theme-tagline'>{theme.tagline}</Text>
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
                onInput={event => setCustomTitle(event.detail.value)}
              />
              <Text className='themes-page__custom-tip'>
                自定义题材会使用通用五幕骨架生成一份可玩的本地剧本。
              </Text>
            </PaperCard>
          )}

          <View className='themes-page__styles'>
            <Text className='themes-page__styles-title'>叙事风格</Text>
            <View className='themes-page__styles-list'>
              {STYLE_OPTIONS.map(option => (
                <View
                  key={option}
                  className={`themes-page__style ${style === option ? 'is-active' : ''}`.trim()}
                  onClick={() => setStyle(option)}
                >
                  <Text>{option}</Text>
                </View>
              ))}
            </View>
          </View>

          {error ? <Text className='themes-page__error'>{error}</Text> : null}

          <AppButton className='themes-page__create' onClick={create} disabled={creating}>
            {creating ? '正在生成剧本…' : '生成剧本并进入'}
          </AppButton>
          <Text className='themes-page__quota-note'>
            {quota
              ? `今日还剩 ${quota.remaining} 局额度${quota.scope === 'guest' ? '（游客额度）' : ''}`
              : '额度信息加载中'}
          </Text>
        </View>
      )}
    </ScreenShell>
  )
}
