import { Button } from '@tarojs/components'
import type { ReactNode } from 'react'

import './index.scss'

interface AppButtonProps {
  children: ReactNode
  variant?: 'primary' | 'ghost'
  disabled?: boolean
  className?: string
  onClick?: () => void
}

/** 全站统一按钮：主按钮金色、次按钮描边 */
export default function AppButton({
  children,
  variant = 'primary',
  disabled = false,
  className = '',
  onClick
}: AppButtonProps) {
  return (
    <Button
      className={`app-button app-button--${variant} ${className}`.trim()}
      hoverClass='app-button--pressed'
      hoverStayTime={80}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}
