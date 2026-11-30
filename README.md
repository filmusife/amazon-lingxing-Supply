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
   - 对比「不发新货自然消耗」与「按 5 仓错峰发货后」的 180 天曲线，严格将稳态架上 DOS 控幅在「下限～上限」绿色安全带中间。
   - 内置 **「换新链接推演」** 模式：针对老链接停发清库、新链接接棒场景，自动测算老链接清完日、新链接最晚工厂下单日、首批换标海运发货日与 5 仓拆解。
4. **5 仓海运发货计划表（按 MSKU）**
   - 按 7/14/21/30 天节奏合并海运批次、按箱规向上取整、展开查看 5 仓错峰分货量与预计上架日，校核国内现货/在制供给，支持手工微调草稿与 Excel CSV 一键导出。
5. **工厂采购下单计划表（按本地 SKU 聚合）**
   - 自动聚合共用同一本地 SKU 的所有 MSKU 未来需求，扣减国内仓现货、在制采购单与待审批计划，结合工厂交期、MOQ、箱规与采购单价反推最晚下单日与资金预算，支持 Excel CSV 导出。
6. **参数与活动日历配置中心**
   - 自定义目标安全带、7/14/30 天日销权重、自动当月去季节化、12 个月淡旺季系数、多套 5 仓头程渠道模板，以及支持 **弹窗搜索多选 MSKU** 的秒杀（LD/BD/7DD）与大促活动日历。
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

## 目录结构

```text
├── server.js                 # 零依赖 Node.js 本地服务与持久化 API（默认端口 3880）
├── lib/
│   └── lingxingSync.js       # 领星 MCP Streamable HTTP 客户端、顺序节流同步与在途对账
├── web/                      # React + Vite + Tailwind CSS 前端工作台
│   └── src/
│       ├── engine/inventoryEngine.js  # 三层预测、180天5仓错峰闭环推演与换新链接推演引擎
│       └── components/                # 6大核心工作台页面组件
├── config.example.json       # 默认参数模板（首次启动自动初始化为 data/user_config.json）
├── mcp.local.example.json    # 领星 MCP 本地配置模板
└── start.bat                 # Windows 一键安装/编译/启动脚本
```

## 数据隐私与安全说明

- `data/` 目录（所有拉取的领星数据快照、负责人列表、用户参数与草稿）及 `mcp.local.json`、`.env` 均已加入 `.gitignore`，不会被提交至代码仓库。
- 系统对领星 MCP 为**纯只读查询**，不会自动在领星 ERP 中创建或修改任何采购单或发货单。
