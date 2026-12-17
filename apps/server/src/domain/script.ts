import { AppError } from '../errors/app-error.ts';

export type ContentRating = 'all' | 'teen' | 'mature';

export interface ScriptPlayer {
  name: string;
  role: string;
  background: string;
  goal: string;
}

export interface ScriptNpc {
  id: string;
  name: string;
  identity: string;
  personality: string;
  publicGoal: string;
  /** NPC 的秘密，只用于服务端判定与主持人扮演，绝不下发给客户端 */
  secret: string;
}

export interface ScriptDialogue {
  npcId: string;
  line: string;
}

export interface ScriptAct {
  id: number;
  title: string;
  scene: string;
  narration: string;
  objectives: string[];
  clueIds: string[];
  dialogues: ScriptDialogue[];
}

export interface ScriptClue {
  id: string;
  name: string;
  description: string;
  actId: number;
  isKey: boolean;
}

export interface ScriptTruth {
  culpritId: string;
  motive: string;
  method: string;
  timeline: string[];
  keyClueIds: string[];
}

export interface ScriptGm {
  tone: string;
  rules: string[];
  hintLadder: string[];
}

export interface ScriptPack {
  schemaVersion: number;
  title: string;
  logline: string;
  theme: string;
  style: string;
  player: ScriptPlayer;
  npcs: ScriptNpc[];
  acts: ScriptAct[];
  clues: ScriptClue[];
  truth: ScriptTruth;
  gm: ScriptGm;
  contentRating: ContentRating;
}

/** 下发给客户端的剧本：去掉真相与 NPC 秘密，避免玩家从网络响应里直接看到答案 */
export type PublicScriptPack = Omit<ScriptPack, 'truth' | 'npcs'> & {
  npcs: Array<Omit<ScriptNpc, 'secret'>>;
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class Checker {
  readonly issues: string[] = [];

  fail(path: string, message: string): void {
    this.issues.push(`${path} ${message}`);
  }

  record(value: unknown, path: string): JsonRecord {
    if (!isRecord(value)) {
      this.fail(path, '需为对象');
      return {};
    }
    return value;
  }

  string(record: JsonRecord, key: string, path: string, maxLength = 2000): string {
    const value = record[key];
    if (typeof value !== 'string' || value.trim() === '') {
      this.fail(`${path}.${key}`, '需为非空字符串');
      return '';
    }
    if (value.length > maxLength) {
      this.fail(`${path}.${key}`, `长度不能超过 ${maxLength}`);
      return value.slice(0, maxLength);
    }
    return value.trim();
  }

  optionalString(record: JsonRecord, key: string, path: string, maxLength = 2000): string {
    const value = record[key];
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') {
      this.fail(`${path}.${key}`, '需为字符串');
      return '';
    }
    return value.trim().slice(0, maxLength);
  }

  stringArray(record: JsonRecord, key: string, path: string, min = 0, max = 20): string[] {
    const value = record[key];
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.trim() === '')) {
      this.fail(`${path}.${key}`, '需为非空字符串数组');
      return [];
    }
    if (value.length < min || value.length > max) {
      this.fail(`${path}.${key}`, `元素数量需为 ${min}–${max}`);
    }
    return (value as string[]).map((item) => item.trim().slice(0, 2000));
  }

  int(record: JsonRecord, key: string, path: string, min: number, max: number): number {
    const value = record[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
      this.fail(`${path}.${key}`, `需为 ${min}–${max} 的整数`);
      return min;
    }
    return value;
  }

  bool(record: JsonRecord, key: string, path: string, fallback: boolean): boolean {
    const value = record[key];
    if (typeof value !== 'boolean') {
      this.fail(`${path}.${key}`, '需为布尔值');
      return fallback;
    }
    return value;
  }

  throwIfInvalid(): void {
    if (this.issues.length === 0) return;
    throw new AppError('SCRIPT_INVALID', '生成剧本结构不合法', {
      status: 502,
      code: 'SCRIPT_INVALID',
      details: { issues: this.issues.slice(0, 20) },
    });
  }
}

function parsePlayer(checker: Checker, raw: unknown): ScriptPlayer {
  const record = checker.record(raw, 'player');
  return {
    name: checker.string(record, 'name', 'player', 40),
    role: checker.string(record, 'role', 'player', 80),
    background: checker.string(record, 'background', 'player', 1000),
    goal: checker.string(record, 'goal', 'player', 500),
  };
}

function parseNpcs(checker: Checker, raw: unknown): ScriptNpc[] {
  if (!Array.isArray(raw)) {
    checker.fail('npcs', '需为数组');
    return [];
  }
  if (raw.length !== 3) checker.fail('npcs', 'MVP 必须恰好 3 名 NPC');
  const seen = new Set<string>();
  return raw.map((item, index) => {
    const path = `npcs[${index}]`;
    const record = checker.record(item, path);
    const id = checker.string(record, 'id', path, 40);
    if (id && seen.has(id)) checker.fail(`${path}.id`, '不能重复');
    seen.add(id);
    return {
      id,
      name: checker.string(record, 'name', path, 40),
      identity: checker.string(record, 'identity', path, 120),
      personality: checker.string(record, 'personality', path, 200),
      publicGoal: checker.string(record, 'publicGoal', path, 300),
      secret: checker.string(record, 'secret', path, 500),
    };
  });
}

function parseActs(checker: Checker, raw: unknown): ScriptAct[] {
  if (!Array.isArray(raw)) {
    checker.fail('acts', '需为数组');
    return [];
  }
  if (raw.length !== 5) checker.fail('acts', 'MVP 必须恰好 5 幕');
  return raw.map((item, index) => {
    const path = `acts[${index}]`;
    const record = checker.record(item, path);
    const rawDialogues = record.dialogues;
    const dialogues: ScriptDialogue[] = Array.isArray(rawDialogues)
      ? rawDialogues.map((dialogue, dialogueIndex) => {
          const dialoguePath = `${path}.dialogues[${dialogueIndex}]`;
          const entry = checker.record(dialogue, dialoguePath);
          return {
            npcId: checker.string(entry, 'npcId', dialoguePath, 40),
            line: checker.string(entry, 'line', dialoguePath, 300),
          };
        })
      : [];
    return {
      id: checker.int(record, 'id', path, 1, 5),
      title: checker.string(record, 'title', path, 80),
      scene: checker.string(record, 'scene', path, 500),
      narration: checker.string(record, 'narration', path, 2000),
      objectives: checker.stringArray(record, 'objectives', path, 1, 8),
      clueIds: checker.stringArray(record, 'clueIds', path, 0, 10),
      dialogues,
    };
  });
}

function parseClues(checker: Checker, raw: unknown): ScriptClue[] {
  if (!Array.isArray(raw)) {
    checker.fail('clues', '需为数组');
    return [];
  }
  if (raw.length < 5) checker.fail('clues', '至少需要 5 条线索');
  const seen = new Set<string>();
  return raw.map((item, index) => {
    const path = `clues[${index}]`;
    const record = checker.record(item, path);
    const id = checker.string(record, 'id', path, 40);
    if (id && seen.has(id)) checker.fail(`${path}.id`, '不能重复');
    seen.add(id);
    return {
      id,
      name: checker.string(record, 'name', path, 80),
      description: checker.string(record, 'description', path, 600),
      actId: checker.int(record, 'actId', path, 1, 5),
      isKey: checker.bool(record, 'isKey', path, false),
    };
  });
}

function parseTruth(checker: Checker, raw: unknown, npcs: ScriptNpc[], clues: ScriptClue[]): ScriptTruth {
  const record = checker.record(raw, 'truth');
  const culpritId = checker.string(record, 'culpritId', 'truth', 40);
  if (culpritId && !npcs.some((npc) => npc.id === culpritId)) {
    checker.fail('truth.culpritId', '必须是 npcs 中的 id');
  }
  const keyClueIds = checker.stringArray(record, 'keyClueIds', 'truth', 1, 10);
  for (const clueId of keyClueIds) {
    if (!clues.some((clue) => clue.id === clueId)) checker.fail('truth.keyClueIds', `包含不存在的线索 ${clueId}`);
  }
  return {
    culpritId,
    motive: checker.string(record, 'motive', 'truth', 500),
    method: checker.string(record, 'method', 'truth', 500),
    timeline: checker.stringArray(record, 'timeline', 'truth', 3, 12),
    keyClueIds,
  };
}

function parseGm(checker: Checker, raw: unknown): ScriptGm {
  const record = checker.record(raw, 'gm');
  return {
    tone: checker.string(record, 'tone', 'gm', 200),
    rules: checker.stringArray(record, 'rules', 'gm', 1, 10),
    hintLadder: checker.stringArray(record, 'hintLadder', 'gm', 1, 6),
  };
}

/**
 * 校验并规范化 AI 生成的剧本包。
 * 结构与内容不合格直接抛 502 SCRIPT_INVALID，由上层决定重试或降级。
 */
export function parseScriptPack(
  raw: unknown,
  expected: { theme: string; style: string },
): ScriptPack {
  const checker = new Checker();
  const record = checker.record(raw, 'script');
  const schemaVersion = checker.int(record, 'schemaVersion', 'script', 1, 1);
  const title = checker.string(record, 'title', 'script', 80);
  const logline = checker.optionalString(record, 'logline', 'script', 300);

  const player = parsePlayer(checker, record.player);
  const npcs = parseNpcs(checker, record.npcs);
  const acts = parseActs(checker, record.acts);
  const clues = parseClues(checker, record.clues);
  const truth = parseTruth(checker, record.truth, npcs, clues);
  const gm = parseGm(checker, record.gm);

  const actIds = new Set(acts.map((act) => act.id));
  for (const [index, act] of acts.entries()) {
    for (const clueId of act.clueIds) {
      if (!clues.some((clue) => clue.id === clueId)) checker.fail(`acts[${index}].clueIds`, `包含不存在的线索 ${clueId}`);
    }
    for (const dialogue of act.dialogues) {
      if (!npcs.some((npc) => npc.id === dialogue.npcId)) {
        checker.fail(`acts[${index}].dialogues`, `npcId ${dialogue.npcId} 不存在`);
      }
    }
  }
  for (const [index, clue] of clues.entries()) {
    if (!actIds.has(clue.actId)) checker.fail(`clues[${index}].actId`, '必须是 1–5 的幕 id');
  }

  const contentRating = record.contentRating;
  if (contentRating !== 'all' && contentRating !== 'teen' && contentRating !== 'mature') {
    checker.fail('contentRating', '需为 all / teen / mature');
  }

  const theme = checker.string(record, 'theme', 'script', 40);
  const style = checker.string(record, 'style', 'script', 40);
  if (theme && theme !== expected.theme) checker.fail('theme', `必须与请求一致（${expected.theme}）`);
  if (style && style !== expected.style) checker.fail('style', `必须与请求一致（${expected.style}）`);

  checker.throwIfInvalid();

  return {
    schemaVersion,
    title,
    logline,
    theme: expected.theme,
    style: expected.style,
    player,
    npcs,
    acts,
    clues,
    truth,
    gm,
    contentRating: contentRating as ContentRating,
  };
}

/** 客户端可见的剧本：移除 truth 与 NPC secret */
export function toPublicScript(script: ScriptPack): PublicScriptPack {
  const { truth: _truth, npcs, ...rest } = script;
  return {
    ...rest,
    npcs: npcs.map(({ secret: _secret, ...npc }) => npc),
  };
}

export function serializeScript(script: ScriptPack): string {
  return JSON.stringify(script);
}

export function deserializeScript(raw: string): ScriptPack {
  try {
    return JSON.parse(raw) as ScriptPack;
  } catch {
    throw new AppError('SCRIPT_INVALID', '剧本包已损坏', {
      status: 500,
      code: 'SCRIPT_INVALID',
    });
  }
}
