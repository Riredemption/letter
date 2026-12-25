import Taro from '@tarojs/taro'

import { readStorageValue, writeStorageValue } from './storage'

const DEVICE_ID_KEY = 'scriptkill_device_id_v1'

function createDeviceId(): string {
  const random = Math.random().toString(36).slice(2, 10)
  return `dev-${Date.now().toString(36)}-${random}`
}

/** 匿名进度用的设备标识：首次访问生成并持久化，长度控制在服务端 128 字符内 */
export function getDeviceId(): string {
  const stored = readStorageValue<string>(DEVICE_ID_KEY)
  if (typeof stored === 'string' && stored.trim()) return stored.trim()

  const created = createDeviceId()
  writeStorageValue(DEVICE_ID_KEY, created)
  return created
}

export function getDeviceName(): string {
  if (process.env.TARO_ENV !== 'h5') return 'WeChat MiniProgram'
  try {
    const info = Taro.getSystemInfoSync()
    return [info.brand, info.model].filter(Boolean).join(' ') || 'H5 Browser'
  } catch {
    return 'H5 Browser'
  }
}
