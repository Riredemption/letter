# letter

原有互动情书单页（`index.html`）与 `robots.txt` 保持原样，未做任何修改。

新增跨端前端骨架：

- `apps/client`：微信小程序 + H5 双端项目（Taro 4 + React 18 + TypeScript），详见 [apps/client/README.md](apps/client/README.md)。
- `pnpm-workspace.yaml`：声明 `apps/*` 工作区，便于在仓库根目录统一安装依赖。

## 快速开始

```bash
pnpm install
cd apps/client
pnpm dev:h5        # H5 开发
pnpm build:h5      # H5 构建，产物 dist/h5
pnpm build:weapp   # 小程序构建，产物 dist/weapp（微信开发者工具导入 apps/client）
```

内容配置、接口约定、目录说明与已知限制见 `apps/client/README.md`。
