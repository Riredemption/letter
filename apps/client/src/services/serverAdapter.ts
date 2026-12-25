import type {
  Act,
  ActKind,
  AskResponse,
  AuthResponse,
  CharacterCard,
  ChatMessage,
  Clue,
  FinishResponse,
  GameBundle,
  GameSummary,
  QuotaInfo,
  ReviewResult,
  ScriptPack,
  ScriptTruth,
  SearchSpot,
  Testimony,
  ThemePreset,
  UserProfile
} from '@/content'
import type { GameProgress } from '@/store/progress'

type Raw = Record<string, unknown>

const THEME_NAMES: Record<string, string> = {
  mansion: '民国宅邸',
  cruise: '远洋游轮',
  campus: '校园旧事',
  snow: '雪山旅馆',
  theater: '剧院魅影',
  cyber: '赛博都市'
}

const ACT_KINDS: ActKind[] = ['opening', 'investigation', 'discussion', 'investigation', 'accusation']
const ACT_LABELS = ['入局', '初勘现场', '众声喧哗', '暗流再探', '指认真凶']

function record(value: unknown): Raw {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function number(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function bool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

function textArray(value: unknown): string[] {
  return array(value).filter((item): item is string => typeof item === 'string' && item.trim() !== '')
}

function clampAct(value: number): number {
  return Math.max(1, Math.min(5, Math.round(value)))
}

/** 服务端 PublicUser → 客户端用户（member 映射为 user） */
export function mapUser(value: unknown): UserProfile {
  const raw = record(value)
  const id = text(raw.id, 'unknown')
  return {
    id,
    nickname: text(raw.nickname) || `侦探 ${id.slice(0, 4)}`,
    avatarUrl: text(raw.avatarUrl) || undefined,
    provider: raw.provider === 'mock' ? 'mock' : 'wechat',
    role: raw.role === 'admin' ? 'admin' : 'user',
    status: text(raw.status) || undefined,
    openidMasked: text(raw.openidMasked) || undefined,
    createdAt: text(raw.createdAt) || undefined
  }
}

/** 登录 / 刷新响应：服务端用 accessExpiresAt ISO，Mock 用 expiresIn 秒 */
export function mapAuthResponse(value: unknown, fallbackUser?: UserProfile | null): AuthResponse {
  const raw = record(value)
  const parsedUser = raw.user ? mapUser(raw.user) : null
  const fallbackNickname = fallbackUser?.nickname ?? ''
  const user = parsedUser
    ? {
        ...parsedUser,
        // 服务端 nickname 可为 null，刷新时保留本地展示名
        nickname:
          parsedUser.nickname.startsWith('侦探 ') && fallbackNickname
            ? fallbackNickname
            : parsedUser.nickname,
        avatarUrl: parsedUser.avatarUrl ?? fallbackUser?.avatarUrl
      }
    : fallbackUser ?? null
  if (!user) throw new Error('登录响应缺少用户信息')
  return {
    user,
    accessToken: text(raw.accessToken),
    refreshToken: text(raw.refreshToken),
    tokenType: text(raw.tokenType, 'Bearer'),
    accessExpiresAt: text(raw.accessExpiresAt) || undefined,
    refreshExpiresAt: text(raw.refreshExpiresAt) || undefined,
    expiresIn: typeof raw.expiresIn === 'number' ? raw.expiresIn : undefined,
    isNewUser: bool(raw.isNewUser),
    session: raw.session
      ? {
          id: text(record(raw.session).id),
          deviceId: text(record(raw.session).deviceId),
          platform: text(record(raw.session).platform)
        }
      : undefined,
    progress: raw.progress
      ? {
          merged: bool(record(raw.progress).merged) ?? false,
          revision: number(record(raw.progress).revision)
        }
      : undefined
  }
}

export function mapTheme(value: unknown, index = 0): ThemePreset {
  const raw = record(value)
  const name = text(raw.name, text(raw.id, '未命名题材'))
  const description = text(raw.description)
  const styles = textArray(raw.styles)
  const accents: ThemePreset['accent'][] = ['ink', 'lunar', 'neon', 'ink', 'lunar', 'neon']
  return {
    id: text(raw.id, `theme-${index + 1}`),
    name,
    title: name,
    description,
    styles: styles.length > 0 ? styles : ['本格推理', '情感沉浸', '轻喜剧'],
    tagline: description,
    tags: styles.slice(0, 3),
    difficulty: index % 3 === 1 ? '烧脑' : index % 3 === 2 ? '轻松' : '进阶',
    players: '1 人侦探',
    duration: '20–40 分钟',
    accent: accents[index % accents.length],
    source: 'remote'
  }
}

export function mapThemesPayload(value: unknown): ThemePreset[] {
  const raw = record(value)
  const list = array(raw.themes ?? value)
  return list.map((item, index) => mapTheme(item, index))
}

function mapCharacters(script: Raw): CharacterCard[] {
  return array(script.npcs).map((item, index) => {
    const npc = record(item)
    const personality = text(npc.personality)
    const goal = text(npc.publicGoal)
    return {
      id: text(npc.id, `npc-${index + 1}`),
      name: text(npc.name, `嫌疑人 ${index + 1}`),
      identity: text(npc.identity, '身份未知'),
      age: text(npc.age, '—'),
      publicProfile: [personality, goal].filter(Boolean).join('；') || '关于 TA 的公开资料很少。'
    }
  })
}

function mapClues(script: Raw, acts: Raw[]): Clue[] {
  return array(script.clues).map((item, index) => {
    const clue = record(item)
    const actId = clampAct(number(clue.actId, 1))
    const act = acts.find(candidate => number(record(candidate).id) === actId)
    const scene = text(record(act).scene, `第 ${actId} 幕`)
    return {
      id: text(clue.id, `clue-${index + 1}`),
      title: text(clue.name, `线索 ${index + 1}`),
      detail: text(clue.description, '线索内容暂缺。'),
      source: `${scene} · 第 ${actId} 幕`,
      isKey: bool(clue.isKey)
    }
  })
}

function buildSpots(actId: number, actClueIds: string[], clues: Clue[], clueById: Map<string, Clue>, scene: string): SearchSpot[] {
  const referenced = actClueIds.map(id => clueById.get(id)).filter((clue): clue is Clue => Boolean(clue))
  const candidates = referenced.length > 0 ? referenced : clues.filter(clue => clue.source.includes(`第 ${actId} 幕`))
  const spots: SearchSpot[] = candidates.map((clue, index) => ({
    id: `spot-${actId}-${clue.id || index}`,
    name: clue.title,
    description: `在${scene}搜查「${clue.title}」`,
    clueId: clue.id
  }))
  if (spots.length === 0) {
    spots.push({
      id: `spot-${actId}-empty`,
      name: `${scene} · 现场`,
      description: '这一处暂时没有新的物证，但气氛有些不对劲。',
      clueId: ''
    })
  }
  return spots
}

function buildTestimonies(actId: number, dialoguesRaw: unknown, characters: CharacterCard[]): Testimony[] {
  const dialogues = array(dialoguesRaw).map(item => record(item))
  const testimonies = dialogues.map((dialogue, index) => {
    const npcId = text(dialogue.npcId)
    const speaker = characters.find(character => character.id === npcId)?.name ?? '在场者'
    return {
      id: `testimony-${actId}-${index}`,
      speaker,
      publicLine: text(dialogue.line, '……（对方沉默了一会儿）'),
      followUp: '对方避开了你的视线：这件事，等终幕再说。'
    }
  })
  if (testimonies.length === 0) {
    characters.slice(0, 3).forEach((character, index) => {
      testimonies.push({
        id: `testimony-${actId}-fallback-${index}`,
        speaker: character.name,
        publicLine: character.publicProfile,
        followUp: '对方把话题岔开了，只留下一句“你该去问别人”。'
      })
    })
  }
  return testimonies
}

/** 服务端公开剧本 → 客户端五幕结构；所有字段缺失都降级，不抛错 */
export function mapScript(value: unknown, game: Raw): ScriptPack {
  const script = record(value)
  const rawActs = array(script.acts).slice(0, 5).map(item => record(item))
  const clues = mapClues(script, rawActs)
  const clueById = new Map(clues.map(clue => [clue.id, clue]))
  const characters = mapCharacters(script)

  const acts: Act[] = rawActs.map((rawAct, index) => {
    const actId = index + 1
    const scene = text(rawAct.scene, `第 ${actId} 幕`)
    const clueIds = textArray(rawAct.clueIds)
    const objectives = textArray(rawAct.objectives)
    return {
      id: actId,
      index,
      kind: ACT_KINDS[index],
      title: text(rawAct.title, `第 ${actId} 幕 · ${ACT_LABELS[index]}`),
      scene,
      narration: text(rawAct.narration, '这一幕的内容暂缺，先结合已有线索继续推理。'),
      objectives: objectives.length > 0 ? objectives : [`完成${ACT_LABELS[index]}`],
      spots: index === 1 || index === 3 ? buildSpots(actId, clueIds, clues, clueById, scene) : [],
      testimonies: index === 2 ? buildTestimonies(actId, rawAct.dialogues, characters) : [],
      discussionPrompt: index === 2 ? '把每个人的说法按时间排开，找出那几分钟的空白。' : undefined,
      suspicionPrompt: index === 4 ? '选择一名你认为最可疑的人。提交后不可更改。' : undefined
    }
  })

  while (acts.length < 5) {
    const index = acts.length
    const actId = index + 1
    acts.push({
      id: actId,
      index,
      kind: ACT_KINDS[index],
      title: `第 ${actId} 幕 · ${ACT_LABELS[index]}`,
      scene: '未命名场景',
      narration: '这一幕的剧本内容暂缺，你可以继续查看线索或自由提问。',
      objectives: [`完成${ACT_LABELS[index]}`],
      spots: index === 3 ? buildSpots(actId, [], clues, clueById, '现场') : [],
      testimonies: index === 2 ? buildTestimonies(actId, [], characters) : [],
      discussionPrompt: index === 2 ? '把每个人的说法按时间排开。' : undefined,
      suspicionPrompt: index === 4 ? '选择一名你认为最可疑的人。' : undefined
    })
  }

  const player = record(script.player)
  const gm = record(script.gm)
  const themeId = text(script.theme, text(game.theme))
  const truthRaw = record(script.truth)
  const truth: ScriptTruth | undefined =
    Object.keys(truthRaw).length > 0
      ? {
          culpritId: text(truthRaw.culpritId),
          motive: text(truthRaw.motive),
          method: text(truthRaw.method),
          review: text(truthRaw.review),
          keyClues: textArray(truthRaw.keyClueIds ?? truthRaw.keyClues)
        }
      : undefined

  return {
    seedId: themeId,
    themeId,
    themeTitle: THEME_NAMES[themeId] ?? text(game.themeTitle, themeId),
    title: text(script.title, text(game.title, '未命名剧本')),
    logline: text(script.logline),
    background: [text(script.logline), text(player.background), text(gm.tone)].filter(Boolean).join('\n\n'),
    victim: '',
    victimProfile: '',
    style: text(script.style, text(game.style, '本格推理')),
    characters,
    acts,
    clues,
    truth,
    createdAt: text(game.createdAt, new Date().toISOString())
  }
}

export function mapReview(
  value: unknown,
  accusedId: string,
  characters: CharacterCard[],
  stats?: { clues?: number; asked?: number; acts?: number }
): ReviewResult | null {
  const raw = record(value)
  if (Object.keys(raw).length === 0) return null

  const culpritRaw = record(raw.culprit)
  const culpritId = text(culpritRaw.id)
  const fallbackCharacter = characters.find(character => character.id === culpritId)
  const culprit: CharacterCard = {
    id: culpritId || 'unknown',
    name: text(culpritRaw.name, fallbackCharacter?.name ?? '未知'),
    identity: text(culpritRaw.identity, fallbackCharacter?.identity ?? '未知'),
    age: fallbackCharacter?.age ?? '—',
    publicProfile: fallbackCharacter?.publicProfile ?? ''
  }
  const truthRaw = record(raw.truth)
  const summary = text(raw.summary)
  const truth: ScriptTruth = {
    culpritId: text(truthRaw.culpritId, culpritId),
    motive: text(truthRaw.motive),
    method: text(truthRaw.method, textArray(truthRaw.timeline).join('；')),
    review: summary,
    keyClues: textArray(truthRaw.keyClueIds)
  }
  const keyClues: Clue[] = array(raw.keyClues).map((item, index) => {
    const clue = record(item)
    return {
      id: text(clue.id, `key-clue-${index + 1}`),
      title: text(clue.name, `关键线索 ${index + 1}`),
      detail: text(clue.description),
      source: '复盘'
    }
  })
  const accusedName =
    characters.find(character => character.id === accusedId)?.name ?? (keyClues.length > 0 ? '你选择的人' : '未知')

  return {
    correct: bool(raw.isCorrect) ?? false,
    score: number(raw.score),
    accusedId,
    accusedName,
    culprit,
    truth,
    keyClues,
    summary,
    stats: {
      clues: stats?.clues ?? keyClues.length,
      asked: stats?.asked ?? 0,
      acts: stats?.acts ?? 5
    }
  }
}

export function mapGameSummary(value: unknown, local?: GameProgress | null): GameSummary {
  const raw = record(value)
  const review = record(raw.review)
  const status = raw.status === 'finished' ? 'finished' : 'playing'
  const themeId = text(raw.theme)
  return {
    id: text(raw.id),
    title: text(raw.title, '未命名剧本'),
    themeId,
    themeTitle: THEME_NAMES[themeId] ?? text(raw.themeTitle, themeId || '未知题材'),
    style: text(raw.style, '本格推理'),
    status,
    createdAt: text(raw.createdAt, new Date().toISOString()),
    finishedAt: text(raw.finishedAt) || undefined,
    score: typeof review.score === 'number' ? review.score : local?.score,
    correct: bool(review.isCorrect) ?? local?.correct,
    actReached: local ? local.actIndex + 1 : status === 'finished' ? 5 : 1
  }
}

export function mapMessages(value: unknown): ChatMessage[] {
  return array(value).map((item, index) => {
    const message = record(item)
    return {
      id: text(message.id, `server-msg-${index}`),
      role: message.role === 'assistant' ? 'assistant' : 'user',
      content: text(message.content),
      createdAt: text(message.createdAt, new Date().toISOString()),
      act: clampAct(number(message.actId, 1))
    }
  })
}

/** 服务端 GameDetailView → 客户端 GameBundle */
export function mapGameDetail(value: unknown, local?: GameProgress | null): GameBundle {
  const raw = record(value)
  const game = mapGameSummary(raw, local)
  const script = mapScript(raw.script, raw)
  const accusedId = text(record(raw.accusation).culpritId)
  const review =
    mapReview(raw.review, accusedId, script.characters, {
      clues: local?.clues.length,
      asked: number(raw.askCount, local?.asked ?? 0),
      acts: 5
    }) ?? undefined

  return {
    game,
    script,
    review,
    messages: mapMessages(raw.messages)
  }
}

export function mapAskResponse(value: unknown): AskResponse {
  const raw = record(value)
  return {
    answer: text(raw.answer, '主持人暂时没有回答，请稍后再问。'),
    remaining: number(raw.remainingAsks, number(raw.remaining, 0)),
    actId: number(raw.actId, 1),
    askCount: number(raw.askCount, 0)
  }
}

/** 服务端 finish 响应 → 客户端复盘 */
export function mapFinishResponse(value: unknown, local?: GameProgress | null): FinishResponse {
  const raw = record(value)
  const gameRaw = record(raw.game)
  const game = mapGameSummary(gameRaw, local)
  const script = mapScript(gameRaw.script, gameRaw)
  const accusedId = text(record(gameRaw.accusation).culpritId, local?.accused ?? '')
  const review = mapReview(raw.review, accusedId, script.characters, {
    clues: local?.clues.length,
    asked: number(gameRaw.askCount, local?.asked ?? 0),
    acts: 5
  })
  if (!review) throw new Error('复盘数据缺失')
  return { game, review }
}

export function mapQuota(value: unknown): QuotaInfo {
  const raw = record(value)
  const limit = number(raw.limit, 0)
  const used = number(raw.used, 0)
  return {
    date: text(raw.date, new Date().toISOString().slice(0, 10)),
    limit,
    used,
    remaining: number(raw.remaining, Math.max(0, limit - used)),
    resetAt: text(raw.resetAt, new Date().toISOString()),
    scope: raw.scope === 'guest' ? 'guest' : 'user',
    unlimited: bool(raw.unlimited) ?? false
  }
}

export interface ServerProgressState {
  chapter: number
  solved: number[]
  jigsaw: null
  jigsawChapter: number
  muted: boolean
}

export interface ServerProgressView {
  owner: 'user' | 'device'
  ownerId: string
  revision: number
  state: ServerProgressState | null
  updatedAt: string | null
}

export function mapProgressView(value: unknown): ServerProgressView {
  const raw = record(value)
  const stateRaw = record(raw.state)
  const hasState = Object.keys(stateRaw).length > 0
  const state: ServerProgressState | null = hasState
    ? {
        chapter: clampAct(number(stateRaw.chapter, 1)),
        solved: array(stateRaw.solved)
          .map(item => number(item))
          .filter(item => item >= 1 && item <= 5),
        jigsaw: null,
        jigsawChapter: number(stateRaw.jigsawChapter, 0),
        muted: bool(stateRaw.muted) ?? false
      }
    : null
  return {
    owner: raw.owner === 'device' ? 'device' : 'user',
    ownerId: text(raw.ownerId),
    revision: number(raw.revision, 0),
    state,
    updatedAt: text(raw.updatedAt) || null
  }
}
