import { Text, View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'

import AppButton from '@/components/AppButton'
import EmptyState from '@/components/EmptyState'
import LoadingState from '@/components/LoadingState'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import Tag from '@/components/Tag'
import TopBar from '@/components/TopBar'
import type { GameBundle } from '@/content'
import { useLocalProgress } from '@/hooks/useLocalProgress'
import { loadGameBundle } from '@/services/game'
import { toErrorMessage } from '@/services/http'
import { getOrCreateGameProgress } from '@/store/progress'
import { goBack, pushScreen, replaceScreen } from '@/utils/navigation'
import { routes } from '@/utils/routes'

import './index.scss'

export default function IntroPage() {
  const router = useRouter()
  const gameId = router.params.id ?? ''
  const { progress } = useLocalProgress()
  const [bundle, setBundle] = useState<GameBundle | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    if (!gameId) {
      setError('缺少对局参数')
      setLoading(false)
      return
    }

    void loadGameBundle(gameId)
      .then(result => {
        if (!active) return
        getOrCreateGameProgress(result.bundle)
        setBundle(result.bundle)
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
  }, [gameId])

  if (loading) {
    return (
      <ScreenShell align='top'>
        <TopBar title='剧本开场' onBack={goBack} />
        <LoadingState text='正在铺开剧本…' />
      </ScreenShell>
    )
  }

  if (!bundle) {
    return (
      <ScreenShell align='top'>
        <TopBar title='剧本开场' onBack={goBack} />
        <EmptyState
          title='剧本没有找到'
          description={error || '可能是本地缓存被清理了，重新选一个题材吧。'}
          actionLabel='重新选择题材'
          onAction={() => replaceScreen(routes.themes)}
        />
      </ScreenShell>
    )
  }

  const { game, script } = bundle
  const saved = progress.games[game.id]
  const startAct = saved ? saved.actIndex + 1 : 1

  return (
    <ScreenShell align='top' className='intro-page'>
      <TopBar title='剧本开场' subtitle={script.themeTitle} onBack={goBack} />

      <View className='intro-page__head'>
        <View className='intro-page__tags'>
          <Tag tone='gold'>{script.style}</Tag>
          <Tag tone='jade'>{script.themeTitle}</Tag>
          <Tag tone='muted'>AI 生成</Tag>
        </View>
        <Text className='intro-page__title'>{script.title}</Text>
        <Text className='intro-page__logline'>{script.logline}</Text>
      </View>

      <PaperCard className='intro-page__story'>
        <Text className='intro-page__section'>背景</Text>
        <Text className='intro-page__body'>{script.background || '背景资料暂缺。'}</Text>

        {script.victim || script.victimProfile ? (
          <View className='intro-page__victim'>
            <Text className='intro-page__victim-label'>死者</Text>
            <Text className='intro-page__victim-name'>{script.victim || '案件相关人'}</Text>
            <Text className='intro-page__victim-desc'>{script.victimProfile}</Text>
          </View>
        ) : null}
      </PaperCard>

      <View className='intro-page__cast-head'>
        <Text className='intro-page__cast-title'>登场人物</Text>
        <Text className='intro-page__cast-tip'>你将扮演侦探，不被列入嫌疑人。</Text>
      </View>

      <View className='intro-page__cast'>
        {(Array.isArray(script.characters) ? script.characters : []).map(character => (
          <PaperCard key={character.id} tone='night' className='intro-page__character'>
            <View className='intro-page__character-head'>
              <Text className='intro-page__character-name'>{character.name}</Text>
              <Tag tone='muted'>{character.identity}</Tag>
            </View>
            <Text className='intro-page__character-age'>{character.age}</Text>
            <Text className='intro-page__character-desc'>{character.publicProfile}</Text>
          </PaperCard>
        ))}
      </View>

      <View className='intro-page__actions'>
        <AppButton onClick={() => pushScreen(routes.game, { id: game.id })}>
          {startAct > 1 ? `继续第 ${startAct} 幕` : '进入第一幕'}
        </AppButton>
        <Text className='intro-page__actions-tip'>
          五幕流程：入局 · 搜证 · 讨论 · 深挖 · 指认。进度会自动保存在本机。
        </Text>
      </View>
    </ScreenShell>
  )
}
