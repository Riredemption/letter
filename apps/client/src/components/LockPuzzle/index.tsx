import { Button, Text, View } from '@tarojs/components'
import { useEffect, useRef, useState } from 'react'

import type { LockChapter } from '@/content'

import './index.scss'

interface LockPuzzleProps {
  chapter: LockChapter
  wrongMessages: string[]
  clearLabel: string
  backspaceLabel: string
  noteLabel: string
  onSolved: () => void
}

const KEY_ROWS: string[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9']
]

type LockStatus = 'idle' | 'wrong' | 'ok'

/** 数字密码锁：输满位数自动校验，错误时抖动并清空 */
export default function LockPuzzle({
  chapter,
  wrongMessages,
  clearLabel,
  backspaceLabel,
  noteLabel,
  onSolved
}: LockPuzzleProps) {
  const [value, setValue] = useState('')
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<LockStatus>('idle')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    setValue('')
    setMessage('')
    setStatus('idle')
    return clearTimer
  }, [chapter.id])

  useEffect(() => clearTimer, [])

  const submit = (input: string) => {
    if (input === chapter.pin) {
      setStatus('ok')
      setMessage('')
      clearTimer()
      timerRef.current = setTimeout(onSolved, 360)
      return
    }

    setStatus('wrong')
    setMessage(wrongMessages.length > 0 ? wrongMessages[Math.floor(Math.random() * wrongMessages.length)] : '')
    clearTimer()
    timerRef.current = setTimeout(() => {
      setValue('')
      setStatus('idle')
    }, 420)
  }

  const press = (key: string) => {
    if (status === 'ok') return
    clearTimer()
    // 抖动等待期内再按键时，从空密码重新输入，避免卡在满位状态
    const base = status === 'wrong' ? '' : value
    setStatus('idle')
    setMessage('')

    if (key === 'clear') {
      setValue('')
      return
    }
    if (key === 'backspace') {
      setValue(base.slice(0, -1))
      return
    }
    if (base.length >= chapter.pin.length) return

    const next = base + key
    setValue(next)
    if (next.length === chapter.pin.length) submit(next)
  }

  return (
    <View className='lock-puzzle'>
      <Text className='lock-puzzle__prompt'>{chapter.prompt}</Text>

      <View className={`lock-puzzle__dots ${status === 'wrong' ? 'is-wrong' : ''} ${status === 'ok' ? 'is-ok' : ''}`.trim()}>
        {Array.from({ length: chapter.pin.length }).map((_, index) => (
          <View key={index} className={`lock-puzzle__dot ${index < value.length ? 'is-on' : ''}`.trim()} />
        ))}
      </View>

      <View className='lock-puzzle__keypad'>
        {KEY_ROWS.reduce<string[]>((all, row) => all.concat(row), []).map(key => (
          <Button
            key={key}
            className='lock-puzzle__key'
            hoverClass='lock-puzzle__key--pressed'
            onClick={() => press(key)}
          >
            {key}
          </Button>
        ))}
        <Button
          className='lock-puzzle__key lock-puzzle__key--small'
          hoverClass='lock-puzzle__key--pressed'
          onClick={() => press('clear')}
        >
          {clearLabel}
        </Button>
        <Button className='lock-puzzle__key' hoverClass='lock-puzzle__key--pressed' onClick={() => press('0')}>
          0
        </Button>
        <Button
          className='lock-puzzle__key lock-puzzle__key--small'
          hoverClass='lock-puzzle__key--pressed'
          onClick={() => press('backspace')}
        >
          {backspaceLabel}
        </Button>
      </View>

      <Text className='lock-puzzle__note'>{noteLabel}</Text>
      <Text className={`lock-puzzle__message ${status === 'wrong' ? 'is-wrong' : ''}`.trim()}>{message}</Text>
    </View>
  )
}
