import type { LetterContent } from './types'

/**
 * 全站内容配置（对应 letter/index.html 的 CONFIG）。
 * 页面只消费这里的数据，不写死文案；正式接入后端后可整份由 GET /api/content 下发。
 * 注意：这里不包含拼图 Base64 素材，拼图关使用占位九宫格。
 */
export const letterContent: LetterContent = {
  version: 1,
  meta: {
    title: 'a love letter',
    her: 'Dear.Yue',
    me: 'Yours'
  },
  flow: {
    order: ['intro', 'stage', 'unlock', 'archive', 'final'],
    routes: {
      intro: { route: '/pages/index/index', title: '开场' },
      stage: { route: '/pages/chapter/index', title: '拆信' },
      unlock: { route: '/pages/unlock/index', title: '这一封' },
      archive: { route: '/pages/archive/index', title: '信匣' },
      final: { route: '/pages/final/index', title: '终章' }
    }
  },
  intro: {
    seal: '✉',
    lines: [
      'This is a love letter from years, kept for a long time.',
      'I want to use my clumsy words to describe every frame in the river of time.',
      'Please be patient, and keep walking with me.'
    ],
    startNew: '开始拆信',
    startResume: '继续拆信',
    restart: '从头开始',
    tipNew: '竖屏体验 · 五封信，大约十分钟',
    tipResume: '上次读到了第 {n} 封',
    tipFinished: '这封信已经读完了，可以再读一遍'
  },
  ui: {
    loading: '正在拆信…',
    chapterLabel: '第 {n} 封 · {name}',
    archiveEntry: '信匣',
    hintAction: '给我一点提示',
    lockNote: '四位数字，慢慢想',
    keypadClear: '清空',
    keypadBackspace: '删除',
    quizCount: '{current} / {total}',
    jigsawNote: '拼图素材尚未接入，这里先保留九宫格占位；接入图片后可直接替换本关视觉。',
    jigsawAction: '完成拼图（占位）',
    unlockStamp: '✶',
    unlockTitle: '第 {n} 封 · {name}',
    unlockAction: '收下这封信',
    archiveTitle: '已经收下的信',
    archiveEmpty: '信匣还是空的，先去拆第一封吧。',
    archiveClose: '合上信匣',
    finalTitle: '终章 · 落款',
    finalRestart: '重新拆信',
    finalArchive: '回看信匣',
    chapterMissing: '这封信暂时找不到了，回到开场重新开始吧。'
  },
  copy: {
    lockWrong: ['不急，再想想。', '不是这个数字，但它离我们也很近。', '错了也没关系，我一直等你。'],
    quizWrong: ['不是这个，不过这个答案我很喜欢。', '再想想那天的细节。', '差一点点。'],
    hintEmpty: '线索都用完了，答案就在我们之间。'
  },
  chapters: [
    {
      id: 1,
      name: '起笔',
      kind: 'lock',
      intro: '第一封信还锁着。我走进你人生的那一刻，比信里的字更重要。',
      prompt: 'Back then, you were fifteen, and I was thirteen.',
      pin: '1017',
      hints: ['Think of your home.', 'There is a dragon...', 'A cake, with candles on it.'],
      letter: 'Congratulations~ It is your birthday. It might be cheesy, but I am really glad to have meet you.'
    },
    {
      id: 2,
      name: '初见',
      kind: 'quiz',
      intro: '第二封信写在我们认识之后。那天的字迹有点乱。',
      questions: [
        {
          q: 'In the second chapter, are you glad when we are together?',
          options: ['Beat me up ~', 'Say love with me ~', 'Want to continue with our future ~', 'No comment'],
          answer: 2
        },
        {
          q: 'Have you ever thought about leaving me?',
          options: ['Never ~', 'One time ~', 'Beat me up ~', 'No comment'],
          answer: 0
        }
      ],
      hints: ["You can't choose hit me ~!"],
      letter: 'Aowu~~ So you do want a future with me, don’t you~'
    },
    {
      id: 3,
      name: '侧影',
      kind: 'jigsaw',
      intro: '第三封信里夹着一张照片，只是它碎成了九块。',
      hints: ['Hugs & Fireworks', '先从四个角开始，再看接缝。'],
      letter: 'Admit it~ You’re also falling for me~'
    },
    {
      id: 4,
      name: '暗号',
      kind: 'lock',
      intro: '第四封信的密码，是我故意写得别扭的。',
      prompt: 'A full year of time together.',
      pin: '2021',
      hints: ['mountains', 'eat', '想一年，不是一天。'],
      letter: 'I am really glad to meet you. It’s my pleasure, and it’s my luck! Dear Ms. Yue'
    },
    {
      id: 5,
      name: '只有你懂',
      kind: 'quiz',
      intro: '第五封信没有署名，因为只有你答得上来。',
      questions: [
        {
          q: '我说「aowu~」的时候，其实是在说什么？',
          options: ['想你了', '我饿了', '我困了', '不发表意见'],
          answer: 0
        },
        {
          q: '跨年那天，我们一定会做什么？',
          options: ['一起看烟花', '零点前就睡', '为吃什么吵一架', '不发表意见'],
          answer: 0
        },
        {
          q: '如果能再多和你过一年，你选哪一年？',
          options: ['2021', '之后的每一年', '明年', '不发表意见'],
          answer: 1
        }
      ],
      hints: ['这些答案，别人听了根本不懂。', '答错也没关系，我还是会笑。'],
      letter: '有些话别人听不懂，可我们每次都会笑。\n世界很大，我们有自己的词典。'
    }
  ],
  finalLetter:
    '{her}：\n\n' +
    'This is a love letter from years — kept for a long time, written in clumsy words, trying to describe every frame in the river of time.\n\n' +
    'We met on a birthday. We ate, we climbed mountains, we watched fireworks on New Year’s Eve. Piece by piece, you became part of every year of my life.\n\n' +
    'I am really glad to have met you. It is my pleasure, and it is my luck.\n\n' +
    '我们会生活在彼此的人生中陪伴对方，直至生命的尽头。\n\n' +
    '——{me}',
  egg: {
    text: '第七封，那封我一直没敢放进盒子里的信：\n\n我想一直给你写信——接下来的每一年，直到很久很久以后。',
    hint: '按住这颗星，久一点',
    closeLabel: '收好这句话'
  }
}
