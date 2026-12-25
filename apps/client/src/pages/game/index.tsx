import { Text, View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'

import AppButton from '@/components/AppButton'
import ClueCard from '@/components/ClueCard'
import EmptyState from '@/components/EmptyState'
import LoadingState from '@/components/LoadingState'
import LoginGate from '@/components/LoginGate'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import Tag from '@/components/Tag'
import TopBar from '@/components/TopBar'
import type { GameBundle, SearchSpot, Testimony } from '@/content'
import { useAuth } from '@/hooks/useAuth'
import { apiFinishGame } from '@/services/api'
import { cacheGameBundle, loadGameBundle } from '@/services/game'
import { toErrorMessage } from '@/services/http'
import { pushProgress } from '@/services/progress'
import { getOrCreateGameProgress, readProgress, saveGameProgress, type GameProgress } from '@/store/progress'
import { goBack, pushScreen, replaceScreen } from '@/utils/navigation'
import { routes } from '@/utils/routes'

import './index.scss'

const ACT_LABELS = ['入局', '搜证', '讨论', '深挖', '指认']

export default function GamePage() {
  const router = useRouter()
  const gameId = router.params.id ?? ''
  const auth = useAuth()

  const [bundle, setBundle] = useState<GameBundle | null>(null)
  const [gameProgress, setGameProgress] = useState<GameProgress | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showLogin, setShowLogin] = useState(false)
  const [showClues, setShowClues] = useState(false)
  const [selectedSuspect, setSelectedSuspect] = useState('')
  const [finishing, setFinishing] = useState(false)

  useEffect(() => {
    if (!gameId) {
      setError('缺少对局参数')
      setLoading(false)
      return
    }

    let active = true
    void loadGameBundle(gameId)
      .then(result => {
        if (!active) return
        if (result.bundle.game.status === 'finished') {
          replaceScreen(routes.result, { id: gameId })
          return
        }
        const saved = getOrCreateGameProgress(result.bundle)
        setBundle(result.bundle)
        setGameProgress(saved)
        setSelectedSuspect(saved.accused ?? '')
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

  useEffect(() => {
    if (gameProgress) saveGameProgress(gameProgress)
  }, [gameProgress])

  // 幕数/状态变化时把进度同步到服务端（本地已先行写入；失败静默）
  useEffect(() => {
    if (!gameProgress) return
    void pushProgress(readProgress())
  }, [gameProgress?.actIndex, gameProgress?.status])

  useEffect(() => {
    if (gameProgress?.status === 'finished' && gameId) {
      replaceScreen(routes.result, { id: gameId })
    }
  }, [gameProgress?.status, gameId])

  useEffect(() => {
    if (auth.isLoggedIn) setShowLogin(false)
  }, [auth.isLoggedIn])

  const updateProgress = (updater: (current: GameProgress) => GameProgress) => {
    setGameProgress(current => (current ? updater(current) : current))
    setNotice('')
  }

  if (loading) {
    return (
      <ScreenShell align='top'>
        <TopBar title='正在拆卷' onBack={goBack} />
        <LoadingState text='正在复原现场…' />
      </ScreenShell>
    )
  }

  if (!bundle || !gameProgress) {
    return (
      <ScreenShell align='top'>
        <TopBar title='剧本' onBack={goBack} />
        <EmptyState
          title='卷宗打不开'
          description={error || '本地缓存可能已被清理。'}
          actionLabel='回到首页'
          onAction={() => replaceScreen(routes.home)}
        />
      </ScreenShell>
    )
  }

  const { script } = bundle
  const act = script.acts[Math.min(Math.max(0, script.acts.length - 1), gameProgress.actIndex)]
  if (!act) {
    return (
      <ScreenShell align='top'>
        <TopBar title='剧本' onBack={goBack} />
        <EmptyState
          title='这一幕缺失'
          description='剧本结构不完整，请返回剧本开场或重新开一局。'
          actionLabel='回到首页'
          onAction={() => replaceScreen(routes.home)}
        />
      </ScreenShell>
    )
  }
  const spots = Array.isArray(act.spots) ? act.spots : []
  const testimonies = Array.isArray(act.testimonies) ? act.testimonies : []
  const foundClues = script.clues.filter(clue => gameProgress.clues.includes(clue.id))
  const investigationDone = spots.every(spot => gameProgress.searched.includes(spot.id))
  const discussionDone = testimonies.every(item => gameProgress.pressed.includes(item.id))
  const canAdvance = act.kind === 'opening' || (act.kind === 'investigation' && investigationDone) || (act.kind === 'discussion' && discussionDone)

  const searchSpot = (spot: SearchSpot) => {
    if (gameProgress.searched.includes(spot.id)) return
    const clue = script.clues.find(item => item.id === spot.clueId)
    updateProgress(current => ({
      ...current,
      searched: [...current.searched, spot.id],
      clues: clue && !current.clues.includes(clue.id) ? [...current.clues, clue.id] : current.clues
    }))
  }

  const pressTestimony = (testimony: Testimony) => {
    if (gameProgress.pressed.includes(testimony.id)) return
    updateProgress(current => ({ ...current, pressed: [...current.pressed, testimony.id] }))
  }

  const advance = () => {
    if (!canAdvance) return
    const nextIndex = gameProgress.actIndex + 1
    if (auth.isGuest && nextIndex >= 1) {
      setShowLogin(true)
      return
    }
    if (nextIndex >= script.acts.length) return
    updateProgress(current => ({ ...current, actIndex: nextIndex }))
  }

  const finish = async () => {
    if (!selectedSuspect) {
      setNotice('请先选择一名嫌疑人')
      return
    }
    if (!auth.isLoggedIn) {
      setShowLogin(true)
      return
    }

    setFinishing(true)
    setError('')
    try {
      const response = await apiFinishGame(gameId, {
        culpritId: selectedSuspect
      })
      updateProgress(current => ({
        ...current,
        status: 'finished',
        accused: selectedSuspect,
        score: response.review.score,
        correct: response.review.correct,
        review: response.review,
        actIndex: 4
      }))
      cacheGameBundle({ ...bundle, game: response.game, review: response.review })
    } catch (err) {
      setError(toErrorMessage(err))
    } finally {
      setFinishing(false)
    }
  }

  const actHint =
    act.kind === 'investigation' && !investigationDone
      ? `还有 ${spots.length - gameProgress.searched.filter(id => spots.some(spot => spot.id === id)).length} 处现场没有搜`
      : act.kind === 'discussion' && !discussionDone
        ? '追问完所有证词后，才能结束这一幕'
        : ''

  return (
    <ScreenShell align='top' className='game-page'>
      <TopBar
        title={`第 ${act.id} 幕`}
        subtitle={script.title}
        onBack={goBack}
        right={<Text className='game-page__counter'>{act.id} / 5</Text>}
      />

      <View className='game-page__rail'>
        {ACT_LABELS.map((label, index) => (
          <View
            key={label}
            className={`game-page__rail-item ${index === gameProgress.actIndex ? 'is-current' : ''} ${
              index < gameProgress.actIndex ? 'is-done' : ''
            }`.trim()}
          >
            <Text className='game-page__rail-dot'>{index < gameProgress.actIndex ? '✓' : index + 1}</Text>
            <Text className='game-page__rail-label'>{label}</Text>
          </View>
        ))}
      </View>

      {auth.isGuest ? (
        <View className='game-page__guest'>
          <Text className='game-page__guest-text'>游客试玩：可以读完第一幕，登录后继续后四幕。</Text>
        </View>
      ) : null}

      <PaperCard className='game-page__act'>
        <View className='game-page__act-head'>
          <Tag tone={act.kind === 'accusation' ? 'crimson' : 'gold'}>{act.scene}</Tag>
          <Text className='game-page__act-title'>{act.title}</Text>
        </View>
        <Text className='game-page__narration'>{act.narration}</Text>

        <View className='game-page__objectives'>
          {act.objectives.map(objective => (
            <Text key={objective} className='game-page__objective'>
              · {objective}
            </Text>
          ))}
        </View>

        {act.kind === 'investigation' ? (
          <View className='game-page__spots'>
            {spots.map(spot => {
              const found = gameProgress.searched.includes(spot.id)
              const clue = script.clues.find(item => item.id === spot.clueId)
              return (
                <View
                  key={spot.id}
                  className={`game-page__spot ${found ? 'is-found' : ''}`.trim()}
                  onClick={() => searchSpot(spot)}
                >
                  <View className='game-page__spot-head'>
                    <Text className='game-page__spot-name'>{spot.name}</Text>
                    <Text className='game-page__spot-action'>{found ? '已搜查' : '搜查'}</Text>
                  </View>
                  <Text className='game-page__spot-desc'>
                    {found && clue ? `${clue.title}：${clue.detail}` : spot.description}
                  </Text>
                </View>
              )
            })}
          </View>
        ) : null}

        {act.kind === 'discussion' ? (
          <View className='game-page__testimonies'>
            {testimonies.map(testimony => {
              const pressed = gameProgress.pressed.includes(testimony.id)
              return (
                <View key={testimony.id} className='game-page__testimony'>
                  <Text className='game-page__testimony-speaker'>{testimony.speaker}</Text>
                  <Text className='game-page__testimony-line'>“{testimony.publicLine}”</Text>
                  {pressed ? (
                    <Text className='game-page__testimony-follow'>追问：{testimony.followUp}</Text>
                  ) : (
                    <AppButton
                      className='game-page__press'
                      variant='ghost'
                      size='compact'
                      onClick={() => pressTestimony(testimony)}
                    >
                      追问
                    </AppButton>
                  )}
                </View>
              )
            })}
            {act.discussionPrompt ? (
              <Text className='game-page__prompt'>{act.discussionPrompt}</Text>
            ) : null}
          </View>
        ) : null}

        {act.kind === 'accusation' ? (
          <View className='game-page__accusation'>
            <Text className='game-page__prompt'>{act.suspicionPrompt}</Text>
            <View className='game-page__suspects'>
              {script.characters.map(character => (
                <View
                  key={character.id}
                  className={`game-page__suspect ${selectedSuspect === character.id ? 'is-selected' : ''}`.trim()}
                  onClick={() => setSelectedSuspect(character.id)}
                >
                  <Text className='game-page__suspect-name'>{character.name}</Text>
                  <Text className='game-page__suspect-identity'>{character.identity}</Text>
                </View>
              ))}
            </View>
            <AppButton
              className='game-page__finish'
              variant='danger'
              onClick={finish}
              disabled={finishing || !selectedSuspect}
            >
              {finishing ? '正在提交指认…' : '确认指认'}
            </AppButton>
          </View>
        ) : null}

        {error ? <Text className='game-page__error'>{error}</Text> : null}
        {notice ? <Text className='game-page__notice'>{notice}</Text> : null}
      </PaperCard>

      {act.kind !== 'accusation' ? (
        <View className='game-page__actions'>
          <AppButton
            onClick={advance}
            disabled={!canAdvance}
          >
            {act.kind === 'opening' ? '开始搜证' : act.kind === 'discussion' ? '结束讨论' : '进入下一幕'}
          </AppButton>
          {actHint ? <Text className='game-page__action-hint'>{actHint}</Text> : null}
        </View>
      ) : null}

      <View className='game-page__utility'>
        <AppButton
          variant='ghost'
          size='compact'
          onClick={() => pushScreen(routes.ask, { id: gameId, act: act.id })}
        >
          自由提问
        </AppButton>
        <View className='game-page__clue-toggle' onClick={() => setShowClues(current => !current)}>
          <Text className='game-page__clue-toggle-text'>
            {showClues ? '收起线索夹' : `打开线索夹（${foundClues.length}）`}
          </Text>
        </View>
      </View>

      {showClues ? (
        <View className='game-page__clues'>
          {foundClues.length > 0 ? (
            foundClues.map((clue, index) => <ClueCard key={clue.id} clue={clue} index={index} />)
          ) : (
            <Text className='game-page__clues-empty'>还没有找到线索。先去搜证吧。</Text>
          )}
        </View>
      ) : null}

      <LoginGate
        visible={showLogin}
        busy={auth.busy}
        error={auth.error}
        mockMode={auth.isMockMode}
        demoLogin={auth.canDemoLogin}
        onLogin={() => {
          if (auth.canDemoLogin) {
            void auth.loginDemo()
            return
          }
          void auth.login()
        }}
        onClose={() => {
          auth.clearError()
          setShowLogin(false)
        }}
      />
    </ScreenShell>
  )
}
