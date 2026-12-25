import type { Act, GameBundle, GameSummary, ReviewResult, ScriptPack } from './types'
import type { ScriptSeed } from './seeds'

/** 用种子拼出标准五幕结构，保证所有剧本走同一套状态机 */
export function buildScript(seed: ScriptSeed, style: string): ScriptPack {
  const acts: Act[] = [
    {
      id: 1,
      index: 0,
      kind: 'opening',
      title: '第一幕 · 入局',
      scene: seed.themeTitle,
      narration: seed.actNarrations.opening,
      objectives: ['读完全部角色介绍', '记住每个人与死者的关系']
    },
    {
      id: 2,
      index: 1,
      kind: 'investigation',
      title: '第二幕 · 初勘现场',
      scene: '现场',
      narration: seed.actNarrations.investigation,
      objectives: ['搜查全部 3 处地点', '收集第一组线索'],
      spots: seed.earlySpots
    },
    {
      id: 3,
      index: 2,
      kind: 'discussion',
      title: '第三幕 · 众声喧哗',
      scene: '对峙',
      narration: seed.actNarrations.discussion,
      objectives: ['追问每一份证词', '找出时间线上的矛盾'],
      testimonies: seed.testimonies,
      discussionPrompt: seed.discussionPrompt
    },
    {
      id: 4,
      index: 3,
      kind: 'investigation',
      title: '第四幕 · 暗流再探',
      scene: '深挖',
      narration: seed.actNarrations.deepDive,
      objectives: ['搜查新增的 3 处地点', '补齐关键证据'],
      spots: seed.lateSpots
    },
    {
      id: 5,
      index: 4,
      kind: 'accusation',
      title: '第五幕 · 指认真凶',
      scene: '终局',
      narration: seed.actNarrations.accusation,
      objectives: ['回看线索与证词', '选择一名嫌疑人'],
      suspicionPrompt: seed.suspicionPrompt
    }
  ]

  return {
    seedId: seed.id,
    themeId: seed.themeId,
    themeTitle: seed.themeTitle,
    title: seed.title,
    logline: seed.logline,
    background: seed.background,
    victim: seed.victim,
    victimProfile: seed.victimProfile,
    style,
    characters: seed.characters,
    acts,
    clues: seed.clues,
    truth: seed.truth,
    createdAt: new Date().toISOString()
  }
}

export function createGameSummary(script: ScriptPack, id: string): GameSummary {
  return {
    id,
    title: script.title,
    themeTitle: script.themeTitle,
    style: script.style,
    status: 'playing',
    createdAt: new Date().toISOString(),
    actReached: 1
  }
}

export function createGameBundle(seed: ScriptSeed, style: string, id: string): GameBundle {
  const script = buildScript(seed, style)
  return { game: createGameSummary(script, id), script }
}

export interface ReviewInput {
  accusedId: string
  clues: string[]
  asked: number
  actIndex: number
}

export function computeScore(script: ScriptPack, input: ReviewInput): number {
  const correct = Boolean(script.truth) && input.accusedId === script.truth?.culpritId
  const clueScore = Math.min(30, input.clues.length * 5)
  const askScore = Math.min(10, Math.max(0, input.asked))
  return Math.min(100, 5 + clueScore + askScore + (correct ? 55 : 10))
}

export function buildReview(script: ScriptPack, input: ReviewInput): ReviewResult {
  const truth = script.truth
  if (!truth) throw new Error('该剧本没有本地真相，复盘请使用服务端 review')
  const correct = input.accusedId === truth.culpritId
  const culprit = script.characters.find(character => character.id === truth.culpritId)
  const accused = script.characters.find(character => character.id === input.accusedId)

  return {
    correct,
    score: computeScore(script, input),
    accusedId: input.accusedId,
    accusedName: accused?.name ?? '未知',
    culprit:
      culprit ?? {
        id: truth.culpritId,
        name: '未知',
        identity: '未知',
        age: '—',
        publicProfile: ''
      },
    truth,
    stats: {
      clues: input.clues.length,
      asked: input.asked,
      acts: Math.min(5, input.actIndex + 1)
    }
  }
}
