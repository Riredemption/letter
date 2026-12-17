import Taro from '@tarojs/taro'

/**
 * 存储适配：H5 落到 localStorage，小程序落到 wx storage。
 * 所有读写都做异常兜底，缓存损坏时按空数据处理。
 */
export function readStorageValue<T>(key: string): T | null {
  try {
    const raw = Taro.getStorageSync(key)
    if (!raw) return null
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as T
      } catch {
        return raw as unknown as T
      }
    }
    return raw as T
  } catch (error) {
    console.warn(`[storage] 读取 ${key} 失败`, error)
    return null
  }
}

export function writeStorageValue<T>(key: string, value: T): void {
  try {
    Taro.setStorageSync(key, value)
  } catch (error) {
    console.warn(`[storage] 写入 ${key} 失败`, error)
  }
}

export function removeStorageValue(key: string): void {
  try {
    Taro.removeStorageSync(key)
  } catch (error) {
    console.warn(`[storage] 删除 ${key} 失败`, error)
  }
}
