import { Button, Text, View } from '@tarojs/components'
import { useEffect, useRef, useState } from 'react'

import type { QuizChapter } from '@/content'
import { formatText } from '@/utils/format'

import './index.scss'

interface QuizPuzzleProps {
  chapter: QuizChapter
  wrongMessages: string[]
  countTemplate: string
  onSolved: () => void
}

/** 问答关：逐题作答，答错可重选，全部答对后通关 */
export default function QuizPuzzle({ chapter, wrongMessages, countTemplate, onSolved }: QuizPuzzleProps) {
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState(-1)
  const [message, setMessage] = useState('')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    setIndex(0)
    setPicked(-1)
    setMessage('')
    return clearTimer
  }, [chapter.id])

  useEffect(() => clearTimer, [])

  const total = chapter.questions.length
  const question = chapter.questions[index]
  const solvedThisQuestion = picked === question.answer

  const choose = (optionIndex: number) => {
    if (solvedThisQuestion) return

    if (optionIndex !== question.answer) {
      setPicked(optionIndex)
      setMessage(wrongMessages.length > 0 ? wrongMessages[Math.floor(Math.random() * wrongMessages.length)] : '')
      return
    }

    setPicked(optionIndex)
    setMessage('')
    clearTimer()
    timerRef.current = setTimeout(() => {
      if (index + 1 >= total) {
        onSolved()
        return
      }
      setIndex(current => current + 1)
      setPicked(-1)
    }, 420)
  }

  return (
    <View className='quiz-puzzle'>
      <Text className='quiz-puzzle__count'>{formatText(countTemplate, { current: index + 1, total })}</Text>
      <Text className='quiz-puzzle__question'>{question.q}</Text>

      <View className='quiz-puzzle__options'>
        {question.options.map((option, optionIndex) => {
          const stateClass =
            picked === optionIndex ? (optionIndex === question.answer ? 'is-right' : 'is-wrong') : ''
          return (
            <Button
              key={option}
              className={`quiz-puzzle__option ${stateClass}`.trim()}
              hoverClass='quiz-puzzle__option--pressed'
              onClick={() => choose(optionIndex)}
            >
              {option}
            </Button>
          )
        })}
      </View>

      <Text className='quiz-puzzle__message'>{message}</Text>
    </View>
  )
}
