import { View } from '@tarojs/components'
import type { PropsWithChildren } from 'react'

import './index.scss'

interface ScreenShellProps {
  className?: string
  /** center 用于开场/终章，top 用于列表与长内容页 */
  align?: 'center' | 'top'
}

/** 竖屏页面外壳：安全区、最大宽度与纵向布局 */
export default function ScreenShell({ children, className = '', align = 'center' }: PropsWithChildren<ScreenShellProps>) {
  return (
    <View className={`screen-shell ${align === 'top' ? 'is-top' : 'is-center'} ${className}`.trim()}>
      <View className='screen-shell__body'>{children}</View>
    </View>
  )
}
