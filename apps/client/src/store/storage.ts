import Taro from '@tarojs/taro'

import { PROGRESS_STORAGE_KEY, type ProgressState } from './progress'

/**
 * 存储适配：Taro.setStorageSync 在 H5 落到 localStorage，在小程序落到 wx storage，
 * 两端共用同一份逻辑；异常统一吞掉，保证存档损坏时按新进度继续。
 */
export function readStoredProgress(): unknown {
  try {
    const raw = Taro.getStorageSync(PROGRESS_STORAGE_KEY)
    if (!raw) return null
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch (error) {
    console.warn('[storage] 本地进度读取失败，按新进度处理', error)
    return null
  }
}

export function writeStoredProgress(progress: ProgressState): void {
  try {
    Taro.setStorageSync(PROGRESS_STORAGE_KEY, progress)
  } catch (error) {
    console.warn('[storage] 本地进度写入失败', error)
  }
}

export function clearStoredProgress(): void {
  try {
    Taro.removeStorageSync(PROGRESS_STORAGE_KEY)
  } catch (error) {
    console.warn('[storage] 本地进度清理失败', error)
  }
}
