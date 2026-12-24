# 亚马逊供应链与库存管理工作台（基于领星 MCP）

面向亚马逊 FBA 卖家的本地供应链补货与库存推演工作台。直连**领星 MCP** 实时拉取任意负责人、任意站点（美国 / 加拿大 / 英国 / 德国 / 法国 / 意大利 / 西班牙 / 荷兰 / 波兰 / 瑞典）的 Listing 销量、全链路库存、在途货件与工厂采购单，通过 **三层动态预测 + 5 仓错峰到仓 180 天逐日闭环模拟**，将亚马逊架上库存精准控制在 **30–45 天良性安全带**，并自动生成 **5 仓海运发货计划** 与 **工厂采购下单计划**。

## 核心功能

1. **库存健康总览看板**
   - 30–45 天架上良性达标率、高危断货/积压统计、DOS 健康分布条、全链路总库存水位、近期紧急发货与工厂采购预算汇总。
   - 自动识别 **断货/限流导致的近期日销失真 MSKU**，支持一键采用纠偏日销。
2. **MSKU 销量与全链路库存明细表**
   - 同屏查看 7/14/30 天日均销量、FBA 架上（可售 + FC 转运/处理中）、FBA 在途、海外仓/AWD、国内本地仓、采购在制与当前/含在途 DOS。
   - 支持行内覆写预期日销、单品切换 5 仓物流渠道、修改箱规、暂停清仓品补货，以及抬头行与首列双冻结。
3. **180 天逐日库存推演曲线 + 换新链接推演**
   - 对比「不发新货自然消耗」与「按建议发货后」的 180 天曲线，严格将稳态架上 DOS 控幅在「下限～上限」绿色安全带中间；排期卡片右侧支持**一键切换不同货运模板（5仓普船 / 美森快船 / 单仓锁仓 / 空派直发）**并实时联动更新上方曲线与到仓柱状图。
   - 下方**单日库存与到仓明细卡永久常驻**（固定双行防抖动高度，鼠标滑动 180 天绝不跳动），支持点击曲线锁定单日、前/后一天微调与一键复制明细，鼠标移开不会消失。
   - 内置 **「换新链接推演」** 模式：针对老链接停发清库、新链接接棒场景，自动测算老链接清完日、新链接最晚工厂下单日、首批换标海运发货日与各仓拆解。
   - 底部集成 **AI 站外营销话术生成**（适配 ClickDeal 等欧美折扣站），自动带入当前 MSKU 参数与在跑 Deal，一键生成日常/Deal 英文营销话术。
4. **5 仓海运发货计划表（按 MSKU）**
   - 按 7/14/21/30 天节奏合并海运批次、按箱规向上取整、展开查看 5 仓错峰分货量与预计上架日，校核国内现货/在制供给，支持手工微调草稿与 Excel CSV 一键导出。
5. **工厂采购下单计划表（按本地 SKU 聚合 · 跨运营/跨站归属拆分与联合汇总）**
   - **独立核算 + 临时借用模式**：按领星采购单/采购计划的提报人与目标站点自动区分「本人货」「他人/跨站货」「公共/未标提报人单」；默认各自独立用自己的货（不把美加等其他运营的在制误算进自己的可用池），同时展示全司总货池，支持展开任意 SKU 按单勾选 **「临时借用此单」** 实时重算缺口、建议采购量与 180 天发货 FIFO 货源标签。
   - **全司跨站联合汇总视图**：自动聚合本地已缓存的多负责人/多站点快照（如美国 + 加拿大），对共用同一本地 SKU 的国内仓现货与全司在制去重合并，对比各运营独立需求与自有在制余缺，一键识别跨运营共用 SKU 与内部借货调拨机会，支持双视图 Excel CSV 导出。
   - 完整支持多品采购单分页与全量明细拉取（`max_item_number=200`），避免单张大采购单超过 5 个 SKU 时明细被截断。
6. **参数与活动日历配置中心**
   - 自定义目标安全带、7/14/30 天日销权重、自动当月去季节化、12 个月淡旺季系数，内置 **5 仓普船 / 美森快船 / 单仓直发锁仓 / 空派直发** 四套头程渠道模板（配比与到仓天数均可自由修改）。
   - **双轨秒杀与大促日历**：支持每次同步自动从领星 MCP 拉取**亚马逊已报名秒杀（Best Deal / Lightning Deal 等）**并独立设置倍率（活动被取消/撤回时自动剔除），同时完整保留**自定义预测秒杀/大促（支持弹窗搜索多选 MSKU）**。
7. **多负责人 + 多国家站点 + 一键 MCP 实时同步**
   - 顶部支持下拉单选负责人与站点，右上角点击 **「获取最新数据」** 即通过领星 MCP 实时同步最新数据，所有配置与草稿自动持久化保存在本地 `data/` 目录（只读领星，不直接往领星写单）。

---

## 环境要求

- **Node.js >= 18**（推荐 Node 20+ / 24+，后端零外部依赖）
- 拥有有效的 **领星 MCP (`LingXing-MCP`)** 访问密钥（`X-Mcp-Key`）

---

## 快速开始

### 1. 克隆项目

```bash
git clone https://github.com/filmusife/amazon-lingxing-Supply.git
cd amazon-lingxing-Supply
```

### 2. 配置你自己的领星 MCP 密钥（三选一）

本仓库**不包含任何 MCP 密钥或本地数据**，请按以下任一方式配置你自己的领星 MCP：

- **方式 A（推荐，本地配置文件）**：复制 [mcp.local.example.json](./mcp.local.example.json) 为 `mcp.local.json`，填入你的 `X-Mcp-Key`：
  ```json
  {
    "mcpServers": {
      "LingXing-MCP": {
        "type": "streamableHttp",
        "url": "https://openmcp.lingxing.com/mcp-servers/lingxing-mcp",
        "headers": {
          "X-Mcp-Key": "替换为你自己的领星X-Mcp-Key"
        }
      }
    }
  }
  ```
- **方式 B（环境变量）**：设置环境变量 `LINGXING_MCP_URL` 和 `LINGXING_MCP_KEY`（或通过 `MCP_CONFIG_PATH` 指向你已有的 `mcp_config.json`）。
- **方式 C（Antigravity 用户免配置）**：若本机 `~/.gemini/config/mcp_config.json` 中已配置 `LingXing-MCP`，程序会自动识别读取，无需重复配置。

### 3. 启动工作台

- **Windows 用户**：直接双击 `start.bat`（首次运行会自动安装前端依赖并编译，随后自动打开 `http://localhost:3880`）。
- **命令行 / macOS / Linux 用户**：
  ```bash
  cd web && npm install && npm run build && cd ..
  node server.js
  ```
  浏览器访问 `http://localhost:3880`，首次进入选择负责人与站点后点击 **「立即通过领星 MCP 获取最新数据」** 即可开始使用。

---

## AI 站外营销话术生成（适配 ClickDeal 等站外推广）

在 **「180 天逐日推演」** 页面底部新增 **AI 站外营销话术生成** 卡片，帮助运营结合实时库存水位与促销排期快速产出高转化英文站外帖：

- **双协议 AI 模型接入**：支持自由切换 **OpenAI 兼容规范**（官方 OpenAI、DeepSeek、OneAPI/NewAPI、硅基流动等中转站，自动适配基础地址）与 **Google Gemini REST 规范**（官方 `generativelanguage.googleapis.com` 及代理），支持自定义 Base URL、Model 与一键 **「测试连接」**。
- **实时绑定当前 MSKU 上下文**：自动带入选中 MSKU 的 ASIN、亚马逊商品链接、站点与当前售价、架上库存/DOS、健康状态，以及领星同步的进行中 Deal 秒杀日期，无需手动反复复制基础参数。
- **双模式英文站外话术**：
  - **日常营销话术**：自然地道的英文社区/社交种草推广文案，适合 ClickDeal、Facebook 群组或论坛日常引流。
  - **Deal 营销话术**：专为 **ClickDeal / Slickdeals / Facebook 欧美折扣群** 优化的促销发帖格式，自动突出原价与折后价、折扣力度（% OFF）、Promo Code / Coupon、核心卖点与截止日期，支持一键复制与历史版本切换。
- **密钥仅存本地**：所有 AI 接口地址与 API Key 均保存在本地 `data/user_config.json`（已列入 `.gitignore`），绝不会上传至 Git 仓库；`config.example.json` 仅包含空密钥默认模板。

---

## Git 版本管理与回滚

为方便非开发背景的卖家安全体验新功能并随时回退，项目内置了可视化回滚脚本与版本标签规范：

### 方式一：Windows 一键交互脚本（推荐）

直接双击根目录下的 `git-rollback.bat`，界面会显示当前所在版本、最近 15 条提交记录与所有版本标签，按数字键即可完成：

1. **创建安全备份快照**：自动保存当前改动并打时间戳标签（`backup-YYYYMMDD-HHMM`）。
2. **安全回滚到指定版本**：输入任意 Commit 编号或版本标签（如 `v1.0.0-before-ai-marketing`），脚本会**先自动创建保护分支 `backup-before-rollback-YYYYMMDD-HHMM`** 确保任何内容绝不丢失，再安全切换代码并**自动重新编译前端 `web/dist`**。
3. **恢复回到最新 `main` 主分支**：随时一键切回最新主线版本并重编前端。
4. **查看完整提交历史与标签列表**：浏览全部历史节点与保护分支。

> **本地数据零风险**：`data/`（领星数据快照、用户配置与 AI API Key）以及 `mcp.local.json` 均已被 `.gitignore` 忽略，任何回滚或切换版本操作都**不会删除或修改**您的业务数据与密钥。回滚完成后若工作台正在运行，重启 `start.bat` 即可生效。

### 方式二：常用手动 Git 命令

```bash
# 查看所有版本标签与最近提交
git tag -l
git log --oneline --decorate -n 15

# 给当前状态打一个带说明的版本标签
git tag -a backup-manual -m "手动备份节点"

# 安全回滚到指定标签或 Commit（先建保护分支，再切换并重编前端）
git branch backup-before-rollback
git checkout v1.0.0-before-ai-marketing
cd web && npm run build && cd ..

# 恢复回到最新 main 分支
git checkout main
cd web && npm run build && cd ..
```

---

## 目录结构

```text
├── server.js                 # 零依赖 Node.js 本地服务与持久化 API（含 /api/ai/* 接口，默认端口 3880）
├── lib/
│   ├── lingxingSync.js       # 领星 MCP Streamable HTTP 客户端、顺序节流同步与在途对账
│   └── aiCopywriter.js       # 零依赖 AI 话术生成客户端（支持 OpenAI 兼容 & Google Gemini 双协议）
├── web/                      # React + Vite + Tailwind CSS 前端工作台
│   └── src/
│       ├── engine/inventoryEngine.js  # 三层预测、180天5仓错峰闭环推演与换新链接推演引擎
│       └── components/                # 6大核心工作台页面组件 + AI 站外营销话术卡片
├── config.example.json       # 默认参数模板（首次启动自动初始化为 data/user_config.json）
├── mcp.local.example.json    # 领星 MCP 本地配置模板
├── start.bat                 # Windows 一键安装/编译/启动脚本
└── git-rollback.bat          # Windows 一键版本备份与安全回滚交互工具
```

## 数据隐私与安全说明

- `data/` 目录（所有拉取的领星数据快照、负责人列表、用户参数、草稿与本地保存的 `data/user_config.json` AI API Key）及 `mcp.local.json`、`.env` 均已加入 `.gitignore`，不会被提交至代码仓库，也不会被 Git 回滚操作删除。
- 系统对领星 MCP 为**纯只读查询**，不会自动在领星 ERP 中创建或修改任何采购单或发货单。
