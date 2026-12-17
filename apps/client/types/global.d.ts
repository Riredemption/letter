/// <reference types="@tarojs/taro" />

declare module '*.png'
declare module '*.gif'
declare module '*.jpg'
declare module '*.jpeg'
declare module '*.svg'
declare module '*.css'
declare module '*.scss'
declare module '*.sass'

declare namespace NodeJS {
  interface ProcessEnv {
    /** 构建模式，由 Taro 注入 */
    NODE_ENV: 'development' | 'production'
    /** 当前构建平台，由 Taro 注入 */
    TARO_ENV: 'weapp' | 'h5' | 'swan' | 'alipay' | 'tt' | 'qq' | 'jd'
    /** 可选的小程序 AppID，在 .env.* 中配置 */
    TARO_APP_ID?: string
    /** 后端接口基地址；留空表示纯本地 mock 模式 */
    TARO_APP_API_BASE?: string
    /** H5 公众号授权 AppID；微信外或未配置时只能游客试玩 */
    TARO_APP_OAUTH_APPID?: string
  }
}
