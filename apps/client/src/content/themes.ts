import type { ThemePreset } from './types'

/** 预设题材：mock 与题材选择页共用，接入后端后可由 GET /api/themes 覆盖 */
export const themePresets: ThemePreset[] = [
  {
    id: 'fog-harbor',
    name: '雾港旅店',
    title: '雾港旅店',
    styles: ['本格推理', '情感沉浸', '轻喜剧'],
    tagline: '暴雨封港，302 房的钟停在 23:47',
    description: '民国港埠，一场持续七天的暴雨把旅店变成孤岛。富商死在反锁的房间里，每个人都有不在场证明。',
    tags: ['民国', '密室', '暴雨孤岛'],
    difficulty: '进阶',
    players: '1 人侦探',
    duration: '25–35 分钟',
    accent: 'ink'
  },
  {
    id: 'lunar-dock',
    name: '月面第七码头',
    title: '月面第七码头',
    styles: ['本格推理', '科幻悬疑', '暗黑悬疑'],
    tagline: '失压警报响过三次，只有一个人没有醒',
    description: '月球背面的货运码头，站长死在气闸旁。氧气、监控和权限日志，每一项都被人动过手脚。',
    tags: ['科幻', '太空', '失压事故'],
    difficulty: '烧脑',
    players: '1 人侦探',
    duration: '30–40 分钟',
    accent: 'lunar'
  },
  {
    id: 'last-metro',
    name: '末班地铁',
    title: '末班地铁',
    styles: ['本格推理', '情感沉浸', '轻喜剧'],
    tagline: '监控盲区的七分钟，直播间突然黑屏',
    description: '都市深夜，一名主播在末班车上失联。七分钟里没有画面、没有声音，只有一条被改过时间的代驾订单。',
    tags: ['都市', '监控盲区', '直播'],
    difficulty: '进阶',
    players: '1 人侦探',
    duration: '20–30 分钟',
    accent: 'neon'
  }
]

export function findTheme(themeId?: string): ThemePreset | undefined {
  return themeId ? themePresets.find(theme => theme.id === themeId) : undefined
}
