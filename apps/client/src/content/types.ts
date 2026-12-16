/** 屏幕 key：与 src/app.config.ts 的页面一一对应，egg 是终章内的浮层 */
export type ScreenKey = 'intro' | 'stage' | 'unlock' | 'archive' | 'final'

export interface ScreenRoute {
  /** Taro 页面路径，需与 app.config.ts 的 pages 保持一致 */
  route: string
  title: string
}

/** 屏幕流程：order 描述主流程顺序，routes 提供跳转地址 */
export interface FlowConfig {
  order: ScreenKey[]
  routes: Record<ScreenKey, ScreenRoute>
}

export type ChapterKind = 'lock' | 'quiz' | 'jigsaw'

export interface ChapterBase {
  id: number
  name: string
  kind: ChapterKind
  /** 关卡引导语 */
  intro: string
  /** 通关后拆开的那封信 */
  letter: string
  /** 逐条揭示的提示，顺序即难度 */
  hints: string[]
}

export interface LockChapter extends ChapterBase {
  kind: 'lock'
  prompt: string
  /** 数字密码，长度决定输入位数 */
  pin: string
}

export interface QuizQuestion {
  q: string
  options: string[]
  /** 正确选项下标 */
  answer: number
}

export interface QuizChapter extends ChapterBase {
  kind: 'quiz'
  questions: QuizQuestion[]
}

export interface JigsawChapter extends ChapterBase {
  kind: 'jigsaw'
  /** 拼图底图地址；留空则使用占位九宫格，避免把大体积 Base64 塞进仓库 */
  imageUrl?: string
  /** 九宫格边长，默认 3 */
  gridSize?: number
}

export type Chapter = LockChapter | QuizChapter | JigsawChapter

export interface IntroConfig {
  seal: string
  lines: string[]
  startNew: string
  startResume: string
  restart: string
  tipNew: string
  /** 支持 {n} 占位符 */
  tipResume: string
  tipFinished: string
}

/** 页面上的固定文案，同样收在配置里，页面不写死 */
export interface UiCopy {
  loading: string
  chapterLabel: string
  archiveEntry: string
  hintAction: string
  lockNote: string
  keypadClear: string
  keypadBackspace: string
  quizCount: string
  jigsawNote: string
  jigsawAction: string
  unlockStamp: string
  unlockTitle: string
  unlockAction: string
  archiveTitle: string
  archiveEmpty: string
  archiveClose: string
  finalTitle: string
  finalRestart: string
  finalArchive: string
  chapterMissing: string
}

export interface CopyConfig {
  lockWrong: string[]
  quizWrong: string[]
  hintEmpty: string
}

export interface EggConfig {
  text: string
  hint: string
  closeLabel: string
}

export interface LetterMeta {
  title: string
  her: string
  me: string
}

export interface LetterContent {
  /** 内容版本号，便于后端与她端缓存比对 */
  version: number
  meta: LetterMeta
  flow: FlowConfig
  intro: IntroConfig
  ui: UiCopy
  copy: CopyConfig
  chapters: Chapter[]
  /** 支持 {her} / {me} 占位符 */
  finalLetter: string
  egg: EggConfig
}
