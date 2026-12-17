import type { CharacterCard, Clue, ScriptTruth, SearchSpot, Testimony } from './types'

export interface ScriptSeed {
  id: string
  themeId: string
  themeTitle: string
  title: string
  logline: string
  background: string
  victim: string
  victimProfile: string
  characters: CharacterCard[]
  actNarrations: {
    opening: string
    investigation: string
    discussion: string
    deepDive: string
    accusation: string
  }
  discussionPrompt: string
  suspicionPrompt: string
  earlySpots: SearchSpot[]
  lateSpots: SearchSpot[]
  clues: Clue[]
  testimonies: Testimony[]
  truth: ScriptTruth
}

const fogHarbor: ScriptSeed = {
  id: 'seed-fog-harbor',
  themeId: 'fog-harbor',
  themeTitle: '雾港旅店',
  title: '雾港旅店·最后一盏灯',
  logline: '暴雨封港的深夜，富商死在反锁的 302 房，六个人都说自己听见了钟声。',
  background:
    '民国二十三年，雾港连下七天暴雨，出港的船全部停航。陆鸣山包下旅店三楼，说要等一批“很重要的货”。第三天夜里，旅店停电七分钟；灯再亮时，302 房的血已经凉了。',
  victim: '陆鸣山',
  victimProfile: '港埠富商，掌控三家货栈。死在 302 房，贴身怀表停在 23:47，门从里面反锁。',
  characters: [
    {
      id: 'shen-yan',
      name: '沈砚',
      identity: '旅店老板',
      age: '42 岁',
      publicProfile: '把旅店当作最后的体面，对每位客人都过分殷勤。最近常被债主堵在后门。'
    },
    {
      id: 'bai-lu',
      name: '白露',
      identity: '驻店歌女',
      age: '26 岁',
      publicProfile: '嗓音很好，手腕上有一道新伤。绝口不提三年前离开雾港的原因。'
    },
    {
      id: 'gu-xingzhou',
      name: '顾行舟',
      identity: '西医',
      age: '35 岁',
      publicProfile: '受雇为陆鸣山看诊，药箱从不离身。说话慢条斯理，习惯先看别人的手。'
    },
    {
      id: 'a-tang',
      name: '阿棠',
      identity: '旅店学徒',
      age: '19 岁',
      publicProfile: '负责跑腿与值夜，眼睛总在躲人。最近突然多了一块新银元。'
    }
  ],
  actNarrations: {
    opening:
      '雨点砸在玻璃上，像有人在门外不停地敲。旅店只剩四位客人和一个学徒，电话线断了，码头没有船。你被请来，是因为陆鸣山死前留下一句话：今晚谁也别走。',
    investigation:
      '302 房的锁没有被撬，窗户却虚掩着。你从三楼走到后厨，再折回账房，雨水把每个人的脚印都搅在一起。',
    discussion:
      '大厅里每个人都在说话，却没有一句能对上时间。白露说听见争吵，阿棠说看见老板下楼，顾医生说门是撞开的。停电的七分钟，成了所有人共同的空白。',
    deepDive:
      '你重新走了一遍从三楼到天台的路线。楼梯间的暗格、配电箱里的铜丝、露台积水里的半支雪茄，都在提醒你：有人熟悉这栋房子的每一条缝。',
    accusation: '钟楼敲过十二下。雨还没有停，但你已经没有第二个夜晚可以浪费。'
  },
  discussionPrompt: '把矛盾的证词摆到桌面上，逼他们解释那七分钟的黑暗。',
  suspicionPrompt: '凶手就在下列四人之中。选择你要指认的人。',
  earlySpots: [
    {
      id: 'spot-302',
      name: '302 房',
      description: '死者倒卧的书桌旁，地毯被雨水洇湿了一角。',
      clueId: 'c1'
    },
    {
      id: 'spot-account',
      name: '账房',
      description: '炉火没熄，桌上摊着一本被匆忙合上的账册。',
      clueId: 'c2'
    },
    {
      id: 'spot-kitchen',
      name: '后厨',
      description: '地砖被擦得发亮，煤油味却压不住。',
      clueId: 'c3'
    }
  ],
  lateSpots: [
    {
      id: 'spot-stairs',
      name: '楼梯间',
      description: '墙皮有一块新补的灰，位置刚好能藏下一根长东西。',
      clueId: 'c4'
    },
    {
      id: 'spot-fuse',
      name: '配电箱',
      description: '总闸上缠着一截不属于这里的铜丝。',
      clueId: 'c5'
    },
    {
      id: 'spot-terrace',
      name: '露台',
      description: '积水里浮着半支雪茄，烟标被雨水泡得发白。',
      clueId: 'c6'
    }
  ],
  clues: [
    {
      id: 'c1',
      title: '停摆的怀表',
      detail: '书桌下找到的银怀表，表盘碎裂，指针停在 23:47。表壳内侧刻着“陆记”。',
      source: '302 房'
    },
    {
      id: 'c2',
      title: '湿透的账本',
      detail: '账册有三页被撕走，残留的印泥写着“陆记货栈”。最后一页记着一笔付给“沈”的款项。',
      source: '账房'
    },
    {
      id: 'c3',
      title: '煤油与擦痕',
      detail: '后厨的煤油桶少了一半，地砖上有新擦痕，方向朝着楼梯间。',
      source: '后厨'
    },
    {
      id: 'c4',
      title: '弯曲的通条',
      detail: '壁炉通条被塞在楼梯暗格里，末端有暗红污渍，弯折角度与死者伤口吻合。',
      source: '楼梯间'
    },
    {
      id: 'c5',
      title: '铜丝与电闸',
      detail: '配电箱里缠着一截新铜丝，能让整层灯灭七分钟。铜丝切口很整齐，是内行人干的。',
      source: '配电箱'
    },
    {
      id: 'c6',
      title: '露台烟灰',
      detail: '露台积水里浮着半支雪茄。烟标只有旅店老板抽的那种，烟灰还没有完全散开。',
      source: '露台'
    }
  ],
  testimonies: [
    {
      id: 't-bai',
      speaker: '白露',
      publicLine: '23:40 我听见 302 有争吵，像是有人在求饶。',
      followUp: '其实我没听清内容。但那之后，走廊的灯灭过一次，我听见有人贴着墙下楼。'
    },
    {
      id: 't-tang',
      speaker: '阿棠',
      publicLine: '我值夜时看见老板从三楼下来，鞋是湿的。',
      followUp: '他让我别多嘴，还塞给我一块银元。银元边上有煤油味。'
    },
    {
      id: 't-gu',
      speaker: '顾行舟',
      publicLine: '我 23:50 被叫去 302，门是反锁的，是老板撞开的。',
      followUp: '门锁没有撬痕。有人从里面锁上，再从露台离开——这栋楼的露台是连着的。'
    }
  ],
  truth: {
    culpritId: 'shen-yan',
    motive: '沈砚欠下巨额赌债，陆鸣山握着他抵押旅店的契据，当晚又当面加价勒索。',
    method: '沈砚用铜丝让三楼停电七分钟，趁黑用壁炉通条在 302 房击倒陆鸣山，再从连通的露台返回自己房间，制造“撞门发现尸体”的假象。',
    review:
      '怀表停在 23:47，但顾行舟 23:50 才被叫上楼，说明死亡时间被刻意误导。能同时解释停电、通条、湿鞋和露台雪茄的人，只有熟悉整栋楼的老板沈砚。',
    keyClues: ['c4', 'c5', 'c6']
  }
}

const lunarDock: ScriptSeed = {
  id: 'seed-lunar-dock',
  themeId: 'lunar-dock',
  themeTitle: '月面第七码头',
  title: '月面第七码头·失压警报',
  logline: '失压警报响过三次，只有站长没有醒。氧气、监控和权限日志，都被人动过手脚。',
  background:
    '月面第七码头负责转运地球与殖民地之间的危险品。夜班只剩五个人，站内 AI 在 03:08 到 03:15 之间失去全部画面。警报停止后，人们发现站长林弥倒在气闸内侧，面罩裂开，氧气早已耗尽。',
  victim: '林弥',
  victimProfile: '第七码头站长，掌管全部货运权限，死亡时手里攥着一枚加密芯片。',
  characters: [
    {
      id: 'tao-le',
      name: '陶乐',
      identity: '机械师',
      age: '29 岁',
      publicProfile: '负责码头维护，手上总有新伤。对气闸日志的异常比任何人都敏感。'
    },
    {
      id: 'qu-tong',
      name: '曲同',
      identity: '货运调度',
      age: '34 岁',
      publicProfile: '掌控货舱进出，口头禅是“按流程来”。最近三个月频繁申请单独夜班。'
    },
    {
      id: 'su-rui',
      name: '苏芮',
      identity: '医官',
      age: '31 岁',
      publicProfile: '站内唯一的医生，药柜钥匙只在她身上。对林弥的失眠问题讳莫如深。'
    },
    {
      id: 'huo-en',
      name: '霍恩',
      identity: '安保',
      age: '38 岁',
      publicProfile: '退役士兵，负责监控与巡逻。最近总在值夜时关掉自动巡检。'
    }
  ],
  actNarrations: {
    opening:
      '舷窗外是没有尽头的灰白月壤。警报的红光还在闪，空气循环系统发出低沉的呜咽。林弥的尸体停在气闸旁，面罩裂口整齐得不像事故。',
    investigation:
      '你先把气闸室、检修柜和站长室走了一遍。每一处都干净得过分，像是有人提前替你打扫过现场。',
    discussion:
      '四个人围在控制台前，谁都不肯先坐下。陶乐说听见报警，苏芮说药柜正常，霍恩说监控只是老毛病，曲同说一切按流程。',
    deepDive:
      '你申请了第二次现场权限。货运舱、医务室和气闸外侧的冷凝水痕迹，把时间线重新拉回到 03:12。',
    accusation: '下一次换班还有四十分钟。再不定论，证据就会被循环系统一起清走。'
  },
  discussionPrompt: '让他们把 03:08 到 03:15 之间各自的位置说清楚。',
  suspicionPrompt: '权限日志只能指向一个人。选择你要指认的嫌疑人。',
  earlySpots: [
    {
      id: 'spot-airlock',
      name: '气闸室',
      description: '控制面板还留着被强制操作的痕迹。',
      clueId: 'c1'
    },
    {
      id: 'spot-toolbox',
      name: '检修柜',
      description: '工具按尺寸排列，唯独密封圈那一格是新的。',
      clueId: 'c2'
    },
    {
      id: 'spot-captain',
      name: '站长室',
      description: '终端没有关，屏幕上是一次被中断的加密传输。',
      clueId: 'c3'
    }
  ],
  lateSpots: [
    {
      id: 'spot-cargo',
      name: '货运舱',
      description: '货箱被重新码过，角落里有一截被剪断的线。',
      clueId: 'c6'
    },
    {
      id: 'spot-medbay',
      name: '医务室',
      description: '药柜锁完好，但安瓿盘点表少了一行。',
      clueId: 'c5'
    },
    {
      id: 'spot-outside',
      name: '气闸外侧',
      description: '冷凝水在地上留下几枚快要蒸发的脚印。',
      clueId: 'c4'
    }
  ],
  clues: [
    {
      id: 'c1',
      title: '被删的气闸日志',
      detail: '03:12 有一次手动泄压记录被删除，只剩一串校验码。删除操作来自调度台权限。',
      source: '气闸室'
    },
    {
      id: 'c2',
      title: '不匹配的密封圈',
      detail: '检修柜里的备用密封圈型号与气闸不符，边缘有新切口，像是被人临时改过。',
      source: '检修柜'
    },
    {
      id: 'c3',
      title: '站长的加密芯片',
      detail: '芯片里存着第七码头的走私清单，收货人一栏被多次改写，最后一次签名是“曲”。',
      source: '站长室'
    },
    {
      id: 'c4',
      title: '冷凝水脚印',
      detail: '气闸外侧的脚印通向货运舱，鞋码属于调度组。脚印边缘已经蒸发一半，时间不超过十分钟。',
      source: '气闸外侧'
    },
    {
      id: 'c5',
      title: '缺失的镇静剂',
      detail: '药柜少了一支镇静剂，空安瓿在货运舱垃圾桶里找到，瓶身有医官的批号。',
      source: '医务室'
    },
    {
      id: 'c6',
      title: '被剪断的监控线',
      detail: '货运舱摄像头线被剪断，断口很新。剪线钳留在货箱后，握柄上沾着货舱防冻液。',
      source: '货运舱'
    }
  ],
  testimonies: [
    {
      id: 't-tao',
      speaker: '陶乐',
      publicLine: '03:10 我听见气闸报警，跑过去时曲同已经在那儿了。',
      followUp: '他手里拿着检修扳手，可那天根本没有检修计划。'
    },
    {
      id: 't-su',
      speaker: '苏芮',
      publicLine: '林站长最近失眠，我给他开过安眠药。',
      followUp: '药柜少了一支镇静剂，但记录上写的是“正常消耗”。我没有签过那一行。'
    },
    {
      id: 't-huo',
      speaker: '霍恩',
      publicLine: '监控在 03:08 到 03:15 之间黑屏，我以为是老毛病。',
      followUp: '黑屏前最后一个画面，是曲同走进货运舱。他手里提着一个工具箱。'
    }
  ],
  truth: {
    culpritId: 'qu-tong',
    motive: '曲同利用货运权限走私，被林弥掌握清单。林弥准备在换班前上报，曲同必须先让他“意外死亡”。',
    method: '曲同先用镇静剂让林弥失去反抗，再篡改气闸循环制造失压，随后剪断货运舱监控线，利用调度权限删除泄压记录。',
    review:
      '能删除气闸日志、进入货运舱、又熟悉调度权限的人，只有曲同。缺失的镇静剂解释了林弥为何没有挣扎，冷凝水脚印则把他从气闸外侧带回了货舱。',
    keyClues: ['c1', 'c2', 'c5', 'c6']
  }
}

const lastMetro: ScriptSeed = {
  id: 'seed-last-metro',
  themeId: 'last-metro',
  themeTitle: '末班地铁',
  title: '末班地铁·失联的七分钟',
  logline: '监控盲区的七分钟，直播间突然黑屏。每个人都记得她，却没人记得她最后上了哪节车厢。',
  background:
    '午夜 23:45，主播罗一在末班地铁上直播。23:52，画面中断，最后一条弹幕是“别回头”。列车在下一站正常开门，罗一却再也没有出现。七分钟后，她的手机在车厢连接处被找到。',
  victim: '罗一',
  victimProfile: '人气主播，26 岁。死在末班车车厢连接处，手机屏幕停在直播中断界面。',
  characters: [
    {
      id: 'xu-yuan',
      name: '许愿',
      identity: '程序员 / 合租室友',
      age: '28 岁',
      publicProfile: '帮罗一维护直播设备，知道她所有账号密码。最近刚被公司裁员。'
    },
    {
      id: 'chen-wan',
      name: '陈婉',
      identity: '地铁乘务员',
      age: '32 岁',
      publicProfile: '固定跑末班车，对每个常客都眼熟。值班日志最近少了一页。'
    },
    {
      id: 'ma-xiao',
      name: '马骁',
      identity: '代驾司机 / 前男友',
      age: '30 岁',
      publicProfile: '欠着一笔钱，当晚送罗一到地铁站。订单时间后来被人改过。'
    },
    {
      id: 'liang-yin',
      name: '梁音',
      identity: '闺蜜 / 搭档主播',
      age: '27 岁',
      publicProfile: '和罗一共用团队与账号，最近粉丝数被罗一远远甩开。'
    }
  ],
  actNarrations: {
    opening:
      '末班车的灯比白天暗一半。你站在空荡荡的站台上，手机里还循环着那段中断的直播录像。罗一最后回头看了一眼，像是认出了谁。',
    investigation:
      '车厢、失物柜、站台监控，你把能看见的地方都看了一遍。真正关键的东西，往往藏在没人愿意再打开的地方。',
    discussion:
      '许愿说一直在语音，马骁说早就离开，陈婉说只是门没关好。三个人都提到了那七分钟，却没有人愿意先说自己在哪儿。',
    deepDive:
      '你调出员工卡记录和代驾后台，又回到车厢连接处。门缝里的耳环、被改过的时间、缺失的日志，把故事拼成另一条线。',
    accusation: '末班车已经回库。再等下去，所有记录都会被下一次运营覆盖。'
  },
  discussionPrompt: '把三个人的时间线并排写下来，找出那七分钟里谁说了谎。',
  suspicionPrompt: '指认你认定的凶手。错一次，真相就会被流量淹没。',
  earlySpots: [
    {
      id: 'spot-car',
      name: '车厢',
      description: '罗一的座位还留着半杯没喝完的咖啡。',
      clueId: 'c1'
    },
    {
      id: 'spot-lost',
      name: '失物柜',
      description: '一只贴着罗一名字的随身药盒被单独放在最上层。',
      clueId: 'c2'
    },
    {
      id: 'spot-platform',
      name: '站台监控',
      description: '监控室的值班表上，23:52 那一栏被圈了出来。',
      clueId: 'c3'
    }
  ],
  lateSpots: [
    {
      id: 'spot-joint',
      name: '车厢连接处',
      description: '门缝里卡着一点反光的东西。',
      clueId: 'c4'
    },
    {
      id: 'spot-duty',
      name: '值班室',
      description: '乘务日志摊在桌上，少了一页，压痕还在。',
      clueId: 'c6'
    },
    {
      id: 'spot-drive',
      name: '代驾记录',
      description: '后台订单的时间戳有被二次修改的痕迹。',
      clueId: 'c5'
    }
  ],
  clues: [
    {
      id: 'c1',
      title: '中断的手机',
      detail: '屏幕停在直播中断界面，最后一条弹幕：“别回头。”手机背面有一道新的划痕。',
      source: '车厢'
    },
    {
      id: 'c2',
      title: '被调换的药瓶',
      detail: '罗一的维生素瓶里装的是安眠药，瓶底有指甲划痕，像是被人匆忙拧开过。',
      source: '失物柜'
    },
    {
      id: 'c3',
      title: '盲区时刻表',
      detail: '23:52 到 23:59 是监控盲区。员工卡在该时段刷过一次，卡号属于运营组。',
      source: '站台监控'
    },
    {
      id: 'c4',
      title: '门缝里的耳环',
      detail: '一枚珍珠耳环卡在车厢连接处门缝，属于罗一身边最亲近的人。耳针有被扯断的痕迹。',
      source: '车厢连接处'
    },
    {
      id: 'c5',
      title: '被改时间的代驾单',
      detail: '订单显示马骁 23:40 已离开，但付款时间被改到 00:10，修改设备与罗一手机相同。',
      source: '代驾记录'
    },
    {
      id: 'c6',
      title: '缺失的乘务日志',
      detail: '日志少了一页，下一页的压痕写着“有人反复按紧急制动”。字迹是陈婉的。',
      source: '值班室'
    }
  ],
  testimonies: [
    {
      id: 't-xu',
      speaker: '许愿',
      publicLine: '23:50 我和罗一还在语音，她突然说有人上车了。',
      followUp: '语音里有一声很轻的“怎么是你”，然后信号就断了。'
    },
    {
      id: 't-ma',
      speaker: '马骁',
      publicLine: '我 23:40 就把她送到站，之后自己去接单了。',
      followUp: '订单时间不是我改的。我的账号只有她知道密码——也可能还有别人知道。'
    },
    {
      id: 't-chen',
      speaker: '陈婉',
      publicLine: '那趟车我按过一次紧急制动，因为连接处门没关好。',
      followUp: '日志我撕了一页，上面记着梁音刷员工卡进了驾驶室。她说只是去找罗一。'
    }
  ],
  truth: {
    culpritId: 'liang-yin',
    motive: '梁音与罗一共用账号和团队，长期被罗一压过一头。罗一准备单飞并带走全部商务资源，梁音决定在末班车上动手。',
    method: '梁音用罗一的账号密码改了代驾订单时间，借员工卡进入监控盲区，把罗一的药换成安眠药，并在连接处制造急停，让罗一在无人目击的七分钟里失去意识，随后将现场伪装成失联。',
    review:
      '耳环、员工卡记录和被改过的订单时间，把梁音放进了那七分钟。安眠药解释了罗一为什么没有呼救，紧急制动则解释了监控为什么恰好中断。马骁的嫌疑，只是被人提前写好的假时间线。',
    keyClues: ['c2', 'c3', 'c4', 'c6']
  }
}

export const scriptSeeds: ScriptSeed[] = [fogHarbor, lunarDock, lastMetro]

export function findSeed(themeId?: string, themeTitle?: string): ScriptSeed | undefined {
  if (themeId) {
    const byId = scriptSeeds.find(seed => seed.themeId === themeId)
    if (byId) return byId
  }
  if (themeTitle) {
    return scriptSeeds.find(seed => seed.themeTitle === themeTitle || seed.title === themeTitle)
  }
  return undefined
}

/** 自定义题材：用同一套五幕骨架生成一份可玩的兜底剧本 */
export function createCustomSeed(themeTitle: string): ScriptSeed {
  const title = themeTitle.trim() || '无名剧场'
  return {
    id: `seed-custom-${Date.now().toString(36)}`,
    themeId: 'custom',
    themeTitle: title,
    title: `${title}·未寄出的邀请函`,
    logline: `你收到一封没有署名的邀请函，来到“${title}”。主人死在反锁的书房，四位客人都说自己只是来赴约。`,
    background: `一场没有预告的聚会，把四位陌生人和你关在“${title}”。暴雨、断电、反锁的书房，还有一封被烧掉一半的邀请函。主人死在座钟停摆的那一刻，所有人都有不在场证明。`,
    victim: '顾廷',
    victimProfile: '这场聚会的主人，死在反锁的书房。座钟停在 22:40，桌上有一只打翻的药杯。',
    characters: [
      {
        id: 'lin-wan',
        name: '林晚',
        identity: '旧友',
        age: '30 岁',
        publicProfile: '与主人相识十年，最近因为一笔借款闹得不欢而散。披肩下摆沾着湿泥。'
      },
      {
        id: 'zhou-yi',
        name: '周医生',
        identity: '家庭医生',
        age: '45 岁',
        publicProfile: '每周来一次，熟悉主人的用药习惯。药箱里少了一瓶镇静剂。'
      },
      {
        id: 'guan-jia',
        name: '老许',
        identity: '管家',
        age: '56 岁',
        publicProfile: '在宅子里待了二十年，对每一道门和后门插销都了如指掌。'
      },
      {
        id: 'xiao-man',
        name: '小满',
        identity: '临时帮工',
        age: '21 岁',
        publicProfile: '第一天来帮工，却知道书房有一道很少有人走的后门。'
      }
    ],
    actNarrations: {
      opening: '雨声把整座宅子包住。你推开门时，客厅的座钟正好敲响十一点，可它显示的却是 22:40。',
      investigation: '书房的锁从里面反锁，窗户关着，后门的插销却被人从内侧拨开过。你开始逐一检查现场。',
      discussion: '四个人坐在客厅，谁都不看谁。林晚说自己在打电话，周医生说在配药，老许说在厨房，小满说自己迷路了。',
      deepDive: '你重新比对座钟、药杯和后门的时间。有人刻意让所有钟表慢了七分钟，也有人在等这七分钟。',
      accusation: '雨小了一些。你知道，再拖下去，这栋房子会替凶手把最后一点痕迹擦干净。'
    },
    discussionPrompt: '把每个人的行动时间和座钟的误差对齐，找出谁在利用时间差。',
    suspicionPrompt: '凶手就在这四个人里。选择你要指认的人。',
    earlySpots: [
      {
        id: 'spot-study',
        name: '书房',
        description: '座钟停在 22:40，书桌抽屉半开。',
        clueId: 'c1'
      },
      {
        id: 'spot-hall',
        name: '客厅',
        description: '沙发扶手上搭着一条沾泥的披肩。',
        clueId: 'c2'
      },
      {
        id: 'spot-kitchen',
        name: '厨房',
        description: '药杯被冲过，杯底还留着苦味。',
        clueId: 'c3'
      }
    ],
    lateSpots: [
      {
        id: 'spot-backdoor',
        name: '后门',
        description: '插销上有新鲜的金属划痕。',
        clueId: 'c4'
      },
      {
        id: 'spot-fire',
        name: '壁炉',
        description: '灰烬里压着半页没烧完的信。',
        clueId: 'c5'
      },
      {
        id: 'spot-butler',
        name: '管家房',
        description: '床头放着一只比座钟快七分钟的怀表。',
        clueId: 'c6'
      }
    ],
    clues: [
      {
        id: 'c1',
        title: '停摆的座钟',
        detail: '书房座钟停在 22:40，机芯却有被回拨过的痕迹。真正的死亡时间可能晚七分钟。',
        source: '书房'
      },
      {
        id: 'c2',
        title: '沾泥的披肩',
        detail: '林晚的披肩下摆有湿泥，泥点方向与后门台阶一致。',
        source: '客厅'
      },
      {
        id: 'c3',
        title: '打翻的药杯',
        detail: '药杯残留苦味，检出镇静剂成分。杯沿只有主人的指纹。',
        source: '厨房'
      },
      {
        id: 'c4',
        title: '被拨开的后门',
        detail: '后门插销从内侧被拨开，门外泥地上有一串离开又返回的脚印。',
        source: '后门'
      },
      {
        id: 'c5',
        title: '烧了一半的信',
        detail: '残信写着“今晚把钱还清，否则我就把当年的事说出去”，落款是顾廷。',
        source: '壁炉'
      },
      {
        id: 'c6',
        title: '快七分钟的怀表',
        detail: '管家怀表比座钟快七分钟。他说是习惯，但座钟恰好被人回拨了七分钟。',
        source: '管家房'
      }
    ],
    testimonies: [
      {
        id: 't-lin',
        speaker: '林晚',
        publicLine: '22:30 到 23:00 我一直在客厅打电话，老许可以作证。',
        followUp: '其实我出去过一次，从后门。我只是不想让别人知道我欠他钱。'
      },
      {
        id: 't-zhou',
        speaker: '周医生',
        publicLine: '我 22:40 给他送过药，那时他还活着。',
        followUp: '药里确实有镇静剂，但剂量不足以致死。杯子是我后来冲的，我怕惹麻烦。'
      },
      {
        id: 't-xu',
        speaker: '老许',
        publicLine: '我一直在厨房，听见座钟敲了十一下才上楼。',
        followUp: '座钟早就慢了七分钟，我提醒过主人，他没让人修。'
      }
    ],
    truth: {
      culpritId: 'lin-wan',
      motive: '林晚欠顾廷一大笔钱，顾廷以旧事要挟，逼她当晚还清。她拿不出钱，也不想再被控制。',
      method: '林晚先把座钟回拨七分钟制造时间差，再从后门离开制造不在场证明；她提前把镇静剂放进药杯，待顾廷失去反抗后回到书房完成杀害，最后从后门返回客厅。',
      review:
        '座钟的七分钟误差、后门的泥脚印和那封提到“把钱还清”的残信，共同指向林晚。她所谓一直在客厅的电话，其实有一段无人能证明的空白。',
      keyClues: ['c1', 'c2', 'c4', 'c5']
    }
  }
}
