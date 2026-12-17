# letter

原有互动情书单页 `index.html` 与 `robots.txt` **保持原样，未做任何修改**（隐私与收录设置不变）。

新增独立双端客户端：

- `apps/client`：**「AI 剧本杀」微信小程序 + H5 MVP**（Taro 4 + React 18 + TypeScript），复用原骨架的工程配置与主题令牌，页面、内容与业务逻辑已全部替换。详见 [apps/client/README.md](apps/client/README.md)。
- `pnpm-workspace.yaml`：声明 `apps/*` 工作区，便于在仓库根目录统一安装依赖。

## 快速开始

```bash
pnpm install
cd apps/client
pnpm dev:h5        # H5 开发
pnpm build:h5      # H5 构建，产物 dist/h5
pnpm build:weapp   # 小程序构建，产物 dist/weapp（微信开发者工具导入 apps/client）
```

默认未配置后端，剧本、问答、额度与进度使用本地 Mock，可完整体验「游客第一幕 → Mock 登录 → 五幕 → 指认复盘」。接口契约、联调方式与已知限制见 `apps/client/README.md`。
