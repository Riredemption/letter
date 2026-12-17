import type { ScriptPack } from '../../domain/script.ts';
import type { ThemeDefinition } from './themes.ts';

export interface GenerateScriptInput {
  theme: ThemeDefinition;
  style: string;
}

export interface AnswerInput {
  script: ScriptPack;
  /** 玩家当前所在幕 1–5 */
  actId: number;
  question: string;
  /** 最近几轮对话，用于保持主持人语气与上下文 */
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AiProvider {
  readonly driver: 'mock' | 'openai';
  /** 生成完整剧本包；结构不合法时抛 SCRIPT_INVALID（502） */
  generateScript(input: GenerateScriptInput): Promise<ScriptPack>;
  /** 以主持人/NPC 身份回答；返回值已通过安全与防剧透过滤 */
  answer(input: AnswerInput): Promise<string>;
}
