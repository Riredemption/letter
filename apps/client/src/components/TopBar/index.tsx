import { Button, Text, View } from '@tarojs/components'
import type { ReactNode } from 'react'

import './index.scss'

interface TopBarProps {
  title: string
  subtitle?: string
  onBack?: () => void
  right?: ReactNode
}

/** 页面顶栏：返回、标题与右侧操作 */
export default function TopBar({ title, subtitle, onBack, right }: TopBarProps) {
  return (
    <View className='top-bar'>
      {onBack ? (
        <Button className='top-bar__back' hoverClass='top-bar__back--pressed' onClick={onBack}>
          ‹
        </Button>
      ) : (
        <View className='top-bar__spacer' />
      )}

      <View className='top-bar__titles'>
        <Text className='top-bar__title'>{title}</Text>
        {subtitle ? <Text className='top-bar__subtitle'>{subtitle}</Text> : null}
      </View>

      <View className='top-bar__right'>{right}</View>
    </View>
  )
}
