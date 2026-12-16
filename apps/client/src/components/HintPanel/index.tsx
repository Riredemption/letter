import { Button, Text, View } from '@tarojs/components'

import './index.scss'

interface HintPanelProps {
  hints: string[]
  hintLabel: string
  emptyLabel: string
  exhausted: boolean
  onReveal: () => void
}

/** 提示区：每次点一下多揭示一条，用完显示兜底文案 */
export default function HintPanel({ hints, hintLabel, emptyLabel, exhausted, onReveal }: HintPanelProps) {
  return (
    <View className='hint-panel'>
      <View className='hint-panel__row'>
        {exhausted ? (
          <Text className='hint-panel__empty'>{emptyLabel}</Text>
        ) : (
          <Button className='hint-panel__action' hoverClass='hint-panel__action--pressed' onClick={onReveal}>
            {hintLabel}
          </Button>
        )}
      </View>
      {hints.length > 0 && (
        <View className='hint-panel__list'>
          {hints.map((hint, index) => (
            <Text key={`${index}-${hint}`} className='hint-panel__text'>
              · {hint}
            </Text>
          ))}
        </View>
      )}
    </View>
  )
}
