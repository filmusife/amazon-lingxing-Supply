import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Sliders,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Zap,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
  Loader2,
  ExternalLink,
  Tag,
  Megaphone,
  Lock,
  Clock,
  Flame,
  Package,
  Globe,
} from 'lucide-react';

const DEFAULT_AI_CONFIG = {
  provider: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.7,
  defaultTargetSite: 'ClickDeal',
  proxyEnabled: false,
  proxyProtocol: 'http',
  proxyHost: '127.0.0.1',
  proxyPort: '',
};

const PROVIDER_PRESETS = {
  openai: {
    id: 'openai',
    label: 'OpenAI 兼容规范',
    shortName: 'OpenAI',
    subtitle: 'OpenAI / DeepSeek / OneAPI / 中转',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    baseUrlPlaceholder: 'https://api.openai.com/v1',
    modelPlaceholder: 'gpt-4o-mini / deepseek-chat',
    quickModels: ['gpt-4o-mini', 'gpt-4o', 'deepseek-chat'],
    baseUrlHint: '支持官方地址或第三方 OpenAI 兼容中转站，后端自动补全 /chat/completions',
  },
  google: {
    id: 'google',
    label: 'Google Gemini 规范',
    shortName: 'Google',
    subtitle: 'Gemini REST API / 官方或反代',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    defaultModel: 'gemini-3.5-flash-lite',
    baseUrlPlaceholder: 'https://generativelanguage.googleapis.com',
    modelPlaceholder: 'gemini-3.5-flash-lite / gemini-4-hydrogen',
    quickModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
    baseUrlHint: '支持 Google 官方地址或 Gemini REST 反代，后端自动拼接 generateContent',
  },
};

const TARGET_SITES = [
  { value: 'ClickDeal', label: 'ClickDeal' },
  { value: 'Slickdeals / DealNews', label: 'Slickdeals / DealNews' },
  { value: 'Facebook 欧美折扣群', label: 'Facebook 欧美折扣群' },
  { value: '通用站外推广', label: '通用站外推广' },
];

const MARKETPLACE_META = {
  US: { domain: 'www.amazon.com', symbol: '$', name: '美国' },
  CA: { domain: 'www.amazon.ca', symbol: 'CA$', name: '加拿大' },
  UK: { domain: 'www.amazon.co.uk', symbol: '£', name: '英国' },
  DE: { domain: 'www.amazon.de', symbol: '€', name: '德国' },
  FR: { domain: 'www.amazon.fr', symbol: '€', name: '法国' },
  IT: { domain: 'www.amazon.it', symbol: '€', name: '意大利' },
  ES: { domain: 'www.amazon.es', symbol: '€', name: '西班牙' },
  NL: { domain: 'www.amazon.nl', symbol: '€', name: '荷兰' },
  PL: { domain: 'www.amazon.pl', symbol: 'zł', name: '波兰' },
  SE: { domain: 'www.amazon.se', symbol: 'kr', name: '瑞典' },
};

const HEALTH_BADGE_STYLES = {
  red: 'bg-red-50 text-red-700 border-red-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  sky: 'bg-sky-50 text-sky-700 border-sky-200',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

function stripTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function formatTimeHHMM(dateObj) {
  const h = String(dateObj.getHours()).padStart(2, '0');
  const m = String(dateObj.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export default function OffsiteMarketingCard({
  activeResult,
  snapshot,
  config,
  onChangeConfig,
}) {
  const aiConfig = useMemo(
    () => ({
      ...DEFAULT_AI_CONFIG,
      ...(config?.aiConfig || {}),
    }),
    [config?.aiConfig]
  );

  const providerKey = aiConfig.provider === 'google' ? 'google' : 'openai';
  const providerMeta = PROVIDER_PRESETS[providerKey];
  const hasApiKey = Boolean(String(aiConfig.apiKey || '').trim());

  // Automatically expanded when API key is empty, collapsible once configured
  const [configOpen, setConfigOpen] = useState(() => !Boolean(config?.aiConfig?.apiKey?.trim()));
  const [showApiKey, setShowApiKey] = useState(false);

  // Connection test state
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null); // null | { ok, latencyMs, reply, error }

  // Copywriting parameters
  const [copyType, setCopyType] = useState('deal'); // 'daily' | 'deal'
  const [targetSite, setTargetSite] = useState(
    () => config?.aiConfig?.defaultTargetSite || DEFAULT_AI_CONFIG.defaultTargetSite
  );
  const [discountPct, setDiscountPct] = useState('');
  const [dealPrice, setDealPrice] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [coupon, setCoupon] = useState('');
  const [endDate, setEndDate] = useState('');
  const [extraNotes, setExtraNotes] = useState('');

  // Generation state & per-MSKU history (last 3 generations per MSKU)
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [generatedCopy, setGeneratedCopy] = useState('');
  const [copied, setCopied] = useState(false);
  const [historyByMsku, setHistoryByMsku] = useState({});
  const [activeHistoryIdByMsku, setActiveHistoryIdByMsku] = useState({});
  const prevMskuRef = useRef(null);

  const raw = activeResult?.raw || {};
  const inv = raw.inventory || {};
  const msku = activeResult?.msku || '';

  const marketplaceCode = String(
    raw.marketplace || snapshot?.meta?.marketplace || 'US'
  ).toUpperCase();
  const mpMeta = MARKETPLACE_META[marketplaceCode] || MARKETPLACE_META.US;
  const basePrice = Number(raw.price_usd) || 0;
  const amazonUrl = raw.asin ? `https://${mpMeta.domain}/dp/${raw.asin}` : '';

  // Active synced Amazon deals matching this MSKU (non-canceled)
  const activeDeals = useMemo(() => {
    if (!msku || !Array.isArray(snapshot?.synced_deals)) return [];
    return snapshot.synced_deals.filter(
      (d) => !d.isCanceled && Array.isArray(d.mskus) && d.mskus.includes(msku)
    );
  }, [snapshot?.synced_deals, msku]);

  const primaryDeal = activeDeals[0] || null;

  // Sync defaultTargetSite if config reloads
  useEffect(() => {
    if (config?.aiConfig?.defaultTargetSite) {
      setTargetSite(config.aiConfig.defaultTargetSite);
    }
  }, [config?.aiConfig?.defaultTargetSite]);

  // Reset per-MSKU promotion fields & restore MSKU copy history when switching MSKU
  useEffect(() => {
    if (!msku) return;
    if (prevMskuRef.current !== msku) {
      prevMskuRef.current = msku;
      setDiscountPct('');
      setDealPrice('');
      setPromoCode('');
      setCoupon('');
      setEndDate(primaryDeal?.endDate || '');
      setExtraNotes('');
      setGenerateError('');
      setCopied(false);

      const existingList = historyByMsku[msku] || [];
      const activeId = activeHistoryIdByMsku[msku];
      const matched = existingList.find((item) => item.id === activeId) || existingList[0];
      setGeneratedCopy(matched ? matched.content : '');
    } else if (primaryDeal?.endDate && !endDate) {
      setEndDate(primaryDeal.endDate);
    }
  }, [msku, primaryDeal?.endDate]);

  if (!activeResult) return null;

  const updateAiConfig = (patch) => {
    if (typeof onChangeConfig !== 'function' || !config) return;
    setTestResult(null);
    onChangeConfig({
      ...config,
      aiConfig: {
        ...aiConfig,
        ...patch,
      },
    });
  };

  const handleSwitchProvider = (nextProvider) => {
    if (nextProvider === providerKey) return;
    const prevPreset = PROVIDER_PRESETS[providerKey];
    const nextPreset = PROVIDER_PRESETS[nextProvider];
    const patch = { provider: nextProvider };

    const curBase = stripTrailingSlash(aiConfig.baseUrl);
    const prevDefaultBase = stripTrailingSlash(prevPreset.defaultBaseUrl);
    if (!curBase || curBase === prevDefaultBase) {
      patch.baseUrl = nextPreset.defaultBaseUrl;
    }

    const curModel = String(aiConfig.model || '').trim();
    if (!curModel || curModel === prevPreset.defaultModel) {
      patch.model = nextPreset.defaultModel;
    }

    updateAiConfig(patch);
  };

  const handleTargetSiteChange = (nextSite) => {
    setTargetSite(nextSite);
    if (typeof onChangeConfig === 'function' && config) {
      onChangeConfig({
        ...config,
        aiConfig: {
          ...aiConfig,
          defaultTargetSite: nextSite,
        },
      });
    }
  };

  const handleDiscountPctChange = (val) => {
    setDiscountPct(val);
    if (val === '') {
      setDealPrice('');
      return;
    }
    const pct = parseFloat(val);
    if (!Number.isNaN(pct) && pct > 0 && pct < 100 && basePrice > 0) {
      setDealPrice((basePrice * (1 - pct / 100)).toFixed(2));
    }
  };

  const handleTestConnection = async () => {
    if (!String(aiConfig.apiKey || '').trim()) {
      setTestResult({ ok: false, error: '请先填写 API Key 后再测试连接' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: providerKey,
          baseUrl: aiConfig.baseUrl,
          apiKey: aiConfig.apiKey,
          model: aiConfig.model,
          proxyEnabled: Boolean(aiConfig.proxyEnabled),
          proxyProtocol: aiConfig.proxyProtocol || 'http',
          proxyHost: aiConfig.proxyHost || '',
          proxyPort: aiConfig.proxyPort || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setTestResult({
          ok: false,
          error: data.error || `连接失败 (HTTP ${res.status})`,
        });
      } else {
        setTestResult({
          ok: true,
          latencyMs: data.latencyMs,
          reply: data.reply || 'OK',
          model: data.model || aiConfig.model,
          viaProxy: data.viaProxy || null,
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        error: err?.message || '无法连接本地服务，请检查服务是否运行',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleGenerateCopy = async () => {
    setGenerateError('');
    setCopied(false);

    if (!String(aiConfig.apiKey || '').trim()) {
      setConfigOpen(true);
      setGenerateError('尚未配置 AI API Key，请先在上方「AI 模型配置」中填写并保存后再生成话术。');
      return;
    }

    setGenerating(true);
    try {
      const mskuContext = {
        msku,
        asin: raw.asin || '',
        parentAsin: raw.parent_asin || '',
        localSku: raw.local_sku || '',
        storeName: raw.store_name || '',
        marketplace: marketplaceCode,
        marketplaceName: raw.marketplace_name || mpMeta.name,
        currencySymbol: mpMeta.symbol,
        amazonUrl,
        brand: raw.brand || '',
        productName: raw.product_name || '',
        title: raw.title || '',
        priceUsd: basePrice > 0 ? basePrice : null,
        unitCostCny: raw.unit_cost_cny ?? null,
        onShelf: inv.on_shelf ?? 0,
        fbaFulfillable: inv.fba_fulfillable ?? 0,
        fbaInboundTotal: inv.fba_inbound_total ?? 0,
        currentDos: activeResult.currentDos ?? 0,
        totalFbaAndInboundDos: activeResult.totalFbaAndInboundDos ?? 0,
        next30Avg: activeResult.next30Avg ?? 0,
        vol30: raw.sales?.vol_30 ?? 0,
        firstStockoutDate: activeResult.firstStockoutDate || null,
        health: [activeResult.health?.key, activeResult.health?.label].filter(Boolean).join(' '),
        healthKey: activeResult.health?.key || '',
        healthLabel: activeResult.health?.label || '',
        activeDeals: activeDeals.map((d) => ({
          promotionId: d.promotionId,
          dealType: d.dealType || 'Deal',
          name: d.name || '',
          startDate: d.startDate || '',
          endDate: d.endDate || '',
          statusText: d.statusText || '',
        })),
      };

      const parsedPct = discountPct !== '' && !Number.isNaN(Number(discountPct)) ? Number(discountPct) : null;
      const parsedDealPrice = dealPrice !== '' && !Number.isNaN(Number(dealPrice)) ? Number(dealPrice) : null;

      const promotion = {
        targetSite,
        discountPct: parsedPct,
        discountPercent: parsedPct,
        dealPrice: parsedDealPrice,
        promoCode: promoCode.trim(),
        coupon: coupon.trim(),
        endDate: endDate.trim(),
        extraNotes: extraNotes.trim(),
      };

      const res = await fetch('/api/ai/generate-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiConfig: {
            ...aiConfig,
            provider: providerKey,
            defaultTargetSite: targetSite,
          },
          copyType,
          promotion,
          mskuContext,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `生成失败 (HTTP ${res.status})`);
      }

      const text = String(data.content || '').trim();
      setGeneratedCopy(text);

      const newEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        copyType,
        targetSite,
        content: text,
        model: data.model || aiConfig.model,
        provider: data.provider || providerKey,
        latencyMs: data.latencyMs || 0,
        createdAt: formatTimeHHMM(new Date()),
      };

      setHistoryByMsku((prev) => {
        const list = prev[msku] || [];
        return {
          ...prev,
          [msku]: [newEntry, ...list].slice(0, 3),
        };
      });
      setActiveHistoryIdByMsku((prev) => ({
        ...prev,
        [msku]: newEntry.id,
      }));
    } catch (err) {
      setGenerateError(err?.message || '话术生成失败，请检查模型配置或网络状态');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyText = async () => {
    if (!generatedCopy.trim()) return;
    let success = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(generatedCopy);
        success = true;
      }
    } catch {
      success = false;
    }
    if (!success) {
      try {
        const el = document.createElement('textarea');
        el.value = generatedCopy;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        success = document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        success = false;
      }
    }
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleEditCopy = (nextText) => {
    setGeneratedCopy(nextText);
    const activeId = activeHistoryIdByMsku[msku];
    if (!activeId) return;
    setHistoryByMsku((prev) => {
      const list = prev[msku];
      if (!list) return prev;
      return {
        ...prev,
        [msku]: list.map((item) =>
          item.id === activeId ? { ...item, content: nextText } : item
        ),
      };
    });
  };

  const handleSelectHistory = (entry) => {
    setActiveHistoryIdByMsku((prev) => ({ ...prev, [msku]: entry.id }));
    setGeneratedCopy(entry.content);
    setCopied(false);
  };

  const mskuHistory = historyByMsku[msku] || [];
  const activeHistoryId = activeHistoryIdByMsku[msku] || mskuHistory[0]?.id || null;
  const activeHistoryEntry = mskuHistory.find((item) => item.id === activeHistoryId) || null;

  const charCount = generatedCopy.length;
  const wordCount = generatedCopy.trim() ? generatedCopy.trim().split(/\s+/).length : 0;

  // Derived savings preview when dealPrice and basePrice are both valid
  const numericDealPrice = parseFloat(dealPrice);
  const savingsInfo =
    basePrice > 0 && !Number.isNaN(numericDealPrice) && numericDealPrice > 0 && numericDealPrice < basePrice
      ? {
          savedAmount: (basePrice - numericDealPrice).toFixed(2),
          offPct: Math.round((1 - numericDealPrice / basePrice) * 100),
        }
      : null;

  const healthColor = activeResult.health?.color || 'slate';
  const healthBadgeClass = HEALTH_BADGE_STYLES[healthColor] || HEALTH_BADGE_STYLES.slate;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
      {/* 1. Card Header */}
      <div className="px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-indigo-50/70 via-violet-50/40 to-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">AI 站外营销话术生成</h3>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-semibold border border-violet-200/80">
                适配 ClickDeal 等站外推广
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              自动关联当前 MSKU 的 Listing 标题、售价、库存水位与已报名秒杀，一键生成地道英文站外推广文案
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Status Pill */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              hasApiKey
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
            title={
              hasApiKey
                ? `当前已配置：${providerMeta.label} (${aiConfig.baseUrl})`
                : '点击右侧按钮配置 OpenAI 或 Google Gemini API Key'
            }
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                hasApiKey ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {hasApiKey
              ? `${providerMeta.shortName} · ${aiConfig.model || '未填模型'}`
              : '未配置 API Key'}
          </span>

          {aiConfig.proxyEnabled && String(aiConfig.proxyHost || '').trim() && String(aiConfig.proxyPort || '').trim() && (
            <span
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 font-mono"
              title="仅 AI 话术请求走此本地代理，领星 MCP 始终走国内直连"
            >
              <Globe className="w-3 h-3 shrink-0" />
              {(aiConfig.proxyProtocol || 'http').toUpperCase()} {aiConfig.proxyHost}:{aiConfig.proxyPort}
            </span>
          )}

          {/* Collapsible Config Toggle */}
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
              configOpen
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            AI 模型配置
            {configOpen ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* 2. Collapsible AI Model Configuration Section */}
      {configOpen && (
        <div className="px-5 py-4 bg-slate-50/90 border-b border-slate-200/80 space-y-3.5">
          {/* Protocol Toggle Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-700 mr-1">API 接口规范：</span>
              <button
                type="button"
                onClick={() => handleSwitchProvider('openai')}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                  providerKey === 'openai'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
                }`}
              >
                <span>{PROVIDER_PRESETS.openai.label}</span>
                <span
                  className={`text-[10px] font-normal hidden sm:inline ${
                    providerKey === 'openai' ? 'text-indigo-100' : 'text-slate-400'
                  }`}
                >
                  {PROVIDER_PRESETS.openai.subtitle}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchProvider('google')}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                  providerKey === 'google'
                    ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-violet-300 hover:bg-violet-50/40'
                }`}
              >
                <span>{PROVIDER_PRESETS.google.label}</span>
                <span
                  className={`text-[10px] font-normal hidden sm:inline ${
                    providerKey === 'google' ? 'text-violet-100' : 'text-slate-400'
                  }`}
                >
                  {PROVIDER_PRESETS.google.subtitle}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span>创意度:</span>
              <input
                type="number"
                min="0"
                max="1.5"
                step="0.1"
                value={aiConfig.temperature ?? 0.7}
                onChange={(e) => {
                  const num = parseFloat(e.target.value);
                  updateAiConfig({
                    temperature: Number.isNaN(num) ? 0.7 : Math.max(0, Math.min(1.5, num)),
                  });
                }}
                className="w-14 px-1.5 py-1 border border-slate-300 rounded-md bg-white text-center font-semibold text-slate-700 text-xs"
              />
            </div>
          </div>

          {/* Inputs Grid: Base URL, API Key, Model */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
            <label className="md:col-span-5 block">
              <span className="text-slate-600 font-medium">API 服务器地址 (Base URL)</span>
              <input
                type="url"
                value={aiConfig.baseUrl || ''}
                onChange={(e) => updateAiConfig({ baseUrl: e.target.value })}
                placeholder={providerMeta.baseUrlPlaceholder}
                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-400"
              />
              <span className="block text-[10px] text-slate-400 mt-1">
                {providerMeta.baseUrlHint}
              </span>
            </label>

            <label className="md:col-span-4 block">
              <span className="text-slate-600 font-medium">API Key</span>
              <div className="relative mt-1">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={aiConfig.apiKey || ''}
                  onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
                  placeholder={providerKey === 'google' ? 'AIzaSy... 或 AQ....' : 'sk-...'}
                  autoComplete="off"
                  className="w-full pl-2.5 pr-8 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-400"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  aria-label={showApiKey ? '隐藏 API Key' : '显示 API Key'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <span className="flex items-center gap-1 text-[10px] text-emerald-700 mt-1">
                <Lock className="w-3 h-3 shrink-0" />
                仅存于本地 data/user_config.json，不会上传 GitHub
              </span>
            </label>

            <label className="md:col-span-3 block">
              <span className="text-slate-600 font-medium">模型名称 (Model)</span>
              <input
                type="text"
                value={aiConfig.model || ''}
                onChange={(e) => updateAiConfig({ model: e.target.value })}
                placeholder={providerMeta.modelPlaceholder}
                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-400"
              />
              <div className="flex flex-wrap items-center gap-1 mt-1">
                {providerMeta.quickModels.map((mName) => (
                  <button
                    key={mName}
                    type="button"
                    onClick={() => updateAiConfig({ model: mName })}
                    className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer transition ${
                      aiConfig.model === mName
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-semibold'
                        : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-700'
                    }`}
                  >
                    {mName}
                  </button>
                ))}
              </div>
            </label>
          </div>

          {/* AI-Only Local Proxy Row (LingXing MCP remains direct) */}
          <div className="rounded-lg border border-slate-200/90 bg-white px-3 py-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(aiConfig.proxyEnabled)}
                  onChange={(e) =>
                    updateAiConfig({
                      proxyEnabled: e.target.checked,
                      proxyHost: aiConfig.proxyHost || '127.0.0.1',
                    })
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <Globe className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>启用 AI 专用本地代理</span>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                  领星 MCP 保持国内直连
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                <span>常用端口快填：</span>
                {[
                  { label: 'v2rayN (10808)', host: '127.0.0.1', port: '10808', proto: 'http' },
                  { label: 'Clash (7890)', host: '127.0.0.1', port: '7890', proto: 'http' },
                ].map((preset) => {
                  const active =
                    Boolean(aiConfig.proxyEnabled) &&
                    String(aiConfig.proxyHost || '').trim() === preset.host &&
                    String(aiConfig.proxyPort || '').trim() === preset.port;
                  return (
                    <button
                      key={preset.port}
                      type="button"
                      onClick={() =>
                        updateAiConfig({
                          proxyEnabled: true,
                          proxyProtocol: aiConfig.proxyProtocol || preset.proto,
                          proxyHost: preset.host,
                          proxyPort: preset.port,
                        })
                      }
                      className={`px-1.5 py-0.5 rounded border transition cursor-pointer ${
                        active
                          ? 'bg-sky-50 border-sky-300 text-sky-700 font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-sky-300 hover:text-sky-700'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs items-end">
              <label className="sm:col-span-3 block">
                <span className="text-slate-600 font-medium text-[11px]">代理协议</span>
                <select
                  value={aiConfig.proxyProtocol === 'socks5' ? 'socks5' : 'http'}
                  onChange={(e) => updateAiConfig({ proxyProtocol: e.target.value })}
                  disabled={!aiConfig.proxyEnabled}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/25 disabled:bg-slate-100 disabled:text-slate-400 cursor-pointer"
                >
                  <option value="http">HTTP 代理（通用 / 混合端口）</option>
                  <option value="socks5">SOCKS5 代理（纯 SOCKS 端口）</option>
                </select>
              </label>

              <label className="sm:col-span-4 block">
                <span className="text-slate-600 font-medium text-[11px]">本地代理 IP / 主机</span>
                <input
                  type="text"
                  value={aiConfig.proxyHost ?? '127.0.0.1'}
                  onChange={(e) => updateAiConfig({ proxyHost: e.target.value })}
                  disabled={!aiConfig.proxyEnabled}
                  placeholder="127.0.0.1"
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/25 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </label>

              <label className="sm:col-span-2 block">
                <span className="text-slate-600 font-medium text-[11px]">代理端口</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={aiConfig.proxyPort ?? ''}
                  onChange={(e) => updateAiConfig({ proxyPort: e.target.value.replace(/[^\d]/g, '').slice(0, 5) })}
                  disabled={!aiConfig.proxyEnabled}
                  placeholder="如 10808"
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/25 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </label>

              <div className="sm:col-span-3 text-[10px] text-slate-500 leading-relaxed pb-0.5">
                海外官方接口（OpenAI / Google）超时时开启此项；关闭则直连。仅影响 AI 请求，不影响领星 MCP。
              </div>
            </div>
          </div>

          {/* Test Connection Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
            <span className="text-[11px] text-slate-500">
              配置更改后将自动保存至本地，无需手动点击保存。
            </span>

            <div className="flex flex-wrap items-center gap-2.5">
              {testResult && (
                <div
                  className={`inline-flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border max-w-xl ${
                    testResult.ok
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {testResult.ok ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span className="break-words leading-snug">
                        连接成功 ({testResult.latencyMs}ms · {testResult.model}
                        {testResult.viaProxy ? ` · 经代理 ${testResult.viaProxy}` : ' · 直连'})
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span className="break-words leading-snug" title={testResult.error}>
                        {testResult.error}
                      </span>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 font-semibold text-xs transition cursor-pointer disabled:opacity-60"
              >
                {testing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    测试中...
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    测试连接
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace Body */}
      <div className="p-5 space-y-4">
        {/* 3. Auto-Bound MSKU Context Preview Strip */}
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
              <Package className="w-3.5 h-3.5 text-indigo-500" />
              当前绑定产品参数：
            </span>

            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono font-bold text-slate-800 text-[11px]">
              {msku}
            </span>

            {raw.asin && (
              <a
                href={amazonUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-mono font-semibold text-[11px] transition"
                title={`前往亚马逊前台查看 (${amazonUrl})`}
              >
                ASIN: {raw.asin}
                <ExternalLink className="w-3 h-3" />
              </a>
            )}

            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold text-[11px]">
              {marketplaceCode} {raw.marketplace_name || mpMeta.name} ·{' '}
              {basePrice > 0 ? `${mpMeta.symbol}${basePrice.toFixed(2)}` : '售价待同步'}
            </span>

            <span
              className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[11px] tabular-nums"
              title={`可售 ${inv.fba_fulfillable ?? 0} 件 · 含在途共 ${activeResult.totalFbaAndInboundDos} 天 · 未来30天预计日销 ${activeResult.next30Avg} 件`}
            >
              架上 {(inv.on_shelf ?? 0).toLocaleString()}件 · {activeResult.currentDos}天
            </span>

            {activeResult.health?.label && (
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${healthBadgeClass}`}
              >
                {activeResult.health.label}
              </span>
            )}

            {activeDeals.map((deal) => (
              <span
                key={deal.promotionId || `${deal.dealType}_${deal.startDate}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-pink-50 border border-pink-200 text-pink-700 font-semibold text-[11px]"
                title={deal.name || deal.description || ''}
              >
                <Flame className="w-3 h-3 text-pink-600 shrink-0" />
                已报名 {deal.dealType || 'Deal'} ({deal.startDate} ~ {deal.endDate})
              </span>
            ))}
          </div>

          {(raw.title || raw.product_name || raw.brand) && (
            <div className="flex items-center gap-2 text-[11px] text-slate-500 truncate">
              {raw.brand && (
                <span className="px-1.5 py-0.2 rounded bg-slate-200/70 text-slate-700 font-semibold shrink-0">
                  {raw.brand}
                </span>
              )}
              {raw.product_name && (
                <span className="text-slate-600 font-medium shrink-0">{raw.product_name}</span>
              )}
              {raw.title && (
                <span className="truncate text-slate-400" title={raw.title}>
                  · {raw.title}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 4. Copywriting Controls & One-Click Generate */}
        <div className="space-y-3">
          {/* Copy Type Pill Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setCopyType('daily')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    copyType === 'daily'
                      ? 'bg-white text-indigo-700 shadow-xs ring-1 ring-indigo-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  日常营销话术
                </button>
                <button
                  type="button"
                  onClick={() => setCopyType('deal')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    copyType === 'deal'
                      ? 'bg-white text-violet-700 shadow-xs ring-1 ring-violet-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5" />
                  Deal 营销话术
                </button>
              </div>

              <span className="text-[11px] text-slate-500">
                {copyType === 'daily'
                  ? '日常种草帖：自然地道英文，突出核心卖点与性价比转化'
                  : '促销 Deal 帖：直出 ClickDeal / 折扣站发帖结构，突出折后价差、折扣码与紧迫感'}
              </span>
            </div>
          </div>

          {/* Promotion Parameters Row */}
          {copyType === 'deal' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
              <label className="block">
                <span className="text-slate-600 font-medium">目标站外平台</span>
                <select
                  value={targetSite}
                  onChange={(e) => handleTargetSiteChange(e.target.value)}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/25 cursor-pointer"
                >
                  {TARGET_SITES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-slate-600 font-medium">折扣力度 (%)</span>
                <input
                  type="number"
                  min="1"
                  max="95"
                  step="1"
                  value={discountPct}
                  onChange={(e) => handleDiscountPctChange(e.target.value)}
                  placeholder="如 30"
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 font-medium flex items-center justify-between gap-1">
                  <span>折后价 ({mpMeta.symbol})</span>
                  {savingsInfo && (
                    <span className="text-[10px] font-semibold text-emerald-700">
                      省{mpMeta.symbol}{savingsInfo.savedAmount} ({savingsInfo.offPct}% OFF)
                    </span>
                  )}
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={dealPrice}
                  onChange={(e) => setDealPrice(e.target.value)}
                  placeholder={basePrice > 0 ? (basePrice * 0.7).toFixed(2) : '如 19.99'}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-indigo-700 font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 font-medium">折扣码 (Promo Code)</span>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="如 30OFFDEAL"
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 font-medium">Coupon / 叠加优惠</span>
                <input
                  type="text"
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value)}
                  placeholder="如 $5 Clip / 10% Coupon"
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 font-medium flex items-center justify-between gap-1">
                  <span>截止日期</span>
                  {primaryDeal?.endDate && endDate === primaryDeal.endDate && (
                    <span className="text-[10px] text-pink-600 font-semibold">已同步秒杀</span>
                  )}
                </span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="block">
                <span className="text-slate-600 font-medium">目标站外平台</span>
                <select
                  value={targetSite}
                  onChange={(e) => handleTargetSiteChange(e.target.value)}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/25 cursor-pointer"
                >
                  {TARGET_SITES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-slate-600 font-medium">Coupon / 页面优惠（可选）</span>
                <input
                  type="text"
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value)}
                  placeholder="如 $5 Clip Coupon（无则留空）"
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </label>

              <label className="block">
                <span className="text-slate-600 font-medium">折扣码（可选）</span>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="如有专属折扣码可填"
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </label>
            </div>
          )}

          {/* Extra Notes + Generate Button Row */}
          <div className="flex flex-col md:flex-row items-stretch md:items-end gap-3">
            <label className="flex-1 block text-xs">
              <span className="text-slate-600 font-medium">补充卖点 / 特殊要求（可选）</span>
              <input
                type="text"
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
                placeholder="例如：强调低噪音电机、可拆洗不锈钢杯、适合送礼/居家咖啡场景、附带简洁 Emoji..."
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-400"
              />
            </label>

            <button
              type="button"
              onClick={handleGenerateCopy}
              disabled={generating}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition cursor-pointer shrink-0 whitespace-nowrap h-[34px]"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  正在生成站外话术...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  一键生成站外营销话术
                </>
              )}
            </button>
          </div>
        </div>

        {/* Error Alert */}
        {generateError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{generateError}</span>
            </div>
            {!configOpen && !hasApiKey && (
              <button
                type="button"
                onClick={() => setConfigOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-700 font-semibold hover:bg-red-100/60 cursor-pointer"
              >
                展开 AI 配置
              </button>
            )}
          </div>
        )}

        {/* 5. Generated Copy Output Box */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden">
          <div className="px-3.5 py-2 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-700">
                生成结果（支持微调后直接粘贴至 {targetSite}）
              </span>

              {/* Mini History Switcher (last 3 generations for this MSKU) */}
              {mskuHistory.length > 0 && (
                <div className="inline-flex items-center gap-1 ml-1">
                  <Clock className="w-3 h-3 text-slate-400" />
                  {mskuHistory.map((entry, idx) => {
                    const isSelected = entry.id === activeHistoryId;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleSelectHistory(entry)}
                        title={`${entry.copyType === 'deal' ? 'Deal 话术' : '日常话术'} · ${entry.targetSite} · ${entry.createdAt} (${entry.model})`}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                            : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-700'
                        }`}
                      >
                        #{idx + 1} {entry.copyType === 'deal' ? 'Deal' : '日常'} {entry.createdAt}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeHistoryEntry && (
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {activeHistoryEntry.model}
                  {activeHistoryEntry.latencyMs > 0
                    ? ` · ${(activeHistoryEntry.latencyMs / 1000).toFixed(1)}s`
                    : ''}
                </span>
              )}

              <span className="text-[11px] text-slate-500 tabular-nums px-2 py-0.5 rounded bg-slate-100">
                {charCount} 字符 · {wordCount} 词
              </span>

              <button
                type="button"
                onClick={handleGenerateCopy}
                disabled={generating}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                重新生成
              </button>

              <button
                type="button"
                onClick={handleCopyText}
                disabled={!generatedCopy.trim()}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  copied
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    已复制 ✓
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    一键复制话术
                  </>
                )}
              </button>
            </div>
          </div>

          <textarea
            value={generatedCopy}
            onChange={(e) => handleEditCopy(e.target.value)}
            rows={8}
            placeholder={
              copyType === 'deal'
                ? '点击上方「一键生成站外营销话术」后，这里将输出可直接粘贴至 ClickDeal / Slickdeals / Facebook 折扣群的完整英文 Deal 推广帖（含折后价、折扣码、亚马逊商品链接与核心卖点），支持手动二次编辑。'
                : '点击上方「一键生成站外营销话术」后，这里将输出地道自然的英文日常推广种草文案（含核心卖点与亚马逊商品链接），支持手动二次编辑。'
            }
            className="w-full min-h-[200px] p-4 bg-white text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-500/20 resize-y select-text"
          />
        </div>
      </div>
    </div>
  );
}
