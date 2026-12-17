import { Text, View } from '@tarojs/components'

import AppButton from '@/components/AppButton'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import Tag from '@/components/Tag'
import TopBar from '@/components/TopBar'
import { useAuth } from '@/hooks/useAuth'
import { goBack } from '@/utils/navigation'

import './index.scss'

const PLANNED = [
  '剧本包管理：新建题材、上下架、替换 AI 生成提示词',
  '用户与额度：查看每日额度消耗、手动补发',
  '对局审查：按用户 / 剧本检索记录，定位异常问答',
  '内容安全：敏感词与 AI 回复抽样复核'
]

export default function AdminPage() {
  const auth = useAuth()

  return (
    <ScreenShell align='top' className='admin-page'>
      <TopBar title='管理员入口' subtitle='占位页 · 待接入权限' onBack={goBack} />

      <PaperCard tone='night' className='admin-page__hero'>
        <View className='admin-page__hero-head'>
          <Tag tone='crimson'>ADMIN</Tag>
          <Tag tone={auth.user?.role === 'admin' ? 'jade' : 'muted'}>
            {auth.user?.role === 'admin' ? '当前为管理员' : '当前无管理员权限'}
          </Tag>
        </View>
        <Text className='admin-page__title'>后台还没有开门</Text>
        <Text className='admin-page__desc'>
          这里预留管理员入口与页面骨架。真实权限应由后端根据 role / RBAC 校验，前端只做入口与展示，不能作为安全边界。
        </Text>
      </PaperCard>

      <View className='admin-page__section'>
        <Text className='admin-page__section-title'>规划中的能力</Text>
        {PLANNED.map(item => (
          <View key={item} className='admin-page__row'>
            <Text className='admin-page__bullet'>·</Text>
            <Text className='admin-page__row-text'>{item}</Text>
          </View>
        ))}
      </View>

      <View className='admin-page__section'>
        <Text className='admin-page__section-title'>接入建议</Text>
        <Text className='admin-page__note'>
          新增 /api/admin/* 接口，统一要求 role=admin；前端在 GET /api/me 返回 role 后再放开入口。当前页面可安全保留为占位，不影响主流程。
        </Text>
      </View>

      <AppButton className='admin-page__back' variant='ghost' onClick={goBack}>
        返回上一页
      </AppButton>
    </ScreenShell>
  )
}
