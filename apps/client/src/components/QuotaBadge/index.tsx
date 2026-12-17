import { Text, View } from '@tarojs/components'

import type { QuotaInfo } from '@/content'

import './index.scss'

interface QuotaBadgeProps {
  quota: QuotaInfo | null
  loading?: boolean
}

/** 每日额度胶囊 */
export default function QuotaBadge({ quota, loading = false }: QuotaBadgeProps) {
  return (
    <View className='quota-badge'>
      <Text className='quota-badge__label'>{quota?.scope === 'guest' ? '游客额度' : '今日额度'}</Text>
      <Text className='quota-badge__value'>
        {quota ? `${quota.remaining}/${quota.limit}` : loading ? '…' : '—'}
      </Text>
    </View>
  )
}
