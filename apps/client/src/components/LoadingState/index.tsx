import { Text } from '@tarojs/components'

import './index.scss'

export default function LoadingState({ text = '正在整理卷宗…' }: { text?: string }) {
  return <Text className='loading-state'>{text}</Text>
}
