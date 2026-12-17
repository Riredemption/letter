import type { AppConfig } from '../../config/index.ts';
import type { Logger } from '../../utils/logger.ts';
import type { AiProvider, AnswerInput, GenerateScriptInput } from './ai-types.ts';
import { MockAiProvider } from './mock-ai.provider.ts';
import { OpenAiProvider } from './openai-ai.provider.ts';
import { assertSafeOutput, containsSpoiler, SPOILER_FALLBACK } from './safety.ts';

/**
 * 安全装饰器：模型输出统一过敏感词与防剧透兜底。
 * 无论 mock 还是真实模型，对外行为一致，测试只需断言这一层。
 */
class SafeAiProvider implements AiProvider {
  readonly driver: 'mock' | 'openai';
  private readonly inner: AiProvider;

  constructor(inner: AiProvider) {
    this.inner = inner;
    this.driver = inner.driver;
  }

  async generateScript(input: GenerateScriptInput) {
    const script = await this.inner.generateScript(input);
    assertSafeOutput(`${script.title} ${script.logline} ${script.acts.map((act) => act.narration).join(' ')}`);
    return script;
  }

  async answer(input: AnswerInput): Promise<string> {
    const answer = await this.inner.answer(input);
    assertSafeOutput(answer);
    if (containsSpoiler(answer, input.script)) return SPOILER_FALLBACK;
    return answer;
  }
}

export function createAiProvider(config: AppConfig, logger: Logger): AiProvider {
  const provider = config.ai.driver === 'mock' ? new MockAiProvider() : new OpenAiProvider(config, logger);
  return new SafeAiProvider(provider);
}

export { THEMES, findTheme, themeCatalog } from './themes.ts';
export type { ThemeDefinition } from './themes.ts';
