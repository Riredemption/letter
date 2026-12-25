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
import { buildReview, type GameBundle, type ReviewResult } from '@/content'
import { loadGameBundle } from '@/services/game'
import { toErrorMessage } from '@/services/http'
import { getGameProgress, type GameProgress } from '@/store/progress'
import { goBack, replaceScreen } from '@/utils/navigation'
import { routes } from '@/utils/routes'

import './index.scss'

export default function ResultPage() {
  const router = useRouter()
  const gameId = router.params.id ?? ''
  const [bundle, setBundle] = useState<GameBundle | null>(null)
  const [gameProgress, setGameProgress] = useState<GameProgress | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!gameId) {
      setError('缺少对局参数')
      setLoading(false)
      return
    }

    let active = true
    // 复盘优先从服务端拉取：服务端详情在结束后才带 review
    void loadGameBundle(gameId, { preferRemote: true })
      .then(result => {
        if (!active) return
        setBundle(result.bundle)
        setGameProgress(getGameProgress(gameId))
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
        <TopBar title='复盘' onBack={goBack} />
        <LoadingState text='正在还原真相…' />
      </ScreenShell>
    )
  }

  const review: ReviewResult | null =
    gameProgress?.review ??
    bundle?.review ??
    (bundle && gameProgress && bundle.script.truth
      ? buildReview(bundle.script, {
          accusedId: gameProgress.accused ?? '',
          clues: gameProgress.clues,
          asked: gameProgress.asked,
          actIndex: 4
        })
      : null)

  if (!bundle || !review) {
    return (
      <ScreenShell align='top'>
        <TopBar title='复盘' onBack={goBack} />
        <EmptyState
          title='这局还没有复盘'
          description={error || '本机没有找到该对局的复盘记录，可能是服务端已清理或尚未结束。'}
          actionLabel='回看对局记录'
          onAction={() => replaceScreen(routes.records)}
        />
        <AppButton className='result-page__empty-home' variant='ghost' onClick={() => replaceScreen(routes.home)}>
          返回首页
        </AppButton>
      </ScreenShell>
    )
  }

  const keyClues =
    review.keyClues && review.keyClues.length > 0
      ? review.keyClues
      : bundle.script.clues.filter(clue => review.truth.keyClues.includes(clue.id))
  const correct = review.correct
  const score = review.score

  return (
    <ScreenShell align='top' className='result-page'>
      <TopBar
        title='复盘'
        subtitle={bundle.script.title}
        onBack={() => replaceScreen(routes.home)}
      />

      <View className={`result-page__verdict ${correct ? 'is-correct' : 'is-wrong'}`.trim()}>
        <Text className='result-page__verdict-label'>{correct ? '指认成功' : '指认失败'}</Text>
        <Text className='result-page__score'>{score}</Text>
        <Text className='result-page__score-unit'>分</Text>
        <Text className='result-page__verdict-desc'>
          你指认了 {review.accusedName}，真凶是 {review.culprit.name}。
        </Text>
      </View>

      <View className='result-page__stats'>
        <View className='result-page__stat'>
          <Text className='result-page__stat-value'>{review.stats.clues}</Text>
          <Text className='result-page__stat-label'>线索</Text>
        </View>
        <View className='result-page__stat-divider' />
        <View className='result-page__stat'>
          <Text className='result-page__stat-value'>{review.stats.asked}</Text>
          <Text className='result-page__stat-label'>提问</Text>
        </View>
        <View className='result-page__stat-divider' />
        <View className='result-page__stat'>
          <Text className='result-page__stat-value'>{review.stats.acts}</Text>
          <Text className='result-page__stat-label'>幕</Text>
        </View>
      </View>

      <PaperCard className='result-page__truth'>
        <View className='result-page__truth-head'>
          <Tag tone='crimson'>真相</Tag>
          <Text className='result-page__culprit'>{review.culprit.name}</Text>
        </View>
        <Text className='result-page__culprit-role'>
          {review.culprit.identity}
          {review.culprit.age && review.culprit.age !== '—' ? ` · ${review.culprit.age}` : ''}
        </Text>

        <View className='result-page__section'>
          <Text className='result-page__section-label'>动机</Text>
          <Text className='result-page__section-text'>{review.truth.motive || '服务端未提供动机描述。'}</Text>
        </View>
        <View className='result-page__section'>
          <Text className='result-page__section-label'>手法</Text>
          <Text className='result-page__section-text'>{review.truth.method || '服务端未提供手法描述。'}</Text>
        </View>
        <View className='result-page__section'>
          <Text className='result-page__section-label'>复盘</Text>
          <Text className='result-page__section-text'>{review.summary || review.truth.review || '暂无复盘摘要。'}</Text>
        </View>

        {keyClues.length > 0 ? (
          <View className='result-page__section'>
            <Text className='result-page__section-label'>关键线索</Text>
            {keyClues.map(clue => (
              <Text key={clue.id} className='result-page__clue'>
                · {clue.title}：{clue.detail}
              </Text>
            ))}
          </View>
        ) : null}
      </PaperCard>

      <View className='result-page__actions'>
        <AppButton onClick={() => replaceScreen(routes.themes)}>再来一局</AppButton>
        <AppButton variant='ghost' size='compact' onClick={() => replaceScreen(routes.records)}>
          回看对局记录
        </AppButton>
        <AppButton variant='ghost' size='compact' onClick={() => replaceScreen(routes.home)}>
          返回首页
        </AppButton>
      </View>
    </ScreenShell>
  )
}
