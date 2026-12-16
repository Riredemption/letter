import { Image, Text, View } from '@tarojs/components'

import type { JigsawChapter } from '@/content'

import AppButton from '../AppButton'

import './index.scss'

interface JigsawPuzzleProps {
  chapter: JigsawChapter
  note: string
  actionLabel: string
  onSolved: () => void
}

/**
 * 九宫格拼图占位：不复制原型里 434KB 的 Base64，
 * 配了 imageUrl 就展示底图，没配则展示占位方格。
 */
export default function JigsawPuzzle({ chapter, note, actionLabel, onSolved }: JigsawPuzzleProps) {
  const gridSize = chapter.gridSize && chapter.gridSize > 1 ? chapter.gridSize : 3
  const tiles = Array.from({ length: gridSize * gridSize })
  const tileSize = `${100 / gridSize}%`

  return (
    <View className='jigsaw-puzzle'>
      <View className='jigsaw-puzzle__frame'>
        <View className='jigsaw-puzzle__stage'>
          {chapter.imageUrl ? (
            <Image className='jigsaw-puzzle__image' src={chapter.imageUrl} mode='aspectFill' />
          ) : (
            <View className='jigsaw-puzzle__grid'>
              {tiles.map((_, index) => (
                <View key={index} className='jigsaw-puzzle__tile' style={{ width: tileSize, height: tileSize }}>
                  <Text className='jigsaw-puzzle__tile-text'>✦</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>

      <Text className='jigsaw-puzzle__note'>{note}</Text>
      <AppButton className='jigsaw-puzzle__action' onClick={onSolved}>
        {actionLabel}
      </AppButton>
    </View>
  )
}
