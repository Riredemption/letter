import { Text, View } from '@tarojs/components'
import { Component, type ReactNode } from 'react'

import './index.scss'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

/** 页面局部错误边界：数据结构异常时展示兜底文案，不白屏 */
export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error): void {
    console.warn('[boundary] 页面渲染失败', error)
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <View className='error-boundary'>
          <Text className='error-boundary__title'>档案渲染失败</Text>
          <Text className='error-boundary__desc'>数据格式异常，请返回上一页后重新进入。</Text>
        </View>
      )
    }
    return this.props.children
  }
}
