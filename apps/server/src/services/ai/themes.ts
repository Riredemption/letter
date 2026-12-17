export interface ThemeDefinition {
  id: string;
  name: string;
  description: string;
  styles: string[];
  /** 给 AI 的世界观提示词，限定在安全、非血腥的推理题材内 */
  world: string;
}

/**
 * 预设题材：前端 GET /api/themes 直接展示，开局时只能从这里选，
 * 避免玩家自由输入题材造成提示词注入或越界内容。
 */
export const THEMES: ThemeDefinition[] = [
  {
    id: 'mansion',
    name: '民国宅邸',
    description: '雨夜的老宅、失踪的家主与各怀心事的宾客。',
    styles: ['本格推理', '情感沉浸', '轻喜剧', '暗黑悬疑'],
    world: '1930 年代江南宅邸，家族宴会当夜家主失踪，宾客各有秘密。',
  },
  {
    id: 'cruise',
    name: '远洋游轮',
    description: '封闭航程中的失窃案，所有乘客都有不在场证明。',
    styles: ['本格推理', '情感沉浸', '轻喜剧', '暗黑悬疑'],
    world: '一艘横跨大洋的豪华游轮，航行第五天发生密室失窃，无人能离船。',
  },
  {
    id: 'campus',
    name: '校园旧事',
    description: '毕业十年后的同学会，翻出一封没有寄出的信。',
    styles: ['青春治愈', '本格推理', '情感沉浸', '轻喜剧'],
    world: '一所南方中学的百年校庆，旧社团活动室里藏着十年前的秘密。',
  },
  {
    id: 'snow',
    name: '雪山旅馆',
    description: '暴雪封山，旅馆里的客人一个接一个说谎。',
    styles: ['本格推理', '暗黑悬疑', '情感沉浸', '轻喜剧'],
    world: '雪山深处的家族旅馆，暴雪切断道路，停电后的清晨发现关键物品失窃。',
  },
  {
    id: 'theater',
    name: '剧院魅影',
    description: '首演之夜，主演失踪，后台人人自危。',
    styles: ['本格推理', '情感沉浸', '轻喜剧', '暗黑悬疑'],
    world: '老牌剧院的新剧首演夜，主演在幕间休息后失踪，化妆间留有奇怪记号。',
  },
  {
    id: 'cyber',
    name: '赛博都市',
    description: '霓虹雨夜，一段被删除的记忆在楼宇间流转。',
    styles: ['科幻悬疑', '本格推理', '情感沉浸', '轻喜剧'],
    world: '近未来的高密度都市，一名记忆修复师发现自己的客户记录被人为篡改。',
  },
];

export function findTheme(themeId: string): ThemeDefinition | null {
  return THEMES.find((theme) => theme.id === themeId) ?? null;
}

export function themeCatalog(): Array<Omit<ThemeDefinition, 'world'>> {
  return THEMES.map(({ world: _world, ...rest }) => rest);
}
