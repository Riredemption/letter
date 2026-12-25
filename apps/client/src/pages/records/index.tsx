import { Text, View } from '@tarojs/components'
import { useDidShow } from '@tarojs/taro'
import { useCallback, useEffect, useState } from 'react'

import EmptyState from '@/components/EmptyState'
import ErrorBoundary from '@/components/ErrorBoundary'
import LoadingState from '@/components/LoadingState'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import Tag from '@/components/Tag'
import TopBar from '@/components/TopBar'
import type { GameRecord } from '@/content'
import { loadGameRecords, type DataSource } from '@/services/game'
import { toErrorMessage } from '@/services/http'
import { formatDate } from '@/utils/date'
import { goBack, pushScreen, replaceScreen } from '@/utils/navigation'
import { routes } from '@/utils/routes'

import './index.scss'

export default function RecordsPage() {
  const [records, setRecords] = useState<GameRecord[]>([])
  const [source, setSource] = useState<DataSource>('remote')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const result = await loadGameRecords()
      setRecords(result.records)
      setSource(result.source)
    } catch (err) {
      setError(toErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useDidShow(() => {
    void load()
  })

  const openRecord = (record: GameRecord) => {
    if (record.status === 'finished') {
      pushScreen(routes.result, { id: record.id })
      return
    }
    pushScreen(routes.game, { id: record.id })
  }

  return (
    <ScreenShell align='top' className='records-page'>
      <TopBar
        title='对局记录'
        subtitle={source === 'local' ? '本地档案（Mock / 断网回退）' : '账号下的推理档案'}
        onBack={goBack}
      />

      {loading ? (
        <LoadingState text='正在调取档案…' />
      ) : error ? (
        <EmptyState
          title='档案读取失败'
          description={error}
          actionLabel='重新加载'
          onAction={() => {
            setLoading(true)
            void load()
          }}
        />
      ) : records.length === 0 ? (
        <EmptyState
          title='还没有对局记录'
          description="完成第一场剧本后，这里会留下你的指认与得分。"
          actionLabel='去选一个题材'
          onAction={() => replaceScreen(routes.themes)}
        />
      ) : (
        <ErrorBoundary>
          <View className='records-page__list'>
            {records.map(record => (
              <PaperCard
                key={record.id}
                tone='night'
                className='records-page__item'
              >
                <View onClick={() => openRecord(record)}>
                  <View className='records-page__head'>
                    <Text className='records-page__title'>{record.title}</Text>
                    <Tag tone={record.status === 'finished' ? 'jade' : 'gold'}>
                      {record.status === 'finished' ? '已完结' : '进行中'}
                    </Tag>
                  </View>
                  <Text className='records-page__meta'>
                    {record.themeTitle} · 第 {record.actReached} / 5 幕 ·{' '}
                    {formatDate(record.finishedAt ?? record.createdAt)}
                  </Text>
                  <View className='records-page__foot'>
                    {record.status === 'finished' ? (
                      <>
                        <Text className='records-page__score'>
                          {typeof record.score === 'number' ? `${record.score} 分` : '复盘待同步'}
                        </Text>
                        {typeof record.correct === 'boolean' ? (
                          <Text className={`records-page__verdict ${record.correct ? 'is-correct' : 'is-wrong'}`}>
                            {record.correct ? '指认正确' : '指认错误'}
                          </Text>
                        ) : null}
                      </>
                    ) : (
                      <Text className='records-page__continue'>继续推理 ›</Text>
                    )}
                  </View>
                </View>
              </PaperCard>
            ))}
          </View>
        </ErrorBoundary>
      )}
    </ScreenShell>
  )
}
