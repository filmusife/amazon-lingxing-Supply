const fs = require('fs');
const os = require('os');
const path = require('path');

const LOCAL_MCP_PATH = path.join(__dirname, '..', 'mcp.local.json');
const DEFAULT_GEMINI_MCP_PATH = path.join(os.homedir(), '.gemini', 'config', 'mcp_config.json');
const USER_CONFIG_PATH = path.join(__dirname, '..', 'data', 'user_config.json');

const MARKETPLACES = [
  { code: 'US', mid: 1, name: '美国', region: 'NA', currency: 'USD', symbol: '$' },
  { code: 'CA', mid: 2, name: '加拿大', region: 'NA', currency: 'CAD', symbol: 'CA$' },
  { code: 'UK', mid: 4, name: '英国', region: 'EU', currency: 'GBP', symbol: '£' },
  { code: 'DE', mid: 5, name: '德国', region: 'EU', currency: 'EUR', symbol: '€' },
  { code: 'FR', mid: 6, name: '法国', region: 'EU', currency: 'EUR', symbol: '€' },
  { code: 'IT', mid: 7, name: '意大利', region: 'EU', currency: 'EUR', symbol: '€' },
  { code: 'ES', mid: 8, name: '西班牙', region: 'EU', currency: 'EUR', symbol: '€' },
  { code: 'NL', mid: 15, name: '荷兰', region: 'EU', currency: 'EUR', symbol: '€' },
  { code: 'PL', mid: 19, name: '波兰', region: 'EU', currency: 'PLN', symbol: 'zł' },
  { code: 'SE', mid: 18, name: '瑞典', region: 'EU', currency: 'SEK', symbol: 'kr' },
];

function getMarketplace(code = 'US') {
  const upper = String(code || 'US').toUpperCase();
  return MARKETPLACES.find((m) => m.code === upper) || MARKETPLACES[0];
}

function loadLingXingMcpConfig() {
  // 1. Environment variables (recommended for server/Docker deployments)
  if (process.env.LINGXING_MCP_URL && process.env.LINGXING_MCP_KEY) {
    return {
      url: process.env.LINGXING_MCP_URL,
      headers: { 'X-Mcp-Key': process.env.LINGXING_MCP_KEY },
    };
  }

  // 2. Explicit MCP_CONFIG_PATH, local mcp.local.json, or default Antigravity mcp_config.json
  const candidates = [
    process.env.MCP_CONFIG_PATH,
    LOCAL_MCP_PATH,
    DEFAULT_GEMINI_MCP_PATH,
  ].filter(Boolean);

  for (const cfgPath of candidates) {
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      const lx = cfg?.mcpServers?.['LingXing-MCP'] || (cfg?.url && cfg?.headers ? cfg : null);
      if (lx && lx.url) {
        return lx;
      }
    } catch {}
  }

  throw new Error(
    '未检测到领星 MCP 配置。请复制 mcp.local.example.json 为 mcp.local.json 并填入你的 X-Mcp-Key，或配置环境变量 LINGXING_MCP_URL / LINGXING_MCP_KEY。'
  );
}

class LingXingMcpClient {
  constructor() {
    this.cfg = loadLingXingMcpConfig();
    this.sessionId = null;
    this.reqId = 1;
  }

  async rpc(method, params) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(this.cfg.headers || {}),
    };
    if (this.sessionId) {
      headers['mcp-session-id'] = this.sessionId;
    }

    const res = await fetch(this.cfg.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: this.reqId++,
        method,
        params,
      }),
    });

    const sid = res.headers.get('mcp-session-id');
    if (sid) this.sessionId = sid;

    const ct = res.headers.get('content-type') || '';
    const txt = await res.text();
    if (!res.ok) {
      throw new Error(`LingXing-MCP HTTP ${res.status}: ${txt.slice(0, 200)}`);
    }

    let parsed = null;
    if (ct.includes('text/event-stream')) {
      const lines = txt.split(/\r?\n/).filter((l) => l.startsWith('data:'));
      for (const l of lines) {
        try {
          parsed = JSON.parse(l.slice(5).trim());
        } catch {}
      }
    } else {
      parsed = JSON.parse(txt);
    }

    if (parsed?.error) {
      throw new Error(`MCP RPC Error: ${parsed.error.message || JSON.stringify(parsed.error)}`);
    }
    return parsed?.result;
  }

  async init() {
    await this.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'amazon-inventory-workbench', version: '1.1.0' },
    });
  }

  async callAction(toolId, params, maxRetries = 3) {
    let lastErr = null;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await this.rpc('tools/call', {
          name: 'action',
          arguments: { toolId, params },
        });
        const text = result?.content?.[0]?.text || '';
        if (!text) return null;
        let parsed = null;
        try {
          parsed = JSON.parse(text);
        } catch {
          return { raw: text };
        }
        // Retry if LingXing MCP returned transient rate-limit / code 500
        if (parsed && parsed.code !== 1 && attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 450 * attempt));
          continue;
        }
        return parsed;
      } catch (e) {
        lastErr = e;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 450 * attempt));
          continue;
        }
      }
    }
    if (lastErr) throw lastErr;
    return null;
  }
}

function toFloat(v, def = 0) {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

function toInt(v, def = 0) {
  return Math.round(toFloat(v, def));
}

function formatDateLocal(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateTimeLocal(dt) {
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const ss = String(dt.getSeconds()).padStart(2, '0');
  return `${formatDateLocal(dt)} ${hh}:${mm}:${ss}`;
}

function addDaysStr(dateStr, days) {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function diffDaysStr(aStr, bStr) {
  const [ay, am, ad] = aStr.slice(0, 10).split('-').map(Number);
  const [by, bm, bd] = bStr.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000);
}

function loadUserChannelConfig() {
  try {
    if (fs.existsSync(USER_CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(USER_CONFIG_PATH, 'utf-8'));
      if (parsed && Array.isArray(parsed.channels)) {
        return {
          channels: parsed.channels,
          defaultChannelId: parsed.global?.defaultChannelId || 'ocean_standard_5wh',
        };
      }
    }
  } catch {}
  return { channels: [], defaultChannelId: 'ocean_standard_5wh' };
}

function getChannelWeightedTransit(channel, fallback = 40) {
  const whs = channel?.warehouses || [];
  if (whs.length === 0) return fallback;
  const ratioSum = whs.reduce((s, w) => s + (Number(w.ratio) || 0), 0) || whs.length;
  const weighted = whs.reduce((s, w) => {
    const r = Number(w.ratio) > 0 ? Number(w.ratio) : 1 / whs.length;
    return s + (Number(w.transitDays) || fallback) * (r / ratioSum);
  }, 0);
  return Math.max(1, Math.round(weighted));
}

function findConfiguredTransitDays(channel, regionCode) {
  const whs = channel?.warehouses || [];
  if (whs.length === 0) return null;
  const exact = whs.find((w) => String(w.code || '').toUpperCase() === regionCode);
  if (exact && Number(exact.transitDays) > 0) return Math.max(1, Math.round(Number(exact.transitDays)));
  if (regionCode === 'SOUTHWEST') {
    const w = whs.find((x) => String(x.code || '').toUpperCase() === 'WEST');
    const m = whs.find((x) => String(x.code || '').toUpperCase() === 'MIDWEST');
    if (w && m) return Math.round((Number(w.transitDays) + Number(m.transitDays)) / 2);
    if (w) return Math.round(Number(w.transitDays));
  }
  if (regionCode === 'SOUTH') {
    const m = whs.find((x) => String(x.code || '').toUpperCase() === 'MIDWEST');
    const e = whs.find((x) => String(x.code || '').toUpperCase() === 'EAST');
    if (m && e) return Math.round((Number(m.transitDays) + Number(e.transitDays)) / 2);
    if (e) return Math.round(Number(e.transitDays));
  }
  return null;
}

function inferFcRegion(fcCode, channelName = '') {
  const text = `${fcCode || ''} ${channelName || ''}`.toUpperCase();
  if (
    /(ONT|LAX|LGB|SBD|SNA|SMF|SCK|OAK|SJC|POC|FAT|PSP|LAS|PHX|GEU|GYR|TCY|MCE|VGT|RNO|PDX|SEA|BFI|MIT|美西|洛杉矶|加州|奥克兰)/.test(
      text
    )
  ) {
    return { code: 'WEST', region: '美西仓', estDays: 28 };
  }
  if (/(DFW|FTW|HOU|SAT|AUS|DAL|ELP|DEN|SLC|ABQ|AFW|IAH|OKC|美西南|西南|达拉斯|休斯顿)/.test(text)) {
    return { code: 'SOUTHWEST', region: '美西南仓', estDays: 35 };
  }
  if (
    /(ORD|MDW|IND|CMH|CVG|DTW|MSP|MKE|STL|MCI|MEM|BNA|SDF|TOL|FOE|INC|IMO|MKC|MQJ|IGQ|CLE|GRR|美中|芝加哥)/.test(
      text
    )
  ) {
    return { code: 'MIDWEST', region: '美中仓', estDays: 40 };
  }
  if (
    /(ATL|CLT|RDU|MCO|MIA|TPA|JAX|SAV|BHM|CHS|MGE|GSO|IGA|CAE|CHA|PBI|LAL|美南|亚特兰大|佛州|萨瓦纳)/.test(
      text
    )
  ) {
    return { code: 'SOUTH', region: '美南仓', estDays: 45 };
  }
  if (
    /(JFK|EWR|TEB|ABE|PHL|BWI|BOS|BDL|SWF|ACY|AVP|MDT|PIT|ORF|RIC|XPB|RDG|TTN|ALB|SYR|BUF|纽约|美东|新泽西)/.test(
      text
    )
  ) {
    return { code: 'EAST', region: '美东仓', estDays: 52 };
  }
  return { code: 'STANDARD', region: '标准海运仓', estDays: 40 };
}

function estimateArrivalDate(
  shipDateStr,
  expectedArrival,
  etaDate,
  fcCode,
  channelName,
  methodName,
  todayStr,
  userChannelCfg = null
) {
  const shipMatch = String(shipDateStr || '').match(/^(\d{4}-\d{2}-\d{2})/);
  const shipDay = shipMatch ? shipMatch[1] : null;

  for (const cand of [etaDate, expectedArrival]) {
    const m = String(cand || '').match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) {
      if (!shipDay || diffDaysStr(m[1], shipDay) >= 10) {
        return { etaDate: m[1], etaSource: '领星预计到仓' };
      }
    }
  }

  const reg = inferFcRegion(fcCode, channelName);
  const mText = `${methodName || ''} ${channelName || ''}`;
  const isAir = /(空|红单|快递|\bAIR\b)/i.test(mText);
  const isFastOcean = !isAir && /(快船|美森|限时达|以星|\bZIM\b|\bEXX\b)/i.test(mText);

  let days = reg.estDays;
  const channels = userChannelCfg?.channels || [];
  if (channels.length > 0) {
    const standardOceanCh =
      channels.find((c) => c.id === 'ocean_standard_5wh') ||
      channels.find((c) => c.id !== 'air_express' && (c.warehouses?.length || 0) >= 3) ||
      channels[0];
    const fastOceanCh =
      channels.find((c) => c.id === 'ocean_fast_5wh') ||
      channels.find((c) => /(fast|快船|美森)/i.test(`${c.id} ${c.name}`));
    const airCh =
      channels.find((c) => c.id === 'air_express') ||
      channels.find((c) => /(air|空派|空运)/i.test(`${c.id} ${c.name}`));
    const defaultCh = channels.find((c) => c.id === userChannelCfg.defaultChannelId) || standardOceanCh;
    const activeOceanCh =
      defaultCh && defaultCh.id !== 'air_express' && !/(air|空派|空运)/i.test(defaultCh.name || '')
        ? defaultCh
        : standardOceanCh;

    const targetCh = isAir && airCh ? airCh : isFastOcean && fastOceanCh ? fastOceanCh : reg.code === 'STANDARD' ? activeOceanCh : standardOceanCh;
    const cfgDays = reg.code !== 'STANDARD' ? findConfiguredTransitDays(targetCh, reg.code) : null;
    days = cfgDays ?? getChannelWeightedTransit(targetCh, isAir ? 12 : isFastOcean ? 26 : reg.estDays);
  } else {
    if (isAir) {
      days = 12;
    } else if (isFastOcean) {
      days = Math.max(18, days - 10);
    }
  }

  const base = shipDay || todayStr;
  let est = addDaysStr(base, days);
  let overdue = false;
  if (diffDaysStr(est, todayStr) < 1) {
    est = addDaysStr(todayStr, 5);
    overdue = true;
  }
  const modePrefix = isAir ? '空派参数' : isFastOcean ? '快船参数' : '参数';
  return {
    etaDate: est,
    etaSource: `按${modePrefix}·${reg.region}(${days}天)推算${overdue ? '·已超期顺延' : ''}`,
  };
}

async function fetchPrincipalsLive() {
  const client = new LingXingMcpClient();
  await client.init();
  const res = await client.callAction('customer_review_user_options', {});
  const list = res?.data?.list || res?.data?.data?.list || [];
  return list
    .filter((u) => u && u.uid && u.realname)
    .map((u) => ({
      uid: Number(u.uid),
      realname: String(u.realname).trim(),
      username: String(u.username || '').trim(),
    }))
    .sort((a, b) => a.realname.localeCompare(b.realname, 'zh-CN'));
}

async function syncPrincipalSnapshot({ uid, realname, site = 'US', onProgress }) {
  const report = (step, percent) => {
    if (typeof onProgress === 'function') onProgress({ step, percent });
  };

  const mp = getMarketplace(site);
  const now = new Date();
  const todayStr = formatDateLocal(now);
  const syncedAt = formatDateTimeLocal(now);
  const uidNum = Number(uid);
  const uidStr = String(uidNum);

  const client = new LingXingMcpClient();
  report(`正在连接领星 MCP 服务（${mp.name}站）...`, 8);
  await client.init();

  // 1. Refresh principals list to resolve realname cleanly
  report('正在拉取负责人名单...', 14);
  let principals = [];
  let resolvedName = realname || '';
  try {
    const uRes = await client.callAction('customer_review_user_options', {});
    const uList = uRes?.data?.list || uRes?.data?.data?.list || [];
    principals = uList
      .filter((u) => u && u.uid && u.realname)
      .map((u) => ({
        uid: Number(u.uid),
        realname: String(u.realname).trim(),
        username: String(u.username || '').trim(),
      }))
      .sort((a, b) => a.realname.localeCompare(b.realname, 'zh-CN'));
    const found = principals.find((u) => u.uid === uidNum);
    if (found) resolvedName = found.realname;
  } catch (e) {
    console.warn('[Sync] Failed to refresh principals:', e.message);
  }

  // 2. Paginate erp_listing for this principal & marketplace
  report(`正在拉取「${resolvedName || uidStr}」${mp.name}站 Listing 列表...`, 24);
  let allListings = [];
  for (let offset = 0; offset < 1200; offset += 200) {
    const lRes = await client.callAction('erp_listing', {
      offset,
      length: 200,
      principal_uids: uidStr,
      mids: String(mp.mid),
      pvi_ids: '',
    });
    const pageList = lRes?.data?.data?.list || lRes?.data?.list || [];
    const total = toInt(lRes?.data?.data?.total || lRes?.data?.total, pageList.length);
    allListings = allListings.concat(pageList);
    if (pageList.length < 200 || allListings.length >= total) break;
  }

  // Filter to selected marketplace FBA active / has stock / has 30d sales
  const targetFba = allListings.filter((item) => {
    const isTargetMp = toInt(item.mid) === mp.mid || item.marketplace === mp.name;
    const isFba = item.fulfillment_channel_type === 'FBA';
    if (!isTargetMp || !isFba) return false;
    const status = toInt(item.status, 0);
    return (
      status === 1 ||
      toInt(item.thirty_volume) > 0 ||
      toInt(item.afn_fulfillable_quantity) > 0 ||
      toInt(item.afn_inbound_shipped_quantity) > 0 ||
      toInt(item.afn_inbound_receiving_quantity) > 0 ||
      toInt(item.afn_reserved_quantity) > 0
    );
  });

  const sids = Array.from(new Set(targetFba.map((x) => toInt(x.store_id)).filter((x) => x > 0)));
  const sidsCsv = sids.join(',');

  // 3. Sequential paced calls with automatic retry (avoids LingXing MCP concurrency code 500 throttling)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const safeCall = async (toolId, params) => {
    try {
      const r = await client.callAction(toolId, params, 3);
      await sleep(160);
      return r;
    } catch (e) {
      console.warn(`[Sync] ${toolId} warning:`, e.message);
      return null;
    }
  };

  report(`找到 ${targetFba.length} 个${mp.name}站 FBA MSKU，正在同步 FBA 销量趋势与管道库存...`, 38);
  let fbaValid1 = null;
  let fbaValid2 = null;
  if (sids.length > 0) {
    fbaValid1 = await safeCall('query_fba_valid_list', {
      analysisMode: 1,
      dataType: 2,
      fulfillmentChannelType: 'FBA',
      length: 200,
      offset: 0,
      principalUidList: [uidNum],
      restockStatus: [0, 1],
      storeIdList: sids,
    });
    const fbaLen1 = (fbaValid1?.data?.data?.list || fbaValid1?.data?.list || []).length;
    if (fbaLen1 >= 200) {
      fbaValid2 = await safeCall('query_fba_valid_list', {
        analysisMode: 1,
        dataType: 2,
        fulfillmentChannelType: 'FBA',
        length: 200,
        offset: 200,
        principalUidList: [uidNum],
        restockStatus: [0, 1],
        storeIdList: sids,
      });
    }
  }

  report('正在同步国内仓 / 海外仓 / AWD 即时库存明细...', 52);
  const invRes1 = await safeCall('inventory_detail_list', {
    has_statistic: false,
    is_hide_zero_stock: 1,
    length: 200,
    offset: 0,
    principal_list: uidStr,
  });
  const invRes2 = sidsCsv
    ? await safeCall('inventory_detail_list', {
        has_statistic: false,
        is_hide_zero_stock: 1,
        length: 200,
        offset: 0,
        sid_list: sidsCsv,
      })
    : null;

  report('正在同步工厂在制采购单、采购计划与箱规成本...', 66);
  let poOpenListRaw = [];
  for (let offset = 0; offset < 1000; offset += 200) {
    const poPage = await safeCall('purchase_order_page_list', {
      length: 200,
      max_item_number: 200,
      offset,
      search_field: 'order_sn',
      search_value: '',
      sort_field: 'create_time',
      sort_type: 'desc',
      status: '2',
    });
    const pageList = poPage?.data?.data?.list || poPage?.data?.list || [];
    const total = toInt(poPage?.data?.data?.total || poPage?.data?.total, pageList.length);
    poOpenListRaw = poOpenListRaw.concat(pageList);
    if (pageList.length < 200 || poOpenListRaw.length >= total) break;
  }
  const poDoneRes = await safeCall('purchase_order_page_list', {
    length: 200,
    max_item_number: 200,
    offset: 0,
    search_field: 'order_sn',
    search_value: '',
    sort_field: 'create_time',
    sort_type: 'desc',
    status: '9',
  });
  const planPendingRes = await safeCall('purchase_plan_list', {
    length: 200,
    offset: 0,
    search_field: 'plan_sn',
    status: '121',
  });
  const planWaitRes = await safeCall('purchase_plan_list', {
    length: 200,
    offset: 0,
    search_field: 'plan_sn',
    status: '2',
  });

  report('正在拉取 FBA 发货单与 5 仓在途明细...', 76);
  let delivRaw = [];
  if (sidsCsv) {
    const d1 = await safeCall('get_delivery_order_list', { length: 200, offset: 0, sids: sidsCsv });
    const dl1 = d1?.data?.data?.list || d1?.data?.list || [];
    delivRaw = delivRaw.concat(dl1);
    if (dl1.length >= 200) {
      const d2 = await safeCall('get_delivery_order_list', { length: 200, offset: 200, sids: sidsCsv });
      const dl2 = d2?.data?.data?.list || d2?.data?.list || [];
      delivRaw = delivRaw.concat(dl2);
    }
  }

  // 4. Sync scheduled / running Amazon Deals (sales_detail_sec_kill) for active MSKUs
  // Automatically tracks newly approved deals and detects canceled/removed deals on every refresh!
  report('正在同步亚马逊已报名秒杀活动（校验审批与取消状态）...', 84);
  const dealWindowStart = addDaysStr(todayStr, -14);
  const dealWindowEnd = addDaysStr(todayStr, 185);
  const dealCandidates = targetFba.filter((item) => {
    const status = toInt(item.status, 0);
    return (
      status === 1 ||
      toInt(item.thirty_volume) > 0 ||
      toInt(item.afn_fulfillable_quantity) > 0 ||
      toInt(item.afn_inbound_shipped_quantity) > 0
    );
  });

  const dealsByPromoId = {};
  for (let idx = 0; idx < dealCandidates.length; idx++) {
    const item = dealCandidates[idx];
    const msku = item.msku || '';
    const storeId = String(toInt(item.store_id) || '');
    if (!msku || !storeId) continue;

    if (idx % 10 === 0) {
      const pct = Math.min(93, 84 + Math.round((idx / Math.max(1, dealCandidates.length)) * 9));
      report(`正在同步亚马逊已报名秒杀 (${idx + 1}/${dealCandidates.length})...`, pct);
    }

    const dRes = await safeCall('sales_detail_sec_kill', {
      sellerSku: msku,
      storeId,
      startTime: dealWindowStart,
      endTime: dealWindowEnd,
      sortField: 'startTime',
      sortType: 'desc',
      pageNum: 1,
      pageSize: 50,
    });
    const recs = dRes?.data?.data?.records || dRes?.data?.records || [];
    for (const rec of recs) {
      const startDate = String(rec.promotionStartTime || '').slice(0, 10);
      const endDate = String(rec.promotionEndTime || '').slice(0, 10);
      if (!startDate || !endDate) continue;
      // Keep deals that haven't ended yet (or ended within last 3 days for visibility? Keep endDate >= todayStr)
      if (endDate < todayStr) continue;

      const promoId =
        String(rec.promotionId || '').trim() ||
        `deal_${storeId}_${startDate}_${endDate}_${rec.promotionTypeText || 'deal'}`;
      const statusText = String(rec.statusText || '');
      const originStatus = String(rec.originStatus || '').toUpperCase();
      const statusNum = toInt(rec.status, 0);

      // Detect canceled / ended / rejected deals
      const isCanceled =
        /(取消|作废|驳回|已结束|失效|撤销)/.test(statusText) ||
        /(CANCEL|ENDED|REJECT|EXPIRED|DELETED|INVALID)/.test(originStatus) ||
        statusNum === 2 ||
        statusNum === 4 ||
        statusNum === -1;

      const dealType = rec.promotionTypeText || '秒杀 Deal';
      const defaultMult = /lightning/i.test(dealType) ? 2.0 : 1.5;

      if (!dealsByPromoId[promoId]) {
        dealsByPromoId[promoId] = {
          promotionId: promoId,
          dealType,
          storeId,
          storeName: rec.storeName || item.seller_name || '',
          startDate,
          endDate,
          status: statusNum,
          statusText: statusText || (isCanceled ? '已取消/失效' : '已报名'),
          originStatus: originStatus || '',
          isCanceled,
          defaultMultiplier: defaultMult,
          description: rec.description || '',
          lastSyncTime: rec.lastSyncTime || syncedAt,
          mskus: [],
        };
      }
      if (!dealsByPromoId[promoId].mskus.includes(msku)) {
        dealsByPromoId[promoId].mskus.push(msku);
      }
      // If any record reports canceled while others don't, trust latest status
      if (isCanceled) {
        dealsByPromoId[promoId].isCanceled = true;
        dealsByPromoId[promoId].statusText = statusText || '已取消';
      }
    }
  }

  const syncedDeals = Object.values(dealsByPromoId)
    .map((d) => ({
      ...d,
      name: `${d.dealType} · ${d.storeName || '亚马逊'} (${d.mskus.length}个MSKU)`,
    }))
    .sort((a, b) => Number(a.isCanceled) - Number(b.isCanceled) || a.startDate.localeCompare(b.startDate));

  report('正在清洗对账并生成供应链快照...', 95);

  // Index fba_valid_list by MSKU
  const fbaValidMap = {};
  for (const resObj of [fbaValid1, fbaValid2]) {
    const list = resObj?.data?.data?.list || resObj?.data?.list || [];
    for (const row of list) {
      const rels = row?.basicInfo?.relationListing || [];
      for (const r of rels) {
        if (r?.msku) fbaValidMap[r.msku] = row;
      }
    }
  }

  // Index warehouse inventory details by SKU
  const invRows = []
    .concat(invRes1?.data?.data?.list || [])
    .concat(invRes2?.data?.data?.list || []);
  const whSeen = new Set();
  const skuWarehouses = {};
  const skuMetaFromInv = {};
  for (const r of invRows) {
    const sku = r.sku || '';
    const whId = r.wh_id;
    if (!sku) continue;
    const key = `${whId}__${sku}`;
    if (whSeen.has(key)) continue;
    whSeen.add(key);

    const whName = r.wh_name || '';
    const goodNum = toInt(r.product_valid_num ?? r.good_num ?? r.total);
    const transitNum = toInt(r.transit_num);
    const qcNum = toInt(r.qc_num);
    const lockNum = toInt(r.good_lock_num);
    const totalNum = toInt(r.total);
    if (totalNum === 0 && goodNum === 0 && transitNum === 0) continue;

    let whCat = 'local';
    if (whName.toUpperCase().includes('AWD')) {
      whCat = 'awd';
    } else if (
      r.is_api_oversea === 1 ||
      /(海外仓|美西|美中|美东|新泽西|芝加哥|洛杉矶|沃尔玛|WFS|3PL|Oversea)/i.test(whName)
    ) {
      whCat = 'oversea';
    }

    if (!skuWarehouses[sku]) skuWarehouses[sku] = [];
    skuWarehouses[sku].push({
      wh_id: whId,
      wh_name: whName,
      category: whCat,
      is_supplier: toInt(r.is_supplier),
      available: goodNum,
      locked: lockNum,
      qc: qcNum,
      transit: transitNum,
      total: totalNum,
      avg_age: toInt(r.average_age),
      purchase_price: toFloat(r.purchase_price),
    });

    if (toFloat(r.purchase_price) > 0 && !skuMetaFromInv[sku]) {
      skuMetaFromInv[sku] = {
        purchase_price: toFloat(r.purchase_price),
        product_name: r.product_name || '',
        spu: r.spu || '',
        spu_name: r.spu_name || '',
        pic_url: r.pic_url || r.img_url || '',
      };
    }
  }

  // Index POs (open & completed for specs)
  const skuPoOpen = {};
  const skuPoSpecs = {};
  const processPoList = (poList, isOpen) => {
    for (const po of poList || []) {
      const orderSn = po.order_sn || po.custom_order_sn || '';
      const supplier = po.supplier_name || '';
      const warehouse = po.ware_house_name || '';
      const orderTime = String(po.order_time || po.create_time || '').slice(0, 10);
      const statusText = po.status_text || '';
      const optUser = po.opt_realname || '';
      for (const it of po.item_list || []) {
        const sku = it.sku || '';
        if (!sku) continue;
        const priceTax = toFloat(it.price);
        const priceNoTax = toFloat(it.cg_price || it.price_without_tax);
        const unitPrice = priceTax > 0 ? priceTax : priceNoTax;
        const boxPcs = toInt(it.quantity_per_case) || toInt(it.spec_info?.cg_box_pcs);
        let expectDate = String(it.expect_arrive_time || it.delivery_date || po.expect_arrive_time || '').slice(0, 10);
        if (!expectDate && /^\d{4}-\d{2}-\d{2}$/.test(orderTime)) {
          expectDate = addDaysStr(orderTime, 30);
        } else if (!expectDate) {
          expectDate = addDaysStr(todayStr, 20);
        }

        if (!skuPoSpecs[sku]) {
          skuPoSpecs[sku] = {
            unit_price: unitPrice,
            box_pcs: boxPcs,
            supplier,
            warehouse,
            buyer: optUser,
            product_name: it.product_name || '',
          };
        } else {
          if (skuPoSpecs[sku].box_pcs <= 0 && boxPcs > 0) skuPoSpecs[sku].box_pcs = boxPcs;
          if (skuPoSpecs[sku].unit_price <= 0 && unitPrice > 0) skuPoSpecs[sku].unit_price = unitPrice;
          if (!skuPoSpecs[sku].supplier && supplier) skuPoSpecs[sku].supplier = supplier;
        }

        if (isOpen) {
          const qtyPlan = toInt(it.quantity_real || it.quantity_plan);
          const qtyEntry = toInt(it.quantity_entry || it.product_shelf_num);
          const qtyRemain = Math.max(0, qtyPlan - qtyEntry);
          if (qtyRemain > 0) {
            if (!skuPoOpen[sku]) skuPoOpen[sku] = [];
            const rawCreators = Array.isArray(it.plan_creator_list)
              ? it.plan_creator_list.map((c) => String(c || '').trim()).filter(Boolean)
              : [];
            if (rawCreators.length === 0 && it.plan_creator_text) {
              String(it.plan_creator_text)
                .split(/[,，、/]/)
                .map((c) => c.trim())
                .filter(Boolean)
                .forEach((c) => rawCreators.push(c));
            }
            const itemMskus = Array.isArray(it.msku)
              ? it.msku.map((m) => String(m || '').trim()).filter(Boolean)
              : typeof it.msku === 'string' && it.msku.trim()
              ? [it.msku.trim()]
              : [];
            const poKey = `${orderSn}__${it.id || it.plan_sn || expectDate}__${qtyPlan}`;
            skuPoOpen[sku].push({
              po_key: poKey,
              order_sn: orderSn,
              plan_sn: it.plan_sn || '',
              supplier,
              warehouse,
              order_date: orderTime,
              expect_date: expectDate,
              qty_total: qtyPlan,
              qty_received: qtyEntry,
              qty_remaining: qtyRemain,
              unit_price: unitPrice,
              box_pcs: boxPcs,
              status: statusText,
              creators: rawCreators,
              country_name: String(it.country_name || '').trim(),
              seller_name: String(it.seller_name || '').trim(),
              fnsku: String(it.fnsku || '').trim(),
              mskus: itemMskus,
              remark: String(it.remark || it.item_purchase_remark || '').trim(),
            });
          }
        }
      }
    }
  };
  processPoList(poOpenListRaw, true);
  processPoList(poDoneRes?.data?.data?.list || [], false);

  // Index purchase plans (with creator, marketplace, store & MSKU attribution)
  const skuPurchasePlans = {};
  for (const [plRes, fallbackStatus] of [
    [planPendingRes, '待审批'],
    [planWaitRes, '待采购'],
  ]) {
    const list = plRes?.data?.list || plRes?.data?.data?.list || [];
    for (const pl of list) {
      const groupCreator = String(pl.realname || pl.creator_realname || '').trim();
      const items = pl.items || [pl];
      for (const it of items) {
        const sku = it.sku || '';
        const qtyPlan = toInt(it.quantity_plan || it.quantity);
        const qtyPurchased = toInt(it.quantity_purchased);
        const qty = Math.max(0, qtyPlan - qtyPurchased);
        if (sku && qty > 0) {
          if (!skuPurchasePlans[sku]) skuPurchasePlans[sku] = [];
          const planSn = it.plan_sn || pl.plan_sn || pl.ppg_sn || '';
          const creatorName = String(it.realname || it.creator_realname || groupCreator).trim();
          const creators = creatorName ? [creatorName] : [];
          const planMskus = Array.isArray(it.msku)
            ? it.msku.map((m) => String(m || '').trim()).filter(Boolean)
            : typeof it.msku === 'string' && it.msku.trim()
            ? [it.msku.trim()]
            : [];
          const expectDate = String(it.expect_arrive_time || '').slice(0, 10);
          skuPurchasePlans[sku].push({
            plan_key: `PLAN__${planSn || it.pp_id || expectDate}__${sku}__${qty}`,
            plan_sn: planSn,
            qty,
            status: String(it.status_text || fallbackStatus).trim(),
            expect_date: expectDate,
            creators,
            country_name: String(it.marketplace || it.country_name || '').trim(),
            seller_name: String(it.seller_name || '').trim(),
            warehouse: String(it.warehouse_name || it.wid_name || '').trim(),
            supplier: String(it.supplier_name || '').trim(),
            fnsku: String(it.fnsku || '').trim(),
            mskus: planMskus,
            remark: String(it.remark || it.item_purchase_remark || '').trim(),
          });
        }
      }
    }
  }

  // Index in-transit FBA delivery orders
  const userChannelCfg = loadUserChannelConfig();
  const mskuShipments = {};
  const skuBoxFromShip = {};
  const seenShip = new Set();
  const activeStatuses = new Set([
    'WORKING',
    'READY_TO_SHIP',
    'SHIPPED',
    'IN_TRANSIT',
    'DELIVERED',
    'CHECKED_IN',
    'RECEIVING',
  ]);
  const cutoffOldShip = addDaysStr(todayStr, -65);

  for (const d of delivRaw) {
    const shipmentSn = d.shipment_sn || String(d.id);
    const shipDate = String(d.shipment_time || d.estimated_shipment_date || d.create_time || '').slice(0, 10);
    const channel = d.logistics_channel_name || '';
    const method = d.method_name || '';
    const provider = d.logistics_provider_name || '';
    const fromWh = d.wname || '';
    const fcTop = d.destination_fulfillment_center_id || '';
    const etaRaw = d.eta_date || '';
    const expRaw = d.expected_arrival_date || '';
    const totalBox = toInt(d.total_box_num);
    const totalNum = toInt(d.total_num);
    const isAwd = toInt(d.is_awd);
    const prods = d.products || [];

    for (const prod of prods) {
      const msku = prod.msku || '';
      const sku = prod.sku || '';
      const qty = toInt(prod.num);
      const shStatus = String(prod.shipment_status || '').toUpperCase();
      const shipId = prod.shipment_id || '';
      const fcCode = prod.destination_fulfillment_center_id || fcTop;

      if (sku && totalBox > 0 && prods.length === 1 && totalNum > 0 && !skuBoxFromShip[sku]) {
        const pcs = Math.round(totalNum / totalBox);
        if (pcs >= 1 && pcs <= 200) skuBoxFromShip[sku] = pcs;
      }
      if (!msku || qty <= 0) continue;
      if (shStatus && !activeStatuses.has(shStatus)) continue;
      if (!shStatus && shipDate && shipDate < cutoffOldShip) continue;

      const dedupKey = `${shipmentSn}__${shipId}__${msku}`;
      if (seenShip.has(dedupKey)) continue;
      seenShip.add(dedupKey);

      const { etaDate, etaSource } = estimateArrivalDate(
        shipDate,
        expRaw,
        etaRaw,
        fcCode,
        channel,
        method,
        todayStr,
        userChannelCfg
      );
      const reg = inferFcRegion(fcCode, channel);
      if (!mskuShipments[msku]) mskuShipments[msku] = [];
      mskuShipments[msku].push({
        shipment_sn: shipmentSn,
        shipment_id: shipId,
        fc_code: fcCode || '-',
        region: reg.region,
        from_warehouse: fromWh,
        method: method || '海运',
        channel: channel || provider || '海运头程',
        ship_date: shipDate,
        eta_date: etaDate,
        eta_source: etaSource,
        qty,
        status: shStatus || 'IN_TRANSIT',
        is_awd: isAwd,
      });
    }
  }

  // Build normalized MSKUs
  const statusRank = {
    IN_TRANSIT: 0,
    SHIPPED: 0,
    READY_TO_SHIP: 0,
    DELIVERED: 1,
    CHECKED_IN: 1,
    RECEIVING: 2,
  };

  const mskus = targetFba.map((item) => {
    const msku = item.msku || '';
    const localSku = item.local_sku || msku;
    const fv = fbaValidMap[msku] || {};
    const amz = fv.amazonQuantityInfo || {};
    const scm = fv.scmQuantityInfo || {};
    const sales = fv.salesInfo || {};
    const disp = fv.displayInfo || {};
    const sug = fv.suggestInfo || {};

    const fbaAvail = toInt(amz.afnFulfillableQuantity, toInt(item.afn_fulfillable_quantity));
    const resFcTransfers = toInt(amz.reservedFcTransfers, toInt(item.reserved_fc_transfers));
    const resFcProcessing = toInt(amz.reservedFcProcessing, toInt(item.reserved_fc_processing));
    const resCustomer = toInt(amz.reservedCustomerorders, toInt(item.reserved_customerorders));
    const afnReserved = toInt(amz.afnReservedQuantity, toInt(item.afn_reserved_quantity));
    let fcReserveShelf = resFcTransfers + resFcProcessing;
    if (fcReserveShelf === 0 && afnReserved > resCustomer) {
      fcReserveShelf = Math.max(0, afnReserved - resCustomer);
    }
    const onShelf = fbaAvail + fcReserveShelf;

    const inboundWorking = toInt(item.afn_inbound_working_quantity);
    const inboundShipped = toInt(item.afn_inbound_shipped_quantity);
    const inboundReceiving = toInt(amz.afnInboundReceivingQuantity, toInt(item.afn_inbound_receiving_quantity));
    const amzShipping = toInt(amz.amazonQuantityShipping, inboundShipped + inboundReceiving);
    const amzShippingPlan = toInt(amz.amazonQuantityShippingPlan);
    const fbaInboundTotal = Math.max(amzShipping, inboundShipped + inboundReceiving);

    const whList = skuWarehouses[localSku] || [];
    const whLocalAvail = whList.filter((w) => w.category === 'local').reduce((s, w) => s + w.available, 0);
    const whOverseaAvail = whList.filter((w) => w.category === 'oversea').reduce((s, w) => s + w.available, 0);
    const whAwdAvail = whList.filter((w) => w.category === 'awd').reduce((s, w) => s + w.available, 0);
    const whAwdTransit = whList.filter((w) => w.category === 'awd').reduce((s, w) => s + w.transit, 0);

    const localValid = Math.max(toInt(scm.scQuantityLocalValid), whLocalAvail);
    const localQc = toInt(scm.scQuantityLocalQc);
    const localShipping = toInt(scm.scQuantityLocalShipping);
    const overseaValid = Math.max(toInt(scm.scQuantityOverseaValid), whOverseaAvail);
    const overseaShipping = toInt(scm.scQuantityOverseaShipping);
    const poOpenList = skuPoOpen[localSku] || [];
    const poOpenQty = poOpenList.reduce((s, p) => s + p.qty_remaining, 0);
    const purchaseShipping = Math.max(toInt(scm.scQuantityPurchaseShipping), poOpenQty);
    const planOpenList = skuPurchasePlans[localSku] || [];
    const purchasePlan = Math.max(
      toInt(scm.scQuantityPurchasePlan),
      planOpenList.reduce((s, p) => s + p.qty, 0)
    );

    const vol7 = toInt(sales.salesTotal7, toInt(item.seven_volume));
    const vol14 = toInt(sales.salesTotal14, toInt(item.fourteen_volume));
    const vol30 = toInt(sales.salesTotal30, toInt(item.thirty_volume));
    const vol60 = toInt(sales.salesTotal60);
    const vol90 = toInt(sales.salesTotal90);
    const avg3 = Math.round(toFloat(sales.salesAvg3) * 100) / 100;
    const avg7 = Math.round(toFloat(sales.salesAvg7, toFloat(item.average_seven_volume, vol7 / 7)) * 100) / 100;
    const avg14 = Math.round(toFloat(sales.salesAvg14, toFloat(item.average_fourteen_volume, vol14 / 14)) * 100) / 100;
    const avg30 = Math.round(toFloat(sales.salesAvg30, toFloat(item.average_thirty_volume, vol30 / 30)) * 100) / 100;
    const avg60 = Math.round(toFloat(sales.salesAvg60, vol60 ? vol60 / 60 : avg30) * 100) / 100;
    const avg90 = Math.round(toFloat(sales.salesAvg90, vol90 ? vol90 / 90 : avg30) * 100) / 100;
    const recentTrend = sales.recentSalesTrendList || [];

    const zeroDaysRecent = recentTrend.slice(0, -1).filter((pt) => toInt(pt.volume) === 0).length;
    let stockoutFlag = false;
    let stockoutReason = '';
    if (fbaAvail === 0 && (vol30 > 0 || vol60 > 0 || fbaInboundTotal > 0)) {
      stockoutFlag = true;
      stockoutReason = '当前FBA可售为0，近期日销已严重失真';
    } else if (avg30 >= 5 && avg7 < avg30 * 0.45 && fbaAvail < avg30 * 7) {
      stockoutFlag = true;
      stockoutReason = `近7天日均(${avg7})较30天(${avg30})断崖下跌，疑似低库存限流/断货`;
    } else if (zeroDaysRecent >= 2 && avg30 >= 3) {
      stockoutFlag = true;
      stockoutReason = `近8天内有${zeroDaysRecent}天零出单，可能存在间歇性断货`;
    }

    const poSpec = skuPoSpecs[localSku] || {};
    const invSpec = skuMetaFromInv[localSku] || {};
    const poPrice = poSpec.unit_price || 0;
    const invPrice = invSpec.purchase_price || 0;
    const unitCostCny =
      Math.round((poPrice >= 15 ? poPrice : invPrice >= 15 ? invPrice : poPrice || invPrice || 65) * 100) / 100;
    const boxPcs = poSpec.box_pcs || skuBoxFromShip[localSku] || 12;
    const supplier = poSpec.supplier || '';
    const buyer = poSpec.buyer || (disp.cgOptUserList || []).join(', ');

    // Strict reconciliation of in-transit shipments to fbaInboundTotal
    const rawShips = (mskuShipments[msku] || [])
      .filter((s) => s.is_awd === 0 && s.status !== 'WORKING')
      .map((s) => ({ ...s }))
      .sort((a, b) => {
        const ra = statusRank[a.status] ?? 1;
        const rb = statusRank[b.status] ?? 1;
        if (ra !== rb) return ra - rb;
        return String(b.ship_date || '').localeCompare(String(a.ship_date || ''));
      });

    let budget = fbaInboundTotal;
    const shipments = [];
    for (const s of rawShips) {
      if (budget <= 0) break;
      const alloc = Math.min(s.qty, budget);
      s.orig_qty = s.qty;
      s.qty = alloc;
      budget -= alloc;
      shipments.push(s);
    }

    if (budget > 0) {
      if (inboundReceiving > 0) {
        const recQty = Math.min(budget, inboundReceiving);
        shipments.push({
          shipment_sn: 'FBA-RECEIVING',
          shipment_id: '亚马逊签收上架中',
          fc_code: 'FBA-RCV',
          region: '签收上架中',
          from_warehouse: '已到仓',
          method: '签收中',
          channel: 'FBA Receiving',
          ship_date: addDaysStr(todayStr, -5),
          eta_date: addDaysStr(todayStr, 3),
          eta_source: 'FBA接收中(预计3天上架)',
          orig_qty: recQty,
          qty: recQty,
          status: 'RECEIVING',
          is_awd: 0,
        });
        budget -= recQty;
      }
      if (budget > 0) {
        shipments.push({
          shipment_sn: 'FBA-INBOUND-UNLINKED',
          shipment_id: 'FBA在途汇总差额',
          fc_code: 'US-MULTI',
          region: '多仓海运在途',
          from_warehouse: '国内发往FBA',
          method: '海运',
          channel: '领星FBA在途差额',
          ship_date: addDaysStr(todayStr, -20),
          eta_date: addDaysStr(todayStr, 18),
          eta_source: '按在途均值推算',
          orig_qty: budget,
          qty: budget,
          status: 'IN_TRANSIT',
          is_awd: 0,
        });
      }
    }
    shipments.sort((a, b) => String(a.eta_date).localeCompare(String(b.eta_date)));

    return {
      msku,
      asin: item.asin || '',
      parent_asin: item.parent_asin || '',
      fnsku: item.fnsku || '',
      local_sku: localSku,
      product_name:
        poSpec.product_name || invSpec.product_name || item.local_name || item.spu_name || '',
      title: item.item_name || disp.itemName || '',
      spu: item.spu || invSpec.spu || '',
      brand: (disp.brandList || [item.product_brand_text || ''])[0] || '',
      store_id: toInt(item.store_id),
      store_name: item.seller_name || '',
      marketplace: mp.code,
      marketplace_name: mp.name,
      status: toInt(item.status),
      status_text: item.status_text || (toInt(item.status) === 1 ? '在售' : '停售'),
      price_usd: toFloat(item.listing_price || item.price),
      image_url: item.small_image_url || invSpec.pic_url || '',
      first_order_date: String((disp.firstOrderTimeList || [item.first_order_time || ''])[0] || '').slice(0, 10),
      buyer,
      supplier,
      unit_cost_cny: unitCostCny,
      default_box_pcs: boxPcs,
      inventory: {
        fba_fulfillable: fbaAvail,
        fc_transfers: resFcTransfers,
        fc_processing: resFcProcessing,
        customer_reserved: resCustomer,
        afn_reserved: afnReserved,
        on_shelf: onShelf,
        fba_inbound_working: inboundWorking,
        fba_inbound_shipped: inboundShipped,
        fba_inbound_receiving: inboundReceiving,
        fba_inbound_total: fbaInboundTotal,
        shipping_plan: amzShippingPlan,
        awd_valid: whAwdAvail,
        awd_transit: whAwdTransit,
        oversea_valid: overseaValid,
        oversea_shipping: overseaShipping,
        local_valid: localValid,
        local_qc: localQc,
        local_shipping: localShipping,
        purchase_in_transit: purchaseShipping,
        purchase_plan: purchasePlan,
        warehouses: whList,
      },
      sales: {
        vol_7: vol7,
        vol_14: vol14,
        vol_30: vol30,
        vol_60: vol60,
        vol_90: vol90,
        avg_3: avg3,
        avg_7: avg7,
        avg_14: avg14,
        avg_30: avg30,
        avg_60: avg60,
        avg_90: avg90,
        recent_trend: recentTrend,
        stockout_flag: stockoutFlag,
        stockout_reason: stockoutReason,
        lx_estimated_daily: Math.round(toFloat(sug.estimatedSaleAvgQuantity) * 100) / 100,
        lx_sug_purchase: toInt(sug.quantitySugPurchase),
        lx_sug_send: toInt(sug.quantitySugLocalToFba),
        lx_out_stock_date: sug.outStockDate || '',
      },
      in_transit_shipments: shipments,
      open_purchase_orders: poOpenList,
      open_purchase_plans: planOpenList,
    };
  });

  mskus.sort((a, b) => b.sales.vol_30 - a.sales.vol_30 || b.inventory.on_shelf - a.inventory.on_shelf);

  // Build local SKU summary
  const localSkusMap = {};
  for (const m of mskus) {
    const sku = m.local_sku;
    if (!localSkusMap[sku]) {
      localSkusMap[sku] = {
        local_sku: sku,
        product_name: m.product_name,
        spu: m.spu,
        brand: m.brand,
        supplier: m.supplier,
        buyer: m.buyer,
        unit_cost_cny: m.unit_cost_cny,
        default_box_pcs: m.default_box_pcs,
        image_url: m.image_url,
        mskus: [],
        local_valid: m.inventory.local_valid,
        local_qc: m.inventory.local_qc,
        oversea_valid: m.inventory.oversea_valid,
        awd_valid: m.inventory.awd_valid,
        purchase_in_transit: m.inventory.purchase_in_transit,
        purchase_plan: m.inventory.purchase_plan,
        open_purchase_orders: m.open_purchase_orders,
        open_purchase_plans: m.open_purchase_plans || [],
        warehouses: m.inventory.warehouses,
      };
    }
    localSkusMap[sku].mskus.push(m.msku);
    localSkusMap[sku].local_valid = Math.max(localSkusMap[sku].local_valid, m.inventory.local_valid);
    localSkusMap[sku].oversea_valid = Math.max(localSkusMap[sku].oversea_valid, m.inventory.oversea_valid);
    localSkusMap[sku].purchase_in_transit = Math.max(
      localSkusMap[sku].purchase_in_transit,
      m.inventory.purchase_in_transit
    );
  }

  const localSkus = Object.values(localSkusMap);
  const stores = Array.from(new Set(mskus.map((m) => m.store_name).filter(Boolean))).sort();

  const snapshot = {
    meta: {
      principal_name: resolvedName || `UID:${uidStr}`,
      principal_uid: uidNum,
      marketplace: mp.code,
      marketplace_name: mp.name,
      marketplace_mid: mp.mid,
      fulfillment: 'FBA',
      snapshot_date: todayStr,
      synced_at: syncedAt,
      source: 'LingXing-MCP (Live)',
      msku_count: mskus.length,
      local_sku_count: localSkus.length,
      synced_deals_count: syncedDeals.filter((d) => !d.isCanceled).length,
      stores,
    },
    mskus,
    local_skus: localSkus,
    synced_deals: syncedDeals,
  };

  report('同步完成！', 100);
  return { snapshot, principals };
}

module.exports = {
  MARKETPLACES,
  getMarketplace,
  fetchPrincipalsLive,
  syncPrincipalSnapshot,
};
