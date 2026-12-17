import { Button } from '@tarojs/components'
import type { ReactNode } from 'react'

import './index.scss'

interface AppButtonProps {
  children: ReactNode
  variant?: 'primary' | 'ghost' | 'danger'
  size?: 'normal' | 'compact'
  disabled?: boolean
  className?: string
  onClick?: () => void
}

/** 全站按钮：金色主操作、描边次操作、绛红危险操作 */
export default function AppButton({
  children,
  variant = 'primary',
  size = 'normal',
  disabled = false,
  className = '',
  onClick
}: AppButtonProps) {
  return (
    <Button
      className={`app-button app-button--${variant} app-button--${size} ${className}`.trim()}
      hoverClass='app-button--pressed'
      hoverStayTime={80}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}
