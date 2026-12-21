/**
 * AI Offsite Marketing Copywriter (Zero external npm dependencies, Node 24 native fetch + http/https/tls/net)
 * Supports:
 *  - OpenAI-compatible Chat Completions protocol (OpenAI, DeepSeek, OneAPI/NewAPI, SiliconFlow, relays)
 *  - Google Gemini REST generateContent protocol (official generativelanguage.googleapis.com & proxies)
 *  - Optional AI-only local proxy (HTTP CONNECT & SOCKS5) without affecting LingXing MCP direct calls
 */

const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');

const DEFAULT_TIMEOUT_MS = 60000;

const PROVIDER_DEFAULTS = {
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  google: {
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-3.5-flash-lite',
  },
};

const DEFAULT_AI_CONFIG = {
  provider: 'openai',
  baseUrl: PROVIDER_DEFAULTS.openai.baseUrl,
  apiKey: '',
  model: PROVIDER_DEFAULTS.openai.model,
  temperature: 0.7,
  defaultTargetSite: 'ClickDeal',
  proxyEnabled: false,
  proxyProtocol: 'http',
  proxyHost: '127.0.0.1',
  proxyPort: '',
};

const MARKETPLACE_DOMAINS = {
  US: { domain: 'www.amazon.com', currency: 'USD', symbol: '$' },
  CA: { domain: 'www.amazon.ca', currency: 'CAD', symbol: 'CA$' },
  UK: { domain: 'www.amazon.co.uk', currency: 'GBP', symbol: '£' },
  DE: { domain: 'www.amazon.de', currency: 'EUR', symbol: '€' },
  FR: { domain: 'www.amazon.fr', currency: 'EUR', symbol: '€' },
  IT: { domain: 'www.amazon.it', currency: 'EUR', symbol: '€' },
  ES: { domain: 'www.amazon.es', currency: 'EUR', symbol: '€' },
  NL: { domain: 'www.amazon.nl', currency: 'EUR', symbol: '€' },
  PL: { domain: 'www.amazon.pl', currency: 'PLN', symbol: 'zł' },
  SE: { domain: 'www.amazon.se', currency: 'SEK', symbol: 'kr' },
};

class AiCopywriterError extends Error {
  constructor(message, { statusCode = 502, code = 'AI_ERROR', upstreamStatus = null } = {}) {
    super(message);
    this.name = 'AiCopywriterError';
    this.statusCode = statusCode;
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

function normalizeProvider(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (!val || val === 'openai' || val === 'openai-compatible' || val === 'openai_compatible') {
    return 'openai';
  }
  if (val === 'google' || val === 'gemini' || val === 'google-gemini' || val === 'google_gemini') {
    return 'google';
  }
  throw new AiCopywriterError(
    `不支持的 AI 接口规范「${raw}」，目前支持 openai（OpenAI 兼容）或 google（Google Gemini）`,
    { statusCode: 400, code: 'INVALID_PROVIDER' }
  );
}

/**
 * Merge request aiConfig with saved user_config.json aiConfig and provider defaults.
 * - Omitted (undefined/null) fields inherit from saved config (when provider matches for baseUrl/model).
 * - Explicit empty apiKey ('') is respected as empty so callers/tests don't silently reuse another key.
 */
function normalizeAiConfig(input = {}, saved = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const fallback = saved && typeof saved === 'object' ? saved : {};

  const hasInputProvider = typeof src.provider === 'string' && src.provider.trim().length > 0;
  const provider = normalizeProvider(hasInputProvider ? src.provider : fallback.provider || 'openai');
  const savedProvider = fallback.provider ? normalizeProviderSafe(fallback.provider) : '';
  const sameProvider = !savedProvider || savedProvider === provider;
  const providerDef = PROVIDER_DEFAULTS[provider];

  let baseUrl = '';
  if (typeof src.baseUrl === 'string' && src.baseUrl.trim()) {
    baseUrl = src.baseUrl.trim();
  } else if (sameProvider && typeof fallback.baseUrl === 'string' && fallback.baseUrl.trim()) {
    baseUrl = fallback.baseUrl.trim();
  } else {
    baseUrl = providerDef.baseUrl;
  }

  let model = '';
  if (typeof src.model === 'string' && src.model.trim()) {
    model = src.model.trim();
  } else if (sameProvider && typeof fallback.model === 'string' && fallback.model.trim()) {
    model = fallback.model.trim();
  } else {
    model = providerDef.model;
  }

  let apiKey = '';
  if (Object.prototype.hasOwnProperty.call(src, 'apiKey') && src.apiKey !== undefined && src.apiKey !== null) {
    apiKey = String(src.apiKey).trim();
  } else if (typeof fallback.apiKey === 'string') {
    apiKey = fallback.apiKey.trim();
  }

  const rawTemp =
    src.temperature !== undefined && src.temperature !== null && src.temperature !== ''
      ? Number(src.temperature)
      : fallback.temperature !== undefined && fallback.temperature !== null && fallback.temperature !== ''
        ? Number(fallback.temperature)
        : DEFAULT_AI_CONFIG.temperature;
  const temperature = Number.isFinite(rawTemp) ? Math.min(2, Math.max(0, rawTemp)) : DEFAULT_AI_CONFIG.temperature;

  const defaultTargetSite =
    (typeof src.defaultTargetSite === 'string' && src.defaultTargetSite.trim()) ||
    (typeof fallback.defaultTargetSite === 'string' && fallback.defaultTargetSite.trim()) ||
    DEFAULT_AI_CONFIG.defaultTargetSite;

  const proxyEnabled =
    src.proxyEnabled !== undefined && src.proxyEnabled !== null
      ? Boolean(src.proxyEnabled)
      : fallback.proxyEnabled !== undefined && fallback.proxyEnabled !== null
        ? Boolean(fallback.proxyEnabled)
        : DEFAULT_AI_CONFIG.proxyEnabled;

  const rawProxyProto = String(
    (typeof src.proxyProtocol === 'string' && src.proxyProtocol.trim()) ||
      (typeof fallback.proxyProtocol === 'string' && fallback.proxyProtocol.trim()) ||
      DEFAULT_AI_CONFIG.proxyProtocol
  )
    .trim()
    .toLowerCase();
  const proxyProtocol = rawProxyProto.startsWith('socks') ? 'socks5' : 'http';

  let proxyHost =
    src.proxyHost !== undefined && src.proxyHost !== null
      ? String(src.proxyHost).trim()
      : fallback.proxyHost !== undefined && fallback.proxyHost !== null
        ? String(fallback.proxyHost).trim()
        : DEFAULT_AI_CONFIG.proxyHost;

  let proxyPort =
    src.proxyPort !== undefined && src.proxyPort !== null
      ? String(src.proxyPort).trim()
      : fallback.proxyPort !== undefined && fallback.proxyPort !== null
        ? String(fallback.proxyPort).trim()
        : DEFAULT_AI_CONFIG.proxyPort;

  // Gracefully tolerate users pasting "http://127.0.0.1:10808" or "127.0.0.1:10808" into proxyHost
  if (proxyHost) {
    const cleanedHost = proxyHost.replace(/^(?:https?|socks5h?):\/\//i, '').replace(/\/+.*$/, '');
    const hostPortMatch = cleanedHost.match(/^([^:\[\]]+|\[[^\]]+\]):(\d{1,5})$/);
    if (hostPortMatch) {
      proxyHost = hostPortMatch[1].replace(/^\[|\]$/g, '');
      if (!proxyPort) proxyPort = hostPortMatch[2];
    } else {
      proxyHost = cleanedHost.replace(/^\[|\]$/g, '');
    }
  }

  return {
    provider,
    baseUrl,
    apiKey,
    model,
    temperature,
    defaultTargetSite,
    proxyEnabled,
    proxyProtocol,
    proxyHost,
    proxyPort,
  };
}

function parseProxyConfig(cfg = {}) {
  if (!cfg || !cfg.proxyEnabled) return null;
  const host = String(cfg.proxyHost || '').trim();
  const portNum = Number(String(cfg.proxyPort || '').trim());
  const protocol = String(cfg.proxyProtocol || 'http').trim().toLowerCase().startsWith('socks')
    ? 'socks5'
    : 'http';

  if (!host) {
    throw new AiCopywriterError('已启用本地代理，但尚未填写代理 IP（例如 127.0.0.1）', {
      statusCode: 400,
      code: 'INVALID_PROXY',
    });
  }
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw new AiCopywriterError('代理端口无效，请填写 1~65535 之间的端口号（例如 10808 或 7890）', {
      statusCode: 400,
      code: 'INVALID_PROXY',
    });
  }
  return { protocol, host, port: portNum };
}

function normalizeProviderSafe(raw) {
  try {
    return normalizeProvider(raw);
  } catch {
    return '';
  }
}

function parseHttpUrl(raw, label = 'API 服务器地址') {
  let urlObj;
  try {
    urlObj = new URL(raw);
  } catch {
    throw new AiCopywriterError(
      `${label}格式无效，请输入以 http:// 或 https:// 开头的完整地址`,
      { statusCode: 400, code: 'INVALID_BASE_URL' }
    );
  }
  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
    throw new AiCopywriterError(
      `${label}仅支持 http:// 或 https:// 协议`,
      { statusCode: 400, code: 'INVALID_BASE_URL' }
    );
  }
  return urlObj;
}

/**
 * Normalize an OpenAI-compatible baseUrl into a Chat Completions endpoint.
 * Handles:
 *  - https://api.openai.com                  -> https://api.openai.com/v1/chat/completions
 *  - https://api.openai.com/v1               -> https://api.openai.com/v1/chat/completions
 *  - https://api.openai.com/v1/              -> https://api.openai.com/v1/chat/completions
 *  - https://proxy.example.com/v1/chat/completions -> unchanged
 *  - https://openrouter.ai/api/v1            -> https://openrouter.ai/api/v1/chat/completions
 *  - https://generativelanguage.googleapis.com/v1beta/openai -> .../v1beta/openai/chat/completions
 *  - https://relay.example.com/custom        -> https://relay.example.com/custom/v1/chat/completions
 */
function buildOpenAiEndpoint(baseUrl) {
  const raw = typeof baseUrl === 'string' && baseUrl.trim() ? baseUrl.trim() : PROVIDER_DEFAULTS.openai.baseUrl;
  const urlObj = parseHttpUrl(raw, 'OpenAI 兼容 API 地址');
  const pathname = urlObj.pathname.replace(/\/+$/, '');

  if (/\/chat\/completions$/i.test(pathname)) {
    urlObj.pathname = pathname;
  } else if (/\/v\d+(?:beta\d*|alpha\d*)?(?:\/openai)?$/i.test(pathname) || /\/openai$/i.test(pathname)) {
    urlObj.pathname = `${pathname}/chat/completions`;
  } else if (pathname === '') {
    urlObj.pathname = '/v1/chat/completions';
  } else {
    urlObj.pathname = `${pathname}/v1/chat/completions`;
  }

  return urlObj.toString();
}

/**
 * Normalize a Google Gemini baseUrl + model into a :generateContent REST endpoint.
 * Handles:
 *  - https://generativelanguage.googleapis.com           -> .../v1beta/models/{model}:generateContent
 *  - https://proxy.example.com/v1beta                    -> .../v1beta/models/{model}:generateContent
 *  - https://proxy.example.com/v1                        -> .../v1/models/{model}:generateContent
 *  - https://proxy.example.com/v1beta/models             -> .../v1beta/models/{model}:generateContent
 *  - https://proxy.example.com/v1beta/models/m:generateContent -> unchanged
 *  - https://proxy.example.com/gemini                    -> .../gemini/v1beta/models/{model}:generateContent
 * Optional 3rd arg apiKey appends ?key=... when not already present in URL.
 */
function buildGoogleEndpoint(baseUrl, model, apiKey) {
  const raw = typeof baseUrl === 'string' && baseUrl.trim() ? baseUrl.trim() : PROVIDER_DEFAULTS.google.baseUrl;
  const urlObj = parseHttpUrl(raw, 'Google Gemini API 地址');

  const rawModel = typeof model === 'string' && model.trim() ? model.trim() : PROVIDER_DEFAULTS.google.model;
  const cleanModel = rawModel.replace(/^\/?models\//i, '').replace(/:generateContent$/i, '').trim();
  if (!cleanModel) {
    throw new AiCopywriterError('请填写 Google Gemini 模型名称（例如 gemini-2.5-flash）', {
      statusCode: 400,
      code: 'MISSING_MODEL',
    });
  }
  const encodedModel = encodeURIComponent(cleanModel);
  const pathname = urlObj.pathname.replace(/\/+$/, '');

  if (/:generateContent$/i.test(pathname)) {
    urlObj.pathname = pathname;
  } else if (/\/models$/i.test(pathname)) {
    urlObj.pathname = `${pathname}/${encodedModel}:generateContent`;
  } else if (/\/v\d+(?:beta\d*|alpha\d*)?$/i.test(pathname)) {
    urlObj.pathname = `${pathname}/models/${encodedModel}:generateContent`;
  } else {
    urlObj.pathname = `${pathname}/v1beta/models/${encodedModel}:generateContent`;
  }

  if (typeof apiKey === 'string' && apiKey.trim() && !urlObj.searchParams.has('key')) {
    urlObj.searchParams.set('key', apiKey.trim());
  }

  return urlObj.toString();
}

function sanitizeEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    if (u.searchParams.has('key')) {
      u.searchParams.set('key', '***');
    }
    return u.toString();
  } catch {
    return endpoint;
  }
}

function validateExecutableConfig(cfg) {
  if (!cfg.model || !String(cfg.model).trim()) {
    throw new AiCopywriterError('请先填写模型名称（例如 gpt-4o-mini 或 gemini-2.5-flash）', {
      statusCode: 400,
      code: 'MISSING_MODEL',
    });
  }

  let hasUrlKey = false;
  if (cfg.provider === 'google') {
    try {
      const u = new URL(cfg.baseUrl);
      hasUrlKey = Boolean(u.searchParams.get('key'));
    } catch {
      // buildGoogleEndpoint will emit a clear URL format error
    }
  }

  if (!cfg.apiKey && !hasUrlKey) {
    throw new AiCopywriterError('请先填写 API Key（仅保存在本地 data/user_config.json，不会上传云端）', {
      statusCode: 400,
      code: 'MISSING_API_KEY',
    });
  }
}

function extractUpstreamErrorMessage(payload, rawText) {
  if (payload && typeof payload === 'object') {
    const msg =
      payload?.error?.message ||
      (typeof payload?.error === 'string' ? payload.error : '') ||
      payload?.message ||
      payload?.detail ||
      payload?.msg;
    if (msg) return String(msg).trim();
  }
  if (rawText && typeof rawText === 'string') {
    const cleaned = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned) return cleaned.slice(0, 220);
  }
  return '';
}

function buildUpstreamHttpError(status, detail, { provider, model }) {
  const providerLabel = provider === 'google' ? 'Google Gemini 规范' : 'OpenAI 兼容规范';
  const lower = String(detail || '').toLowerCase();
  const suffix = detail ? `（详情：${detail.slice(0, 180)}）` : '';

  if (status === 401) {
    return new AiCopywriterError(
      `API Key 无效或未授权（HTTP 401），请检查密钥是否正确、未过期且具备调用权限${suffix}`,
      { statusCode: 502, code: 'INVALID_API_KEY', upstreamStatus: status }
    );
  }

  if (status === 403) {
    return new AiCopywriterError(
      `接口拒绝访问（HTTP 403），可能是 API Key 权限不足、所在地区受限或账号未开通该模型${suffix}`,
      { statusCode: 502, code: 'FORBIDDEN', upstreamStatus: status }
    );
  }

  if (status === 404) {
    if (lower.includes('model') || lower.includes('not found for api version')) {
      return new AiCopywriterError(
        `模型「${model}」不存在或当前接口不支持（HTTP 404），请检查模型名称是否正确${suffix}`,
        { statusCode: 502, code: 'MODEL_NOT_FOUND', upstreamStatus: status }
      );
    }
    return new AiCopywriterError(
      `接口路径不存在（HTTP 404），请检查 Base URL 是否正确以及是否与「${providerLabel}」匹配${suffix}`,
      { statusCode: 502, code: 'ENDPOINT_NOT_FOUND', upstreamStatus: status }
    );
  }

  if (status === 400) {
    if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('invalid api key')) {
      return new AiCopywriterError(
        `API Key 无效（HTTP 400），请检查密钥是否填写正确${suffix}`,
        { statusCode: 502, code: 'INVALID_API_KEY', upstreamStatus: status }
      );
    }
    if (lower.includes('model')) {
      return new AiCopywriterError(
        `模型名称「${model}」无效或不受支持（HTTP 400），请核对模型 ID${suffix}`,
        { statusCode: 502, code: 'MODEL_INVALID', upstreamStatus: status }
      );
    }
    return new AiCopywriterError(`AI 接口返回参数错误（HTTP 400）${suffix}`, {
      statusCode: 502,
      code: 'UPSTREAM_BAD_REQUEST',
      upstreamStatus: status,
    });
  }

  if (status === 429) {
    return new AiCopywriterError(
      `请求频率超限或账号额度/余额不足（HTTP 429），请检查配额或稍后重试${suffix}`,
      { statusCode: 502, code: 'RATE_LIMITED', upstreamStatus: status }
    );
  }

  if (status >= 500) {
    return new AiCopywriterError(
      `AI 服务端暂时异常（HTTP ${status}），请稍后重试或切换线路/模型${suffix}`,
      { statusCode: 502, code: 'UPSTREAM_SERVER_ERROR', upstreamStatus: status }
    );
  }

  return new AiCopywriterError(`AI 接口请求失败（HTTP ${status}）${suffix}`, {
    statusCode: 502,
    code: 'UPSTREAM_ERROR',
    upstreamStatus: status,
  });
}

function mapNetworkError(err, timeoutMs, proxyCfg = null) {
  if (err instanceof AiCopywriterError) return err;
  const proxyLabel = proxyCfg ? `（已启用 ${proxyCfg.protocol.toUpperCase()} 代理 ${proxyCfg.host}:${proxyCfg.port}）` : '';

  if (err && (err.name === 'AbortError' || err.code === 'AI_TIMEOUT')) {
    return new AiCopywriterError(
      `AI 接口请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒）${proxyLabel}，请检查代理节点是否通畅、代理协议(HTTP/SOCKS5)是否匹配，或更换响应更快的模型`,
      { statusCode: 502, code: 'TIMEOUT' }
    );
  }

  const cause = err?.cause || {};
  const code = cause.code || err?.code || '';
  const msg = cause.message || err?.message || '未知网络错误';

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return new AiCopywriterError(
      `无法解析服务器域名（${code}）${proxyLabel}，请检查 Base URL 或代理 IP 是否拼写正确`,
      { statusCode: 502, code: 'DNS_ERROR' }
    );
  }
  if (code === 'ECONNREFUSED') {
    if (proxyCfg) {
      return new AiCopywriterError(
        `无法连接到本地代理 ${proxyCfg.host}:${proxyCfg.port}（ECONNREFUSED），请确认代理软件已启动且监听端口正确`,
        { statusCode: 502, code: 'PROXY_REFUSED' }
      );
    }
    return new AiCopywriterError(
      `API 服务器拒绝连接（${code}），请检查服务器地址与端口是否正确`,
      { statusCode: 502, code: 'CONNECTION_REFUSED' }
    );
  }
  if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ECONNRESET') {
    if (proxyCfg) {
      return new AiCopywriterError(
        `经本地代理 ${proxyCfg.host}:${proxyCfg.port} 连接 AI 服务器失败（${code}），请确认代理节点可用，或尝试切换 HTTP / SOCKS5 协议`,
        { statusCode: 502, code: 'PROXY_NETWORK_ERROR' }
      );
    }
    return new AiCopywriterError(
      `连接 AI 服务器失败（${code}），如使用海外官方接口（OpenAI / Google），请在上方开启「本地代理」填入本机代理 IP 和端口，或使用中转 Base URL`,
      { statusCode: 502, code: 'NETWORK_ERROR' }
    );
  }

  return new AiCopywriterError(
    `网络请求失败${proxyLabel}：${msg}。请检查 Base URL、代理配置及当前网络环境`,
    { statusCode: 502, code: 'NETWORK_ERROR' }
  );
}

/**
 * Open a raw TCP tunnel to (targetHost, targetPort) through a local HTTP CONNECT proxy.
 */
function openHttpProxyTunnel(proxyCfg, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, socket) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(socket);
    };

    const req = http.request({
      host: proxyCfg.host,
      port: proxyCfg.port,
      method: 'CONNECT',
      path: `${targetHost}:${targetPort}`,
      headers: {
        Host: `${targetHost}:${targetPort}`,
        'Proxy-Connection': 'Keep-Alive',
      },
    });

    const timer = setTimeout(() => {
      req.destroy();
      const e = new Error('Proxy CONNECT timeout');
      e.code = 'AI_TIMEOUT';
      finish(e);
    }, timeoutMs);

    req.on('connect', (res, socket, head) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        finish(
          new AiCopywriterError(
            `本地 HTTP 代理 ${proxyCfg.host}:${proxyCfg.port} 建立隧道失败（HTTP ${res.statusCode}），若该端口为纯 SOCKS5 端口请切换协议为 SOCKS5`,
            { statusCode: 502, code: 'PROXY_CONNECT_FAILED' }
          )
        );
        return;
      }
      if (head && head.length > 0) {
        socket.unshift(head);
      }
      finish(null, socket);
    });

    req.on('error', (err) => finish(err));
    req.end();
  });
}

/**
 * Open a raw TCP tunnel to (targetHost, targetPort) through a local SOCKS5 proxy (RFC 1928, remote DNS).
 */
function openSocks5Tunnel(proxyCfg, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stage = 'greeting';
    let buf = Buffer.alloc(0);

    const socket = net.connect({ host: proxyCfg.host, port: proxyCfg.port });

    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('close', onClose);
      if (err) {
        socket.destroy();
        reject(err);
      } else {
        resolve(socket);
      }
    };

    const timer = setTimeout(() => {
      const e = new Error('SOCKS5 proxy handshake timeout');
      e.code = 'AI_TIMEOUT';
      finish(e);
    }, timeoutMs);

    const onError = (err) => finish(err);
    const onClose = () => {
      if (!settled) {
        finish(
          new AiCopywriterError(
            `本地 SOCKS5 代理 ${proxyCfg.host}:${proxyCfg.port} 在握手阶段断开了连接，若该端口仅支持 HTTP 代理请切换为 HTTP`,
            { statusCode: 502, code: 'PROXY_CLOSED' }
          )
        );
      }
    };

    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 'greeting') {
        if (buf.length < 2) return;
        const ver = buf[0];
        const method = buf[1];
        buf = buf.subarray(2);
        if (ver !== 0x05 || method !== 0x00) {
          finish(
            new AiCopywriterError(
              `本地代理 ${proxyCfg.host}:${proxyCfg.port} 不支持无密码 SOCKS5 握手（响应 0x${ver.toString(16)}/0x${method.toString(16)}），请确认协议或切换为 HTTP`,
              { statusCode: 502, code: 'SOCKS5_HANDSHAKE_FAILED' }
            )
          );
          return;
        }
        stage = 'connect';
        const hostBytes = Buffer.from(targetHost, 'utf8');
        if (hostBytes.length > 255) {
          finish(new AiCopywriterError('目标主机名过长，无法经 SOCKS5 代理发送', { statusCode: 400, code: 'INVALID_BASE_URL' }));
          return;
        }
        const reqBuf = Buffer.alloc(4 + 1 + hostBytes.length + 2);
        reqBuf[0] = 0x05; // VER
        reqBuf[1] = 0x01; // CMD: CONNECT
        reqBuf[2] = 0x00; // RSV
        reqBuf[3] = 0x03; // ATYP: DOMAINNAME (remote DNS resolution)
        reqBuf[4] = hostBytes.length;
        hostBytes.copy(reqBuf, 5);
        reqBuf.writeUInt16BE(targetPort, 5 + hostBytes.length);
        socket.write(reqBuf);
      }

      if (stage === 'connect') {
        if (buf.length < 4) return;
        const ver = buf[0];
        const rep = buf[1];
        const atyp = buf[3];
        if (ver !== 0x05) {
          finish(new AiCopywriterError('SOCKS5 代理返回异常响应头', { statusCode: 502, code: 'SOCKS5_PROTOCOL_ERROR' }));
          return;
        }
        if (rep !== 0x00) {
          finish(
            new AiCopywriterError(
              `SOCKS5 代理连接目标 ${targetHost}:${targetPort} 失败（错误码 0x${rep.toString(16)}），请检查代理节点是否可用`,
              { statusCode: 502, code: 'SOCKS5_CONNECT_FAILED' }
            )
          );
          return;
        }
        let needed = 0;
        if (atyp === 0x01) needed = 4 + 4 + 2; // IPv4
        else if (atyp === 0x04) needed = 4 + 16 + 2; // IPv6
        else if (atyp === 0x03) {
          if (buf.length < 5) return;
          needed = 4 + 1 + buf[4] + 2;
        } else {
          finish(new AiCopywriterError('SOCKS5 代理返回未知地址类型', { statusCode: 502, code: 'SOCKS5_PROTOCOL_ERROR' }));
          return;
        }
        if (buf.length < needed) return;
        const leftover = buf.subarray(needed);
        if (leftover.length > 0) {
          socket.unshift(leftover);
        }
        finish(null);
      }
    };

    socket.on('data', onData);
    socket.on('error', onError);
    socket.on('close', onClose);
    socket.once('connect', () => {
      socket.write(Buffer.from([0x05, 0x01, 0x00]));
    });
  });
}

/**
 * Send an HTTP/HTTPS JSON request through the configured local proxy (AI channel only).
 */
async function fetchJsonViaProxy(url, options, timeoutMs, proxyCfg) {
  const targetUrl = new URL(url);
  const isHttps = targetUrl.protocol === 'https:';
  const targetHost = targetUrl.hostname;
  const targetPort = Number(targetUrl.port) || (isHttps ? 443 : 80);
  const targetPath = `${targetUrl.pathname}${targetUrl.search}`;
  const method = options?.method || 'POST';
  const bodyStr = options?.body ? String(options.body) : '';
  const bodyBuf = Buffer.from(bodyStr, 'utf8');
  const headers = {
    ...(options?.headers || {}),
    Host: targetUrl.host,
    'Accept-Encoding': 'identity',
    'Content-Length': String(bodyBuf.length),
    Connection: 'close',
  };

  const startedAt = Date.now();
  const remainingMs = () => Math.max(1000, timeoutMs - (Date.now() - startedAt));

  // Plain HTTP target via HTTP proxy doesn't need CONNECT tunnel
  if (!isHttps && proxyCfg.protocol === 'http') {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve(val);
      };

      const req = http.request(
        {
          host: proxyCfg.host,
          port: proxyCfg.port,
          method,
          path: url,
          headers,
          agent: false,
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('error', (err) => done(err));
          res.on('end', () => {
            const rawText = Buffer.concat(chunks).toString('utf8');
            let data = null;
            if (rawText) {
              try {
                data = JSON.parse(rawText);
              } catch {
                data = null;
              }
            }
            const status = res.statusCode || 0;
            done(null, { res: { ok: status >= 200 && status < 300, status }, data, rawText });
          });
        }
      );

      const timer = setTimeout(() => {
        req.destroy();
        const e = new Error('Proxy HTTP timeout');
        e.code = 'AI_TIMEOUT';
        done(e);
      }, remainingMs());

      req.on('error', (err) => done(err));
      if (bodyBuf.length > 0) req.write(bodyBuf);
      req.end();
    });
  }

  // Establish raw TCP tunnel (HTTP CONNECT or SOCKS5)
  const rawSocket =
    proxyCfg.protocol === 'socks5'
      ? await openSocks5Tunnel(proxyCfg, targetHost, targetPort, remainingMs())
      : await openHttpProxyTunnel(proxyCfg, targetHost, targetPort, remainingMs());

  return new Promise((resolve, reject) => {
    let settled = false;
    let transportSocket = rawSocket;

    const done = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        if (transportSocket && !transportSocket.destroyed) transportSocket.destroy();
        reject(err);
      } else {
        resolve(val);
      }
    };

    const reqModule = isHttps ? https : http;
    const req = reqModule.request(
      {
        hostname: targetHost,
        port: targetPort,
        method,
        path: targetPath,
        headers,
        // NOTE: Do NOT pass `agent: false` here — in Node.js `https.request`,
        // `agent: false` wraps options into `new https.Agent(options)` which
        // overrides `createConnection` and bypasses the proxy tunnel!
        // Omitting `agent` while passing `createConnection` invokes our tunnel
        // socket directly with zero globalAgent pooling.
        createConnection: () => {
          if (isHttps) {
            transportSocket = tls.connect({
              socket: rawSocket,
              servername: net.isIP(targetHost) ? undefined : targetHost,
            });
            return transportSocket;
          }
          return rawSocket;
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('error', (err) => done(err));
        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf8');
          let data = null;
          if (rawText) {
            try {
              data = JSON.parse(rawText);
            } catch {
              data = null;
            }
          }
          const status = res.statusCode || 0;
          done(null, { res: { ok: status >= 200 && status < 300, status }, data, rawText });
        });
      }
    );

    const timer = setTimeout(() => {
      req.destroy();
      const e = new Error('Proxied request timeout');
      e.code = 'AI_TIMEOUT';
      done(e);
    }, remainingMs());

    req.on('error', (err) => done(err));
    if (bodyBuf.length > 0) req.write(bodyBuf);
    req.end();
  });
}

async function fetchJsonWithTimeout(url, options, timeoutMs = DEFAULT_TIMEOUT_MS, proxyCfg = null) {
  if (proxyCfg) {
    try {
      return await fetchJsonViaProxy(url, options, timeoutMs, proxyCfg);
    } catch (err) {
      throw mapNetworkError(err, timeoutMs, proxyCfg);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    const rawText = await res.text();
    let data = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }
    return { res, data, rawText };
  } catch (err) {
    throw mapNetworkError(err, timeoutMs, null);
  } finally {
    clearTimeout(timer);
  }
}

function extractOpenAiText(data) {
  const choice = Array.isArray(data?.choices) ? data.choices[0] : null;
  if (!choice) return '';

  const content = choice?.message?.content;
  if (typeof content === 'string') {
    return content.trim();
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        return '';
      })
      .join('')
      .trim();
  }
  if (typeof choice?.text === 'string') {
    return choice.text.trim();
  }
  return '';
}

function extractGoogleText(data) {
  const candidate = Array.isArray(data?.candidates) ? data.candidates[0] : null;
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const answerParts = parts.filter((p) => typeof p?.text === 'string' && !p.thought);
  const chosenParts = answerParts.length > 0 ? answerParts : parts.filter((p) => typeof p?.text === 'string');
  return chosenParts.map((p) => p.text).join('').trim();
}

function cleanGeneratedCopy(text) {
  if (!text) return '';
  let out = String(text).trim();
  const stripPreamble = (s) =>
    s.replace(/^(?:here(?:'s| is)\s+(?:your|the|a)\s+[^\n:]{1,60}:\s*\r?\n+)/i, '').trim();
  // Strip common accidental AI preamble lines like "Here is your post:" first
  out = stripPreamble(out);
  // Strip outer markdown code block if model accidentally wrapped entire post
  const fenceMatch = out.match(/^```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```$/);
  if (fenceMatch) {
    out = stripPreamble(fenceMatch[1].trim());
  }
  return out;
}

async function callOpenAi({ cfg, systemPrompt, userPrompt, timeoutMs = DEFAULT_TIMEOUT_MS, proxyCfg = null }) {
  const endpoint = buildOpenAiEndpoint(cfg.baseUrl);
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: userPrompt });

  const payload = {
    model: cfg.model,
    messages,
    temperature: cfg.temperature,
  };

  const startedAt = Date.now();
  const { res, data, rawText } = await fetchJsonWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(payload),
    },
    timeoutMs,
    proxyCfg
  );
  const latencyMs = Date.now() - startedAt;

  if (!res.ok) {
    const detail = extractUpstreamErrorMessage(data, rawText);
    throw buildUpstreamHttpError(res.status, detail, { provider: 'openai', model: cfg.model });
  }

  if (!data || typeof data !== 'object') {
    throw new AiCopywriterError(
      'AI 接口返回了非 JSON 内容（请检查 Base URL 是否误填为网页地址而非 OpenAI API 地址）',
      { statusCode: 502, code: 'INVALID_RESPONSE' }
    );
  }

  const text = extractOpenAiText(data);
  if (!text) {
    throw new AiCopywriterError('模型返回内容为空，请稍后重试或更换模型', {
      statusCode: 502,
      code: 'EMPTY_RESPONSE',
    });
  }

  const usage = data.usage
    ? {
        promptTokens: Number(data.usage.prompt_tokens ?? 0) || 0,
        completionTokens: Number(data.usage.completion_tokens ?? 0) || 0,
        totalTokens: Number(data.usage.total_tokens ?? 0) || 0,
      }
    : null;

  return {
    text,
    provider: 'openai',
    model: data.model || cfg.model,
    endpoint: sanitizeEndpoint(endpoint),
    latencyMs,
    usage,
  };
}

async function callGoogleGemini({ cfg, systemPrompt, userPrompt, timeoutMs = DEFAULT_TIMEOUT_MS, proxyCfg = null }) {
  const baseEndpoint = buildGoogleEndpoint(cfg.baseUrl, cfg.model);
  const urlHasKey = new URL(baseEndpoint).searchParams.has('key');

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig: {
      temperature: cfg.temperature,
    },
  };
  if (systemPrompt) {
    payload.systemInstruction = {
      parts: [{ text: systemPrompt }],
    };
  }

  const startedAt = Date.now();

  const sendRequest = async (useQueryKey) => {
    const endpoint = useQueryKey ? buildGoogleEndpoint(cfg.baseUrl, cfg.model, cfg.apiKey) : baseEndpoint;
    const headers = { 'Content-Type': 'application/json' };
    if (!useQueryKey && !urlHasKey && cfg.apiKey) {
      headers['x-goog-api-key'] = cfg.apiKey;
    }
    return fetchJsonWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      },
      timeoutMs,
      proxyCfg
    );
  };

  // Official recommended header auth first; fallback once to ?key= for legacy proxies that only parse query params
  let { res, data, rawText } = await sendRequest(false);
  if (!res.ok && (res.status === 401 || res.status === 403) && !urlHasKey && cfg.apiKey) {
    const retry = await sendRequest(true);
    if (retry.res.ok) {
      ({ res, data, rawText } = retry);
    }
  }

  const latencyMs = Date.now() - startedAt;

  if (!res.ok) {
    const detail = extractUpstreamErrorMessage(data, rawText);
    throw buildUpstreamHttpError(res.status, detail, { provider: 'google', model: cfg.model });
  }

  if (!data || typeof data !== 'object') {
    throw new AiCopywriterError(
      'Google Gemini 接口返回了非 JSON 内容（请检查 Base URL 是否误填为网页地址而非 API 地址）',
      { statusCode: 502, code: 'INVALID_RESPONSE' }
    );
  }

  const text = extractGoogleText(data);
  if (!text) {
    const blockReason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason;
    const reasonHint = blockReason ? `（原因：${blockReason}）` : '';
    throw new AiCopywriterError(`Google Gemini 未返回有效文本内容${reasonHint}，请微调输入信息后重试`, {
      statusCode: 502,
      code: 'EMPTY_RESPONSE',
    });
  }

  const um = data.usageMetadata;
  const usage = um
    ? {
        promptTokens: Number(um.promptTokenCount ?? 0) || 0,
        completionTokens: Number(um.candidatesTokenCount ?? 0) || 0,
        totalTokens: Number(um.totalTokenCount ?? 0) || 0,
      }
    : null;

  return {
    text,
    provider: 'google',
    model: data.modelVersion || cfg.model,
    endpoint: sanitizeEndpoint(baseEndpoint),
    latencyMs,
    usage,
  };
}

async function callModel({ cfg, systemPrompt, userPrompt, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  validateExecutableConfig(cfg);
  const proxyCfg = parseProxyConfig(cfg);
  const res =
    cfg.provider === 'google'
      ? await callGoogleGemini({ cfg, systemPrompt, userPrompt, timeoutMs, proxyCfg })
      : await callOpenAi({ cfg, systemPrompt, userPrompt, timeoutMs, proxyCfg });
  return {
    ...res,
    viaProxy: proxyCfg ? `${proxyCfg.protocol}://${proxyCfg.host}:${proxyCfg.port}` : null,
  };
}

function parsePositiveNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const cleaned = String(value).replace(/[$€£¥,%]/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function formatMoney(amount, symbol = '$') {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return `${symbol}${amount.toFixed(2)}`;
}

function getPlatformGuidance(targetSite, copyType) {
  const site = String(targetSite || 'ClickDeal').trim();
  const lower = site.toLowerCase();

  if (lower.includes('slickdeals') || lower.includes('dealnews')) {
    return copyType === 'deal'
      ? `Target platform: ${site}. Use a crisp, factual deal-hunter tone with zero fluff and minimal/no emojis. Lead with exact deal price, savings %, and step-by-step code/coupon instructions so savvy deal hunters immediately trust the post.`
      : `Target platform: ${site}. Use a factual, shopper-to-shopper tone with zero hype and minimal/no emojis. Focus on genuine build quality, real-world usefulness, and fair value.`;
  }

  if (lower.includes('facebook') || lower.includes('群')) {
    return copyType === 'deal'
      ? `Target platform: ${site} (US/Western Facebook Deal Group). Use a scannable, mobile-friendly deal post with clean line breaks and 2-4 tasteful emojis (e.g. 🔥, 💰, ⏰, 👉). Highlight the deal price, % OFF, easy-to-copy code/coupon, link, and a warm casual closing.`
      : `Target platform: ${site} (US/Western Facebook Shopping/Deal Group). Write like a friendly real person sharing a favorite Amazon find—warm, conversational, easy to read on mobile with 1-3 tasteful emojis max.`;
  }

  if (lower.includes('clickdeal')) {
    return copyType === 'deal'
      ? `Target platform: ClickDeal (and compatible US deal sites). Structure cleanly for direct paste: punchy Deal Headline with % OFF & Deal Price, crisp Price/Code/Link summary block, 3-5 concise bullet highlights, and a clear expiration/urgency closing line. Keep emojis minimal and tasteful (0-3 max).`
      : `Target platform: ClickDeal (everyday Amazon product showcase / community share). Structure cleanly for direct paste: inviting headline, short authentic lifestyle pitch, 3-4 practical bullet highlights, regular price + direct Amazon link, and a soft natural CTA. Keep emojis minimal (0-2 max).`;
  }

  return copyType === 'deal'
    ? `Target platform: ${site} (general US/Western offsite deal promotion). Produce a versatile, high-converting deal post ready to paste into deal sites, forums, or deal groups: clear savings headline, price/code/link block, concise bullets, and expiration urgency.`
    : `Target platform: ${site} (general US/Western social & deal-community promotion). Produce natural, authentic native-English copy ready to paste into social posts, forums, or communities.`;
}

function buildInventoryToneHint(mskuContext = {}) {
  const health = String(mskuContext.health || '').toLowerCase();
  const dos = parsePositiveNumber(mskuContext.currentDos ?? mskuContext.dos);

  if (health.includes('overstock') || health.includes('积压') || (dos !== null && dos >= 65)) {
    return 'Subtle angle (DO NOT mention inventory or overstock): Emphasize standout everyday value, giftability, or a great moment to upgrade/stock up.';
  }
  if (health.includes('critical') || health.includes('stockout') || health.includes('断货') || (dos !== null && dos <= 20)) {
    return 'Subtle angle (DO NOT mention exact stock numbers): Gently note that popular deals/items can sell out quickly so interested shoppers should grab it while available.';
  }
  return '';
}

function normalizeActiveDeals(mskuContext = {}) {
  const list = [];
  if (Array.isArray(mskuContext.activeDeals)) {
    list.push(...mskuContext.activeDeals);
  }
  if (Array.isArray(mskuContext.syncedDeals)) {
    list.push(...mskuContext.syncedDeals);
  }
  if (mskuContext.activeDeal && typeof mskuContext.activeDeal === 'object') {
    list.push(mskuContext.activeDeal);
  }
  return list.filter((d) => d && typeof d === 'object' && !d.isCanceled);
}

/**
 * Build system & user prompts for 'daily' (日常营销话术) or 'deal' (Deal 营销话术).
 */
function buildCopyPrompts({ copyType = 'deal', promotion = {}, mskuContext = {}, defaultTargetSite = 'ClickDeal' } = {}) {
  const mode = String(copyType || 'deal').trim().toLowerCase() === 'daily' ? 'daily' : 'deal';
  const promo = promotion && typeof promotion === 'object' ? promotion : {};
  const ctx = mskuContext && typeof mskuContext === 'object' ? mskuContext : {};

  const marketplace = String(ctx.marketplace || promo.marketplace || 'US').trim().toUpperCase();
  const mp = MARKETPLACE_DOMAINS[marketplace] || MARKETPLACE_DOMAINS.US;

  const asin = String(ctx.asin || promo.asin || '').trim();
  const amazonUrl =
    String(promo.amazonUrl || ctx.amazonUrl || ctx.url || '').trim() ||
    (asin ? `https://${mp.domain}/dp/${asin}` : '');

  const title = String(ctx.title || promo.title || '').trim();
  const productName = String(ctx.product_name || ctx.productName || promo.productName || '').trim();
  const brand = String(ctx.brand || promo.brand || '').trim();
  const category = String(ctx.category || promo.category || '').trim();
  const targetSite = String(promo.targetSite || promo.platform || defaultTargetSite || 'ClickDeal').trim();

  const originalPrice = parsePositiveNumber(
    promo.originalPrice ?? promo.listPrice ?? promo.regularPrice ?? ctx.price_usd ?? ctx.priceUsd ?? ctx.price
  );
  let discountPercent = parsePositiveNumber(promo.discountPercent ?? promo.discountPct ?? promo.offPercent);
  let dealPrice = parsePositiveNumber(promo.dealPrice ?? promo.promoPrice ?? promo.finalPrice);

  if (originalPrice && dealPrice && !discountPercent && dealPrice < originalPrice) {
    discountPercent = Math.round((1 - dealPrice / originalPrice) * 100);
  } else if (originalPrice && discountPercent && !dealPrice && discountPercent < 100) {
    dealPrice = Number((originalPrice * (1 - discountPercent / 100)).toFixed(2));
  }

  const promoCode = String(promo.promoCode || promo.code || promo.couponCode || '').trim();
  const couponNote = String(promo.coupon || promo.extraCoupon || promo.couponNote || promo.stackCoupon || '').trim();

  const activeDeals = normalizeActiveDeals(ctx);
  const firstDeal = activeDeals[0] || null;
  const expireDate = String(
    promo.endDate || promo.expireDate || promo.expiresAt || promo.validUntil || firstDeal?.endDate || firstDeal?.end_date || ''
  ).trim();
  const startDate = String(promo.startDate || firstDeal?.startDate || firstDeal?.start_date || '').trim();

  const extraNotes = String(
    promo.extraNotes || promo.specialRequirements || promo.sellingPoints || promo.highlights || promo.customNotes || promo.notes || ''
  ).trim();

  const productLines = [];
  if (title) productLines.push(`- Amazon Listing Title: ${title}`);
  if (productName && productName !== title) productLines.push(`- Product Name / Type: ${productName}`);
  if (brand) productLines.push(`- Brand: ${brand}`);
  if (category) productLines.push(`- Category: ${category}`);
  if (asin) productLines.push(`- ASIN: ${asin}`);
  if (amazonUrl) productLines.push(`- Amazon Link: ${amazonUrl}`);
  if (originalPrice) productLines.push(`- Regular Price: ${formatMoney(originalPrice, mp.symbol)} (${mp.currency})`);
  if (marketplace) productLines.push(`- Amazon Marketplace: ${marketplace}`);

  const dealLines = [];
  if (dealPrice) dealLines.push(`- Deal / Final Price: ${formatMoney(dealPrice, mp.symbol)}`);
  if (discountPercent) dealLines.push(`- Discount: ${discountPercent}% OFF`);
  if (originalPrice && dealPrice && originalPrice > dealPrice) {
    dealLines.push(`- Dollar Savings: Save ${formatMoney(originalPrice - dealPrice, mp.symbol)}`);
  }
  if (promoCode) dealLines.push(`- Promo Code: ${promoCode}`);
  if (couponNote) dealLines.push(`- Coupon / Stackable Offer: ${couponNote}`);
  if (startDate || expireDate) {
    const windowStr = startDate && expireDate ? `${startDate} to ${expireDate}` : expireDate ? `Ends ${expireDate}` : `Starts ${startDate}`;
    dealLines.push(`- Promotion Window / Expiration: ${windowStr}`);
  }
  if (activeDeals.length > 0) {
    const dealDesc = activeDeals
      .slice(0, 2)
      .map((d) => {
        const dType = d.dealType || d.type || d.eventType || d.name || 'Amazon Deal';
        const dStart = d.startDate || d.start_date || '';
        const dEnd = d.endDate || d.end_date || '';
        const range = dStart && dEnd ? ` (${dStart} ~ ${dEnd})` : dEnd ? ` (ends ${dEnd})` : '';
        return `${dType}${range}`;
      })
      .join('; ');
    dealLines.push(`- Active Amazon Promotion Context: ${dealDesc}`);
  }

  const inventoryHint = buildInventoryToneHint(ctx);
  const platformGuidance = getPlatformGuidance(targetSite, mode);

  if (mode === 'daily') {
    const systemPrompt = [
      'You are an experienced native-English Amazon offsite marketing copywriter who writes authentic, high-engagement community posts for ClickDeal, Facebook shopping/deal groups, and forums.',
      'Your writing sounds like a real, knowledgeable shopper sharing a genuinely useful Amazon product—warm, natural, trustworthy, and concise.',
      'STRICT RULES:',
      '1. Output ONLY the clean ready-to-paste English post. Never add meta-commentary like "Here is your post:", labels, explanations, or markdown code fences.',
      '2. Avoid robotic AI cliches ("Elevate your", "Look no further", "Game-changer", "In today\'s fast-paced world", "Unleash", "Revolutionary").',
      '3. Stay 100% factual to the provided listing title, brand, price, and seller notes. Never fabricate fake discounts, fake promo codes, unverified specs, or fake review scores.',
      '4. Include the exact Amazon URL provided without altering the ASIN.',
    ].join('\n');

    const userSections = [
      `TASK: Write a natural, authentic **Everyday Promotional Post (日常营销话术)** in native English ready to paste directly onto ${targetSite}.`,
      platformGuidance,
      '',
      'PRODUCT INFORMATION:',
      productLines.length ? productLines.join('\n') : '- (No detailed product fields provided; keep copy clean and general.)',
    ];

    if (dealLines.length > 0) {
      userSections.push('', 'OPTIONAL PRICING / OFFER DETAILS (mention naturally if relevant):', dealLines.join('\n'));
    }

    if (extraNotes) {
      userSections.push('', `SELLER EXTRA SELLING POINTS / SPECIAL INSTRUCTIONS:\n${extraNotes}`);
    }

    if (inventoryHint) {
      userSections.push('', `TONE GUIDANCE:\n${inventoryHint}`);
    }

    userSections.push(
      '',
      'RECOMMENDED STRUCTURE (around 90-150 words, mobile-friendly & scannable):',
      '1. Natural, relatable headline/hook focused on the everyday benefit (not overly salesy).',
      '2. 1-2 short conversational sentences highlighting the real-world value proposition.',
      '3. 3-4 crisp bulleted product highlights distilled from the title and seller notes.',
      '4. Clear Regular Price (and any provided coupon/offer) + direct Amazon link on its own clear line.',
      '5. Soft, authentic call-to-action.',
      '',
      'Output the final English copy ONLY.'
    );

    return {
      copyType: 'daily',
      targetSite,
      systemPrompt,
      userPrompt: userSections.join('\n'),
    };
  }

  // mode === 'deal'
  const systemPrompt = [
    'You are a top-performing native-English Amazon deal-site copywriter specializing in ClickDeal, Slickdeals, DealNews, and US Facebook Deal Groups.',
    'You craft punchy, high-converting deal posts that make savings immediately obvious within 2 seconds while staying factual and trustworthy.',
    'STRICT RULES:',
    '1. Output ONLY the clean ready-to-paste English deal post. Never include meta-commentary like "Here is your deal post:", explanations, or markdown code fences.',
    '2. Never invent promo codes, coupons, fake list prices, or unverified specs. Only mention discounts, codes, coupons, and expiration dates explicitly provided below.',
    '3. Avoid robotic AI fluff ("Elevate", "Look no further", "Unleash", "Game-changer"). Use authentic deal-hunter phrasing ("Reg.", "Clip coupon", "Use code at checkout", "Price drop").',
    '4. Include the exact Amazon URL provided without altering the ASIN.',
    '5. Never reveal internal seller metrics (inventory counts, DOS, overstock, internal SKU).',
  ].join('\n');

  const userSections = [
    `TASK: Write a punchy, high-converting **Deal Post (Deal 营销话术)** in native English ready to paste directly into ${targetSite}.`,
    platformGuidance,
    '',
    'PRODUCT INFORMATION:',
    productLines.length ? productLines.join('\n') : '- (No detailed product fields provided.)',
    '',
    'DEAL & PROMOTION DETAILS:',
    dealLines.length
      ? dealLines.join('\n')
      : '- Limited-time Amazon deal (highlight strong value and direct link; do not fabricate a percentage or promo code).',
  ];

  if (extraNotes) {
    userSections.push('', `SELLER EXTRA SELLING POINTS / SPECIAL INSTRUCTIONS:\n${extraNotes}`);
  }

  if (inventoryHint) {
    userSections.push('', `TONE GUIDANCE:\n${inventoryHint}`);
  }

  userSections.push(
    '',
    'REQUIRED FORMAT (around 100-180 words, crisp & high-converting):',
    '1. Punchy Deal Title Line: lead with the % OFF and/or Deal Price vs Reg. Price + concise product name.',
    '2. Deal Breakdown Block (easy to scan & copy):',
    '   - Deal Price vs Original/Reg. Price (and % OFF / $ savings when available)',
    '   - Promo Code (clearly isolated for quick copy, ONLY if provided)',
    '   - On-page Coupon / Stackable Savings (ONLY if provided)',
    '   - Direct Amazon Link on its own clear line',
    '3. 3-5 short, benefit-driven bullet points extracted from the product title & seller notes.',
    '4. Expiration & Urgency line (include the exact end date / active deal window if provided, and note that Amazon deals/codes can end anytime).',
    '',
    'Output the final English deal copy ONLY.'
  );

  return {
    copyType: 'deal',
    targetSite,
    systemPrompt,
    userPrompt: userSections.join('\n'),
  };
}

/**
 * Perform a lightweight connectivity & credential test against the configured provider.
 */
async function testAiConnection(inputConfig = {}, savedConfig = {}) {
  const cfg = normalizeAiConfig(inputConfig, savedConfig);
  const testCfg = { ...cfg, temperature: 0 };

  const result = await callModel({
    cfg: testCfg,
    systemPrompt: 'You are a connection test assistant. Reply with a brief confirmation such as "OK".',
    userPrompt: 'Connection test. Reply with "OK" only.',
    timeoutMs: 30000,
  });

  return {
    ok: true,
    provider: result.provider,
    model: result.model,
    endpoint: result.endpoint,
    viaProxy: result.viaProxy,
    reply: result.text.slice(0, 120),
    latencyMs: result.latencyMs,
  };
}

/**
 * Generate ready-to-paste English offsite marketing copy.
 */
async function generateOffsiteCopy({ aiConfig, copyType = 'deal', promotion = {}, mskuContext = {} } = {}, savedConfig = {}) {
  const cfg = normalizeAiConfig(aiConfig, savedConfig);
  const prompts = buildCopyPrompts({
    copyType,
    promotion,
    mskuContext,
    defaultTargetSite: cfg.defaultTargetSite,
  });

  const result = await callModel({
    cfg,
    systemPrompt: prompts.systemPrompt,
    userPrompt: prompts.userPrompt,
    timeoutMs: DEFAULT_TIMEOUT_MS,
  });

  const content = cleanGeneratedCopy(result.text);
  if (!content) {
    throw new AiCopywriterError('生成的营销话术为空，请重试', {
      statusCode: 502,
      code: 'EMPTY_RESPONSE',
    });
  }

  return {
    ok: true,
    content,
    copyType: prompts.copyType,
    targetSite: prompts.targetSite,
    provider: result.provider,
    model: result.model,
    viaProxy: result.viaProxy,
    latencyMs: result.latencyMs,
    usage: result.usage,
  };
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  PROVIDER_DEFAULTS,
  DEFAULT_AI_CONFIG,
  AiCopywriterError,
  normalizeProvider,
  normalizeAiConfig,
  parseProxyConfig,
  buildOpenAiEndpoint,
  buildGoogleEndpoint,
  buildCopyPrompts,
  fetchJsonWithTimeout,
  testAiConnection,
  generateOffsiteCopy,
};
