import type { ScriptPack } from '../../domain/script.ts';
import type { AiProvider, AnswerInput, GenerateScriptInput } from './ai-types.ts';
import { normalizeQuestion } from './safety.ts';

const ACT_TITLES = ['序幕·相聚', '第二幕·疑云', '第三幕·旧账', '第四幕·对峙', '终幕·揭晓前'];
const CLUE_NAMES = ['带泥的请柬', '停摆的怀表', '半页账本', '错位的钥匙', '被撕的照片', '隔墙的录音'];

function buildScript(input: GenerateScriptInput): ScriptPack {
  const { theme, style } = input;
  const npcs = [
    {
      id: 'npc-1',
      name: '沈知微',
      identity: `${theme.name}的主人，表面镇定`,
      personality: '克制、话少，习惯用反问回避问题',
      publicGoal: '维持场面，不让外人翻旧账',
      secret: '当夜曾独自去过储藏室，取走了一件旧物',
    },
    {
      id: 'npc-2',
      name: '陆停舟',
      identity: `${theme.name}的旧友，多年后突然出现`,
      personality: '热络、爱开玩笑，紧张时会反复整理袖口',
      publicGoal: '找出当年那件事的真正责任人',
      secret: '伪造了一份时间证明，掩盖自己提前到场的事实',
    },
    {
      id: 'npc-3',
      name: '阿棠',
      identity: `${theme.name}的管家，熟悉每个角落`,
      personality: '谨慎、礼貌，说话留三分',
      publicGoal: '守住雇主的体面，也守住自己的饭碗',
      secret: '看见有人进出储藏室，却因旧恩情选择沉默',
    },
  ];

  const acts = ACT_TITLES.map((title, index) => {
    const actId = index + 1;
    return {
      id: actId,
      title,
      scene: `${theme.name}·${['门厅', '走廊', '书房', '储藏室', '露台'][index]}`,
      narration:
        `${theme.world} ${style}的基调下，第 ${actId} 幕把众人推到新的疑点前：` +
        '有人开始重复同一句话，有人则刻意避开某个称呼。',
      objectives: [index === 0 ? '确认每个人的到场时间' : `围绕「${CLUE_NAMES[index]}」核对说法`],
      clueIds: [`clue-${actId}`, `clue-${actId + 1}`.replace('clue-6', 'clue-1')],
      dialogues: [
        { npcId: 'npc-1', line: '这件事，等雨停了再说也不迟。' },
        { npcId: 'npc-2', line: `你真的记得第 ${actId} 次听见钟声是什么时候吗？` },
      ],
    };
  });

  const clues = CLUE_NAMES.map((name, index) => ({
    id: `clue-${index + 1}`,
    name,
    description: `在${['门厅的伞架旁', '走廊的座钟后', '书房的抽屉里', '储藏室的木箱底', '露台的花盆下', '隔墙的通风口'][index]}发现，和当夜的时间线对不上。`,
    actId: (index % 5) + 1,
    isKey: index < 3,
  }));

  return {
    schemaVersion: 1,
    title: `${theme.name}·未寄出的请柬`,
    logline: `一封没有署名的请柬，把所有人重新聚到${theme.name}。`,
    theme: theme.id,
    style,
    player: {
      name: '你',
      role: '受邀而来的旁观者',
      background: '你与在场的人都不算熟，却偏偏收到了同一封请柬。',
      goal: '在终幕之前，指出是谁在说谎，并说清楚为什么。',
    },
    npcs,
    acts,
    clues,
    truth: {
      culpritId: 'npc-2',
      motive: '十年前的一场误会让他失去了一切，他想让真相以另一种方式被看见。',
      method: '提前到场，利用座钟停摆制造不在场证明，再取走能证明旧事的关键物件。',
      timeline: [
        '傍晚，他比所有人早半小时到达。',
        '他让走廊的座钟停摆，制造时间错位。',
        '宴会中他两次离席，第二次取走了关键物件。',
        '他伪造了一份时间证明，把嫌疑引向管家。',
      ],
      keyClueIds: ['clue-2', 'clue-4', 'clue-6'],
    },
    gm: {
      tone: '克制、带一点旧时代的客气',
      rules: ['不直接说出真凶', '不替玩家总结推理', '每次回答只推进一小步'],
      hintLadder: [
        '先看谁的时间说法前后不一致。',
        '停摆的钟不是巧合，它挡住了谁的行踪？',
        '问问每个人：最后一次见到那件旧物是什么时候。',
        '被撕掉的照片另一半，可能在谁的口袋里。',
      ],
    },
    contentRating: 'teen',
  };
}

function pickAnswer(input: AnswerInput): string {
  const question = normalizeQuestion(input.question);
  const act = input.script.acts.find((item) => item.id === input.actId) ?? input.script.acts[0];
  const hint = input.script.gm.hintLadder[Math.min(input.actId - 1, input.script.gm.hintLadder.length - 1)];

  if (/提示|线索|怎么查|帮我/.test(question)) {
    return `（主持人）先别急着指认。${hint} 你可以再问问在场的人，他们的说法里有一处对不上。`;
  }

  const npc = input.script.npcs[input.actId % input.script.npcs.length] ?? input.script.npcs[0];
  if (!npc) return '（主持人）这个场景暂时没有可对话的角色。';

  return (
    `（${npc.name}）${npc.personality.split('，')[0]}地看了你一眼：“${question.slice(0, 40)}”这个问题……` +
    `我只能说，${act?.title ?? '这一幕'}里我看到的东西，和你想的不太一样。` +
    '至于谁在说谎，你得自己判断。'
  );
}

/** mock 模式：不请求任何外部服务，返回结构稳定、可被冒烟测试断言的剧本与回答 */
export class MockAiProvider implements AiProvider {
  readonly driver = 'mock' as const;

  async generateScript(input: GenerateScriptInput): Promise<ScriptPack> {
    return buildScript(input);
  }

  async answer(input: AnswerInput): Promise<string> {
    return pickAnswer(input);
  }
}
