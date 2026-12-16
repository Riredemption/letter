import Taro from '@tarojs/taro'

export type RouteParams = Record<string, string | number | undefined>

export function buildUrl(route: string, params?: RouteParams): string {
  if (!params) return route
  const query = Object.keys(params)
    .filter(key => params[key] !== undefined)
    .map(key => `${key}=${encodeURIComponent(String(params[key]))}`)
    .join('&')
  return query ? `${route}?${query}` : route
}

/** 主流程跳转：替换当前页，避免返回栈越堆越深 */
export function replaceScreen(route: string, params?: RouteParams) {
  return Taro.redirectTo({ url: buildUrl(route, params) })
}

/** 覆盖层页面（信匣）用压栈方式打开，便于返回 */
export function pushScreen(route: string, params?: RouteParams) {
  return Taro.navigateTo({ url: buildUrl(route, params) })
}

export function goBack(): void {
  Taro.navigateBack({ delta: 1 }).catch(() => {
    // 直接打开该页时没有上级页面，由调用方兜底跳转
  })
}
