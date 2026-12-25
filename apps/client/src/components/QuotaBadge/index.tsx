import { Text, View } from '@tarojs/components'

import type { QuotaInfo } from '@/content'

import './index.scss'

interface QuotaBadgeProps {
  quota: QuotaInfo | null
  loading?: boolean
}

/** 每日额度胶囊：游客与账号使用不同文案，unlimited 显示不限 */
export default function QuotaBadge({ quota, loading = false }: QuotaBadgeProps) {
  const label = quota?.scope === 'guest' ? '游客试玩' : '今日额度'
  const value = quota ? (quota.unlimited ? '不限' : `${quota.remaining}/${quota.limit}`) : loading ? '…' : '—'
  return (
    <View className='quota-badge'>
      <Text className='quota-badge__label'>{label}</Text>
      <Text className='quota-badge__value'>{value}</Text>
    </View>
  )
}
