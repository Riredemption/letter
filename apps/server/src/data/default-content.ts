import type { LetterContent } from '../domain/content.ts';

/**
 * 内置默认内容：结构与 letter 原型的 CONFIG 一一对应（5 个章节 + 终章 + 彩蛋）。
 *
 * 注意：
 * 1. 这里的文案沿用 letter 原型，属于私密内容；默认仅作骨架演示，正式部署建议用
 *    CONTENT_FILE 指向仓库外的 JSON 覆盖。
 * 2. 拼图图片不内置 Base64（原型的 jigsawImage 约 434KB），改为 imageUrl 字段；
 *    留空则由前端自绘占位图，避免真实照片进入仓库。
 */
export const DEFAULT_CONTENT: LetterContent = {
  meta: {
    title: 'a love letter',
    her: 'Dear.Yue',
    me: '害羞的暗恋者',
    version: 'v1',
    locale: 'zh-CN',
  },

  intro: {
    lines: [
      'This is a love letter from years, kept for a long time.',
      'I want to use my clumsy words to describe every frame in the river of time.',
      'Please be patient, and keep walking with me.',
    ],
    startNew: '开始拆信',
    startResume: '继续拆信',
    tipNew: '竖屏体验 · 六封信，大约十分钟',
    tipResume: '上次读到了第 {n} 封',
  },

  copy: {
    lockWrong: ['不急，再想想。', '不是这个数字，但它离我们也很近。', '错了也没关系，我一直等你。'],
    quizWrong: ['不是这个，不过这个答案我很喜欢。', '再想想那天的细节。', '差一点点。'],
    hintEmpty: '线索都用完了，答案就在我们之间。',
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
      letter:
        'Congratulations~ It is your birthday. It might be cheesy, but I am really glad to have meet you.',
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
          answer: 2,
        },
        {
          q: 'Have you ever thought about leaving me?',
          options: ['Never ~', 'One time ~', 'Beat me up ~', 'No comment'],
          answer: 0,
        },
      ],
      hints: ["You can't choose hit me ~!"],
      letter: "Aowu~~ So you do want a future with me, don't you~",
    },
    {
      id: 3,
      name: '侧影',
      kind: 'jigsaw',
      intro: '第三封信里夹着一张照片，只是它碎成了九块。',
      gridSize: 3,
      imageUrl: null,
      hints: ['Hugs & Fireworks', '先从四个角开始，再看接缝。'],
      letter: "Admit it~ You're also falling for me~",
    },
    {
      id: 4,
      name: '暗号',
      kind: 'lock',
      intro: '第四封信的密码，是我故意写得别扭的。',
      prompt: 'A full year of time together.',
      pin: '2021',
      hints: ['mountains', 'eat', '想一年，不是一天。'],
      letter: "I am really glad to meet you. It's my pleasure, and it's my luck! Dear Ms. Yue",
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
          answer: 0,
        },
        {
          q: '跨年那天，我们一定会做什么？',
          options: ['一起看烟花', '零点前就睡', '为吃什么吵一架', '不发表意见'],
          answer: 0,
        },
        {
          q: '如果能再多和你过一年，你选哪一年？',
          options: ['2021', '之后的每一年', '明年', '不发表意见'],
          answer: 1,
        },
      ],
      hints: ['这些答案，别人听了根本不懂。', '答错也没关系，我还是会笑。'],
      letter: '有些话别人听不懂，可我们每次都会笑。\n世界很大，我们有自己的词典。',
    },
  ],

  finalLetter:
    '{her}：\n\n' +
    'This is a love letter from years — kept for a long time, written in clumsy words, trying to describe every frame in the river of time.\n\n' +
    "We met on a birthday. We ate, we climbed mountains, we watched fireworks on New Year's Eve. Piece by piece, you became part of every year of my life.\n\n" +
    'I am really glad to have met you. It is my pleasure, and it is my luck.\n\n' +
    '我们会生活在彼此的人生中陪伴对方，直至生命的尽头。\n\n' +
    '——{me}',

  egg: '第七封，那封我一直没敢放进盒子里的信：\n\n我想一直给你写信——接下来的每一年，直到很久很久以后。',
};
