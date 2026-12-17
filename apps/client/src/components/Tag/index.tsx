import { Text } from '@tarojs/components'
import type { ReactNode } from 'react'

import './index.scss'

interface TagProps {
  children: ReactNode
  tone?: 'gold' | 'crimson' | 'jade' | 'muted'
  className?: string
}

export default function Tag({ children, tone = 'muted', className = '' }: TagProps) {
  return <Text className={`tag tag--${tone} ${className}`.trim()}>{children}</Text>
}
