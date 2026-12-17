import { Text, View } from '@tarojs/components'

import AppButton from '../AppButton'

import './index.scss'

interface EmptyStateProps {
  title: string
  description?: string
  actionLabel?: string
  onAction?: () => void
}

export default function EmptyState({ title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <View className='empty-state'>
      <Text className='empty-state__mark'>✶</Text>
      <Text className='empty-state__title'>{title}</Text>
      {description ? <Text className='empty-state__desc'>{description}</Text> : null}
      {actionLabel && onAction ? (
        <AppButton className='empty-state__action' variant='ghost' size='compact' onClick={onAction}>
          {actionLabel}
        </AppButton>
      ) : null}
    </View>
  )
}
