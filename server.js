const http = require('http');
const fs = require('fs');
const path = require('path');
const { MARKETPLACES, getMarketplace, fetchPrincipalsLive, syncPrincipalSnapshot } = require('./lib/lingxingSync');
const {
  DEFAULT_AI_CONFIG,
  testAiConnection,
  generateOffsiteCopy,
  AiCopywriterError,
} = require('./lib/aiCopywriter');

const PORT = Number(process.env.PORT || 3880);
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
const SNAPSHOT_PATH = path.join(DATA_DIR, 'lingxing_snapshot.json');
const PRINCIPALS_PATH = path.join(DATA_DIR, 'principals.json');
const CONFIG_PATH = path.join(DATA_DIR, 'user_config.json');
const DEFAULT_CONFIG_BACKUP = path.join(DATA_DIR, 'user_config.default.json');
const EXAMPLE_CONFIG_PATH = path.join(ROOT_DIR, 'config.example.json');
const DIST_DIR = path.join(ROOT_DIR, 'web', 'dist');

fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

// Auto-initialize user_config.json from config.example.json on a fresh clone
if (!fs.existsSync(CONFIG_PATH) && fs.existsSync(EXAMPLE_CONFIG_PATH)) {
  fs.copyFileSync(EXAMPLE_CONFIG_PATH, CONFIG_PATH);
}

// Ensure backup of default config exists for reset functionality
if (fs.existsSync(CONFIG_PATH) && !fs.existsSync(DEFAULT_CONFIG_BACKUP)) {
  fs.copyFileSync(CONFIG_PATH, DEFAULT_CONFIG_BACKUP);
}

// Seed per-principal+site snapshot file from existing default snapshot if needed
if (fs.existsSync(SNAPSHOT_PATH)) {
  try {
    const snap = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf-8'));
    const uid = snap?.meta?.principal_uid;
    const site = (snap?.meta?.marketplace || 'US').toUpperCase();
    if (uid) {
      const target = path.join(SNAPSHOTS_DIR, `${uid}_${site}.json`);
      if (!fs.existsSync(target)) {
        fs.copyFileSync(SNAPSHOT_PATH, target);
      }
    }
  } catch {}
}

let syncProgress = {
  running: false,
  uid: null,
  step: '',
  percent: 0,
  startedAt: null,
  error: null,
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.csv': 'text/csv; charset=utf-8',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 15 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

function atomicWriteJson(filePath, obj) {
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf-8');
  fs.renameSync(tmp, filePath);
}

function loadSavedAiConfig() {
  if (!fs.existsSync(CONFIG_PATH)) return { ...DEFAULT_AI_CONFIG };
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    if (cfg && cfg.aiConfig && typeof cfg.aiConfig === 'object' && !Array.isArray(cfg.aiConfig)) {
      return { ...DEFAULT_AI_CONFIG, ...cfg.aiConfig };
    }
  } catch {}
  return { ...DEFAULT_AI_CONFIG };
}

function extractAiConfigInput(body) {
  if (!body || typeof body !== 'object') return {};
  const base = body.aiConfig && typeof body.aiConfig === 'object' && !Array.isArray(body.aiConfig)
    ? { ...body.aiConfig }
    : {};
  for (const field of [
    'provider',
    'baseUrl',
    'apiKey',
    'model',
    'temperature',
    'defaultTargetSite',
    'proxyEnabled',
    'proxyProtocol',
    'proxyHost',
    'proxyPort',
  ]) {
    if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
      base[field] = body[field];
    }
  }
  return base;
}

function listCachedSnapshotKeys() {
  if (!fs.existsSync(SNAPSHOTS_DIR)) return [];
  const keys = new Set();
  for (const f of fs.readdirSync(SNAPSHOTS_DIR)) {
    const mSite = f.match(/^(\d+)_([A-Z]{2})\.json$/);
    if (mSite) {
      keys.add(`${mSite[1]}_${mSite[2]}`);
    } else if (/^\d+\.json$/.test(f)) {
      keys.add(`${f.replace('.json', '')}_US`);
    }
  }
  return Array.from(keys);
}

function listCachedPrincipalUids(site = 'US') {
  const upper = String(site || 'US').toUpperCase();
  const keys = listCachedSnapshotKeys();
  return keys
    .filter((k) => k.endsWith(`_${upper}`))
    .map((k) => Number(k.split('_')[0]));
}

function loadAllCachedSnapshots() {
  if (!fs.existsSync(SNAPSHOTS_DIR)) return [];
  const files = fs.readdirSync(SNAPSHOTS_DIR).filter((f) => f.endsWith('.json'));
  const byKey = new Map();

  // Pass 1: modern {uid}_{SITE}.json takes precedence over legacy {uid}.json
  for (const f of files) {
    const mSite = f.match(/^(\d+)_([A-Z]{2})\.json$/);
    if (!mSite) continue;
    const key = `${mSite[1]}_${mSite[2]}`;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(SNAPSHOTS_DIR, f), 'utf-8'));
      if (parsed && parsed.meta) {
        byKey.set(key, {
          key,
          file: f,
          snapshot: parsed,
        });
      }
    } catch {}
  }

  // Pass 2: legacy {uid}.json (treated as US only if {uid}_US.json doesn't already exist)
  for (const f of files) {
    const mLegacy = f.match(/^(\d+)\.json$/);
    if (!mLegacy) continue;
    const key = `${mLegacy[1]}_US`;
    if (byKey.has(key)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(SNAPSHOTS_DIR, f), 'utf-8'));
      if (parsed && parsed.meta) {
        byKey.set(key, {
          key,
          file: f,
          snapshot: parsed,
        });
      }
    } catch {}
  }

  return Array.from(byKey.values())
    .map((entry) => entry.snapshot)
    .filter((s) => Array.isArray(s.mskus) && s.mskus.length > 0)
    .sort((a, b) => {
      const pa = String(a.meta?.principal_name || '');
      const pb = String(b.meta?.principal_name || '');
      if (pa !== pb) return pa.localeCompare(pb, 'zh-CN');
      return String(a.meta?.marketplace || 'US').localeCompare(String(b.meta?.marketplace || 'US'));
    });
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  rel = decodeURIComponent(rel).replace(/\.\./g, '');
  let fullPath = path.join(DIST_DIR, rel);

  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    fullPath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(fullPath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Frontend build not found in web/dist. Please run npm run build in web/.');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = urlObj.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        port: PORT,
        snapshotExists: fs.existsSync(SNAPSHOT_PATH),
        configExists: fs.existsSync(CONFIG_PATH),
        cachedPrincipalUids: listCachedPrincipalUids(),
        syncProgress,
        time: new Date().toISOString(),
      });
    }

    if (pathname === '/api/principals' && req.method === 'GET') {
      const forceRefresh = urlObj.searchParams.get('refresh') === '1';
      let principals = [];
      if (!forceRefresh && fs.existsSync(PRINCIPALS_PATH)) {
        try {
          principals = JSON.parse(fs.readFileSync(PRINCIPALS_PATH, 'utf-8'));
        } catch {}
      }
      if (!principals || principals.length === 0) {
        principals = await fetchPrincipalsLive();
        atomicWriteJson(PRINCIPALS_PATH, principals);
      }
      return sendJson(res, 200, {
        principals,
        marketplaces: MARKETPLACES,
        cachedKeys: listCachedSnapshotKeys(),
        cachedUids: listCachedPrincipalUids('US'),
      });
    }

    if (pathname === '/api/sync/status' && req.method === 'GET') {
      return sendJson(res, 200, syncProgress);
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      if (syncProgress.running) {
        return sendJson(res, 409, {
          error: '当前已有同步任务正在执行，请稍候...',
          syncProgress,
        });
      }
      const bodyStr = await readRequestBody(req);
      const body = bodyStr ? JSON.parse(bodyStr) : {};
      let targetUid = Number(body.uid || 0);
      let targetName = body.realname || '';
      const mp = getMarketplace(body.site || 'US');

      if (!targetUid) {
        const list = await fetchPrincipalsLive();
        if (!list.length) {
          return sendJson(res, 400, { error: '未指定负责人且无法从领星获取负责人列表' });
        }
        targetUid = list[0].uid;
        targetName = list[0].realname;
      }

      syncProgress = {
        running: true,
        uid: targetUid,
        site: mp.code,
        step: `准备连接领星 MCP（${mp.name}站）...`,
        percent: 5,
        startedAt: new Date().toISOString(),
        error: null,
      };

      try {
        const { snapshot, principals } = await syncPrincipalSnapshot({
          uid: targetUid,
          realname: targetName,
          site: mp.code,
          onProgress: ({ step, percent }) => {
            syncProgress = { ...syncProgress, step, percent };
          },
        });

        const perUserSitePath = path.join(SNAPSHOTS_DIR, `${targetUid}_${mp.code}.json`);
        atomicWriteJson(perUserSitePath, snapshot);
        atomicWriteJson(SNAPSHOT_PATH, snapshot);
        if (principals && principals.length > 0) {
          atomicWriteJson(PRINCIPALS_PATH, principals);
        }

        syncProgress = {
          running: false,
          uid: targetUid,
          site: mp.code,
          step: '同步完成',
          percent: 100,
          startedAt: syncProgress.startedAt,
          error: null,
        };

        return sendJson(res, 200, {
          ok: true,
          snapshot,
          principals: principals && principals.length > 0 ? principals : undefined,
          cachedKeys: listCachedSnapshotKeys(),
          cachedUids: listCachedPrincipalUids(mp.code),
        });
      } catch (err) {
        syncProgress = {
          running: false,
          uid: targetUid,
          site: mp.code,
          step: '同步失败',
          percent: 0,
          startedAt: syncProgress.startedAt,
          error: err.message || '同步失败',
        };
        return sendJson(res, 500, { error: err.message || 'MCP 同步失败' });
      }
    }

    if (pathname === '/api/snapshots/all' && req.method === 'GET') {
      const snapshots = loadAllCachedSnapshots();
      return sendJson(res, 200, {
        snapshots,
        count: snapshots.length,
        cachedKeys: listCachedSnapshotKeys(),
      });
    }

    if (pathname === '/api/snapshot' && req.method === 'GET') {
      const uidParam = urlObj.searchParams.get('uid');
      const siteParam = (urlObj.searchParams.get('site') || 'US').toUpperCase();
      let targetPath = SNAPSHOT_PATH;
      if (uidParam && /^\d+$/.test(uidParam)) {
        const perUserSite = path.join(SNAPSHOTS_DIR, `${uidParam}_${siteParam}.json`);
        const legacyPath = siteParam === 'US' ? path.join(SNAPSHOTS_DIR, `${uidParam}.json`) : null;
        if (fs.existsSync(perUserSite)) {
          targetPath = perUserSite;
        } else if (legacyPath && fs.existsSync(legacyPath)) {
          targetPath = legacyPath;
        } else {
          return sendJson(res, 404, {
            error: `尚未缓存负责人 ${uidParam} (${siteParam}站) 的数据`,
            needsSync: true,
            uid: Number(uidParam),
            site: siteParam,
          });
        }
      }
      if (!fs.existsSync(targetPath)) {
        return sendJson(res, 404, { error: 'Snapshot not found', needsSync: true });
      }
      const raw = fs.readFileSync(targetPath, 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      });
      res.end(raw);
      return;
    }

    if (pathname === '/api/config' && req.method === 'GET') {
      if (!fs.existsSync(CONFIG_PATH)) {
        return sendJson(res, 404, { error: 'Config not found' });
      }
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      // Non-destructive migration: ensure newly introduced default templates (e.g. ocean_single_wh) exist
      let migrated = false;
      if (Array.isArray(cfg.channels) && !cfg.channels.some((c) => c.id === 'ocean_single_wh')) {
        const singleWhTemplate = {
          id: 'ocean_single_wh',
          name: '单仓直发·海运锁仓模板',
          description: '单仓合仓/美西锁仓直发（100%集中入单仓，可自由修改头程+上架天数）',
          warehouses: [
            { code: 'SINGLE', name: '单仓直达 (合仓/锁仓)', ratio: 1.0, transitDays: 32 },
          ],
        };
        const airIdx = cfg.channels.findIndex((c) => c.id === 'air_express');
        if (airIdx >= 0) {
          cfg.channels.splice(airIdx, 0, singleWhTemplate);
        } else {
          cfg.channels.push(singleWhTemplate);
        }
        migrated = true;
      }
      if (!cfg.syncedDealOverrides) {
        cfg.syncedDealOverrides = {};
        migrated = true;
      }
      if (cfg.global && typeof cfg.global === 'object') {
        if (!cfg.global.poOwnershipMode) {
          cfg.global.poOwnershipMode = 'own';
          migrated = true;
        }
        if (cfg.global.includeUnattributedPo === undefined) {
          cfg.global.includeUnattributedPo = true;
          migrated = true;
        }
      }
      if (!cfg.aiConfig || typeof cfg.aiConfig !== 'object' || Array.isArray(cfg.aiConfig)) {
        cfg.aiConfig = { ...DEFAULT_AI_CONFIG };
        migrated = true;
      } else {
        for (const [k, v] of Object.entries(DEFAULT_AI_CONFIG)) {
          if (cfg.aiConfig[k] === undefined) {
            cfg.aiConfig[k] = v;
            migrated = true;
          }
        }
      }
      if (migrated) {
        atomicWriteJson(CONFIG_PATH, cfg);
      }
      return sendJson(res, 200, cfg);
    }

    if (pathname === '/api/ai/test' && req.method === 'POST') {
      const bodyStr = await readRequestBody(req);
      let body = {};
      if (bodyStr && bodyStr.trim()) {
        try {
          body = JSON.parse(bodyStr);
        } catch {
          return sendJson(res, 400, { ok: false, error: '请求体 JSON 格式无效' });
        }
      }
      try {
        const savedAiConfig = loadSavedAiConfig();
        const inputAiConfig = extractAiConfigInput(body);
        const result = await testAiConnection(inputAiConfig, savedAiConfig);
        return sendJson(res, 200, result);
      } catch (err) {
        const status = err instanceof AiCopywriterError ? err.statusCode : 502;
        return sendJson(res, status, {
          ok: false,
          error: err.message || 'AI 连接测试失败',
        });
      }
    }

    if (pathname === '/api/ai/generate-copy' && req.method === 'POST') {
      const bodyStr = await readRequestBody(req);
      let body = {};
      if (bodyStr && bodyStr.trim()) {
        try {
          body = JSON.parse(bodyStr);
        } catch {
          return sendJson(res, 400, { ok: false, error: '请求体 JSON 格式无效' });
        }
      }
      try {
        const savedAiConfig = loadSavedAiConfig();
        const inputAiConfig = extractAiConfigInput(body);
        const result = await generateOffsiteCopy(
          {
            aiConfig: inputAiConfig,
            copyType: body.copyType,
            promotion: body.promotion,
            mskuContext: body.mskuContext,
          },
          savedAiConfig
        );
        return sendJson(res, 200, result);
      } catch (err) {
        const status = err instanceof AiCopywriterError ? err.statusCode : 502;
        return sendJson(res, status, {
          ok: false,
          error: err.message || 'AI 站外营销话术生成失败',
        });
      }
    }

    if (pathname === '/api/config' && req.method === 'PUT') {
      const bodyStr = await readRequestBody(req);
      const parsed = JSON.parse(bodyStr);
      parsed.updatedAt = new Date().toISOString();
      atomicWriteJson(CONFIG_PATH, parsed);
      return sendJson(res, 200, { ok: true, updatedAt: parsed.updatedAt });
    }

    if (pathname === '/api/config/reset' && req.method === 'POST') {
      const resetSource = fs.existsSync(EXAMPLE_CONFIG_PATH)
        ? EXAMPLE_CONFIG_PATH
        : DEFAULT_CONFIG_BACKUP;
      if (fs.existsSync(resetSource)) {
        fs.copyFileSync(resetSource, CONFIG_PATH);
        const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
        return sendJson(res, 200, { ok: true, config: cfg });
      }
      return sendJson(res, 404, { error: 'Default config template not found' });
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    console.error('[Server Error]', err);
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n==================================================`);
  console.log(`  亚马逊供应链与库存管理工作台已启动！`);
  console.log(`  访问地址: http://localhost:${PORT}`);
  console.log(`  MCP直连同步: 已启用 (支持切换任意负责人一键拉取)`);
  console.log(`  数据目录: ${DATA_DIR}`);
  console.log(`==================================================\n`);
});
