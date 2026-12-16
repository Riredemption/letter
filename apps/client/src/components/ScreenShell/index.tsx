import { View } from '@tarojs/components'
import type { PropsWithChildren } from 'react'

import './index.scss'

interface ScreenShellProps {
  className?: string
}

/** 竖屏页面外壳：负责安全区、垂直居中和内容最大宽度 */
export default function ScreenShell({ children, className = '' }: PropsWithChildren<ScreenShellProps>) {
  return (
    <View className={`screen-shell ${className}`.trim()}>
      <View className='screen-shell__body'>{children}</View>
    </View>
  )
}
