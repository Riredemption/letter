export interface TemplateVars {
  her?: string
  me?: string
  n?: number | string
  name?: string
  current?: number | string
  total?: number | string
}

const TOKEN = /\{(her|me|n|name|current|total)\}/g

/** 统一处理内容配置里的占位符，避免在页面里做字符串拼接 */
export function formatText(template: string, vars: TemplateVars = {}): string {
  return template.replace(TOKEN, (match, key: string) => {
    const value = vars[key as keyof TemplateVars]
    return value === undefined ? match : String(value)
  })
}
