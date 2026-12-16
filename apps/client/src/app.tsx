import './app.scss'

/**
 * Taro 应用入口：页面级状态都在各自页面里通过 store/useProgress 管理，
 * 这里只负责挂载全局样式，不再承担业务逻辑。
 */
function App({ children }: { children?: React.ReactNode }) {
  return children
}

export default App
