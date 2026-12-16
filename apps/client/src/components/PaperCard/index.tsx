import { View } from '@tarojs/components'
import type { PropsWithChildren } from 'react'

import './index.scss'

interface PaperCardProps {
  className?: string
}

/** 信纸卡面 */
export default function PaperCard({ children, className = '' }: PropsWithChildren<PaperCardProps>) {
  return <View className={`paper-card ${className}`.trim()}>{children}</View>
}
