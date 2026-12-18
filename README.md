# railway-vless

Node 网页应用，监听 8080 端口（可用 `PORT` 环境变量覆盖）。

## 路由

- `GET /` 返回 `ok`
- `GET /sub` 返回 base64 编码的 VLESS 订阅（两条节点）
- `WS /ws` VLESS over WebSocket 服务端

## 环境变量

| 变量 | 说明 | 默认 |
|---|---|---|
| `PORT` | 监听端口 | `8080` |
| `UUID` | VLESS UUID，部署时在平台环境变量里设置，不要写进代码或公开仓库 | 读本地 `.uuid` 文件，没有则生成并存入该文件 |
| `NODE_US_HOST` | 美国节点公开域名 | `us-placeholder.up.railway.app` |
| `NODE_SG_HOST` | 新加坡节点公开域名 | `sg-placeholder.up.railway.app` |
| `NODE_US_NAME` / `NODE_SG_NAME` | 节点备注名 | 美国加利福尼亚 / 新加坡 |

## 本地运行

```bash
npm install
npm start
curl http://127.0.0.1:8080/
curl http://127.0.0.1:8080/sub | base64 -d
```

## 注意

- `.uuid` 是本地密钥文件，已在 `.gitignore` 中，不要提交到任何仓库、不要公开。
- 部署到 Railway 时，在每个服务的环境变量里设置同一个 `UUID`，并把两个服务的公开域名填到 `NODE_US_HOST` / `NODE_SG_HOST`。
- 订阅链接格式：`vless://<UUID>@<域名>:443?encryption=none&security=tls&type=ws&host=<域名>&path=%2Fws#<备注>`
