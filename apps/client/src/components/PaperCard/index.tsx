import { View } from '@tarojs/components'
import type { PropsWithChildren } from 'react'

import './index.scss'

interface PaperCardProps {
  className?: string
  tone?: 'paper' | 'night'
}

/** 内容卡面：paper 用于阅读正文，night 用于暗色交互面板 */
export default function PaperCard({ children, className = '', tone = 'paper' }: PropsWithChildren<PaperCardProps>) {
  return (
    <View className={`paper-card paper-card--${tone} ${className}`.trim()}>{children}</View>
  )
}
