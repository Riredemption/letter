export interface Clock {
  now(): Date;
}

/** 生产使用的系统时钟 */
export const systemClock: Clock = {
  now: () => new Date(),
};

/** 固定时钟，便于测试跨日重置与会话过期 */
export function fixedClock(iso: string): Clock {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) throw new Error(`fixedClock 收到非法时间：${iso}`);
  return { now: () => new Date(timestamp) };
}
