import { Input, ScrollView, Text, View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'

import AppButton from '@/components/AppButton'
import EmptyState from '@/components/EmptyState'
import LoadingState from '@/components/LoadingState'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import TopBar from '@/components/TopBar'
import type { ChatMessage, GameBundle } from '@/content'
import { useAuth } from '@/hooks/useAuth'
import { apiAskGame } from '@/services/api'
import { loadGameBundle } from '@/services/game'
import { toErrorMessage } from '@/services/http'
import { getOrCreateGameProgress, saveGameProgress, type GameProgress } from '@/store/progress'
import { goBack } from '@/utils/navigation'

import './index.scss'

const SUGGESTIONS = ['谁最可疑？', '死者的死亡时间是什么时候？', '哪条线索最关键？']

export default function AskPage() {
  const router = useRouter()
  const gameId = router.params.id ?? ''
  const auth = useAuth()

  const [bundle, setBundle] = useState<GameBundle | null>(null)
  const [gameProgress, setGameProgress] = useState<GameProgress | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [remaining, setRemaining] = useState<number | null>(null)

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
        const saved = getOrCreateGameProgress(result.bundle)
        const history = saved.messages.length > 0 ? saved.messages : result.bundle.messages ?? []
        setBundle(result.bundle)
        setGameProgress(saved)
        setMessages(history)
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

  const applyProgress = (updater: (current: GameProgress) => GameProgress) => {
    setGameProgress(current => {
      if (!current) return current
      const next: GameProgress = { ...updater(current), updatedAt: new Date().toISOString() }
      saveGameProgress(next)
      return next
    })
  }

  if (loading) {
    return (
      <ScreenShell align='top'>
        <TopBar title='自由提问' onBack={goBack} />
        <LoadingState text='正在接通 AI 侦探…' />
      </ScreenShell>
    )
  }

  if (!bundle || !gameProgress) {
    return (
      <ScreenShell align='top'>
        <TopBar title='自由提问' onBack={goBack} />
        <EmptyState title='无法开始提问' description={error || '剧本缓存不可用。'} />
      </ScreenShell>
    )
  }

  const actNumber = Math.max(
    1,
    Math.min(5, Number(router.params.act) || gameProgress.actIndex + 1)
  )
  const actTitle = bundle.script.acts[actNumber - 1]?.title ?? `第 ${actNumber} 幕`
  const lastMessageId = messages.length > 0 ? `msg-${messages[messages.length - 1].id}` : ''

  if (bundle.game.status === 'finished' || gameProgress.status === 'finished') {
    return (
      <ScreenShell align='top'>
        <TopBar title='自由提问' onBack={goBack} />
        <EmptyState title='这场推理已经结束' description='对局已完结，可以到复盘页查看真相。' />
      </ScreenShell>
    )
  }

  const send = async (question: string) => {
    const content = question.trim()
    if (!content || sending) return
    if (gameProgress.status === 'finished') {
      setError('对局已结束，请到复盘页查看真相')
      return
    }

    const userMessage: ChatMessage = {
      id: `m_${Date.now()}`,
      role: 'user',
      content,
      createdAt: new Date().toISOString(),
      act: actNumber
    }
    const withUser = [...messages, userMessage].slice(-40)

    setMessages(withUser)
    setInput('')
    setSending(true)
    setError('')
    applyProgress(current => ({ ...current, messages: withUser, asked: current.asked + 1 }))

    try {
      const response = await apiAskGame(gameId, { question: content, actId: actNumber })
      setRemaining(response.remaining)
      const assistantMessage: ChatMessage = {
        id: `m_${Date.now()}_a`,
        role: 'assistant',
        content: response.answer,
        createdAt: new Date().toISOString(),
        act: actNumber
      }
      const next = [...withUser, assistantMessage].slice(-40)
      setMessages(next)
      applyProgress(current => ({ ...current, messages: next }))
    } catch (err) {
      setError(toErrorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <ScreenShell align='top' className='ask-page'>
      <TopBar title='自由提问' subtitle={bundle.script.title} onBack={goBack} />

      <View className='ask-page__meta'>
        <Text className='ask-page__act'>{actTitle}</Text>
        {auth.isMockMode ? <Text className='ask-page__mock'>本地 Mock 回答</Text> : null}
        {auth.isGuest ? <Text className='ask-page__guest'>游客每局最多 3 问</Text> : null}
        {remaining !== null ? <Text className='ask-page__guest'>剩余 {remaining} 问</Text> : null}
      </View>

      <PaperCard tone='night' className='ask-page__chat'>
        <ScrollView className='ask-page__scroll' scrollY scrollIntoView={lastMessageId} scrollWithAnimation>
          {messages.length === 0 ? (
            <Text className='ask-page__empty'>
              可以直接问人物、线索或时间线。AI 只会根据当前剧本回答，不会替你直接指认。
            </Text>
          ) : (
            messages.map(message => (
              <View
                key={message.id}
                id={`msg-${message.id}`}
                className={`ask-page__message ask-page__message--${message.role}`.trim()}
              >
                <Text className='ask-page__bubble'>{message.content}</Text>
              </View>
            ))
          )}
          {sending ? (
            <View className='ask-page__message ask-page__message--assistant'>
              <Text className='ask-page__bubble'>正在翻卷宗…</Text>
            </View>
          ) : null}
        </ScrollView>
      </PaperCard>

      <View className='ask-page__suggestions'>
        {SUGGESTIONS.map(suggestion => (
          <View key={suggestion} className='ask-page__suggestion' onClick={() => send(suggestion)}>
            <Text>{suggestion}</Text>
          </View>
        ))}
      </View>

      {error ? <Text className='ask-page__error'>{error}</Text> : null}

      <View className='ask-page__input-row'>
        <Input
          className='ask-page__input'
          value={input}
          placeholder='问点什么，例如：谁最可疑？'
          placeholderClass='ask-page__input-placeholder'
          confirmType='send'
          maxlength={120}
          onInput={event => setInput(event.detail.value)}
          onConfirm={() => send(input)}
        />
        <AppButton className='ask-page__send' size='compact' onClick={() => send(input)} disabled={sending || !input.trim()}>
          发送
        </AppButton>
      </View>

      <Text className='ask-page__footnote'>
        {auth.isMockMode
          ? '回答由剧本内容与关键词规则模拟；接入后端后由 /api/games/:id/ask 返回。'
          : '回答由服务端主持人按当前剧本与 actId 生成，不会直接剧透真凶。'}
      </Text>
    </ScreenShell>
  )
}
