import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Table2,
  LineChart,
  Ship,
  ShoppingCart,
  Sliders,
  CheckCircle2,
  Loader2,
  Database,
  Store,
  UserCheck,
  Globe,
  RefreshCw,
  AlertCircle,
  X,
} from 'lucide-react';
import { runInventoryEngine, runCrossSiteCompanyEngine } from './engine/inventoryEngine';
import DashboardTab from './components/DashboardTab';
import InventoryTableTab from './components/InventoryTableTab';
import SimulationTab from './components/SimulationTab';
import ShipmentPlanTab from './components/ShipmentPlanTab';
import PurchasePlanTab from './components/PurchasePlanTab';
import SettingsTab from './components/SettingsTab';

const DEFAULT_MARKETPLACES = [
  { code: 'US', mid: 1, name: '美国' },
  { code: 'CA', mid: 2, name: '加拿大' },
  { code: 'UK', mid: 4, name: '英国' },
  { code: 'DE', mid: 5, name: '德国' },
  { code: 'FR', mid: 6, name: '法国' },
  { code: 'IT', mid: 7, name: '意大利' },
  { code: 'ES', mid: 8, name: '西班牙' },
  { code: 'NL', mid: 15, name: '荷兰' },
  { code: 'PL', mid: 19, name: '波兰' },
  { code: 'SE', mid: 18, name: '瑞典' },
];

const TABS = [
  { id: 'dashboard', label: '库存健康看板', icon: LayoutDashboard },
  { id: 'inventory', label: 'MSKU库存与销量', icon: Table2 },
  { id: 'simulation', label: '180天逐日推演', icon: LineChart },
  { id: 'shipments', label: '5仓海运发货计划', icon: Ship },
  { id: 'purchase', label: '工厂采购下单计划', icon: ShoppingCart },
  { id: 'settings', label: '参数与活动日历', icon: Sliders },
];

export default function App() {
  const [snapshot, setSnapshot] = useState(null);
  const [allSnapshots, setAllSnapshots] = useState([]);
  const [config, setConfig] = useState(null);
  const [principals, setPrincipals] = useState([]);
  const [marketplaces, setMarketplaces] = useState(DEFAULT_MARKETPLACES);
  const [cachedKeys, setCachedKeys] = useState([]);
  const [selectedPrincipalUid, setSelectedPrincipalUid] = useState(0);
  const [selectedSite, setSelectedSite] = useState('US');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mcpHint, setMcpHint] = useState('');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedStore, setSelectedStore] = useState('ALL');
  const [selectedMsku, setSelectedMsku] = useState(null);
  const [saveState, setSaveState] = useState('saved');
  const [syncing, setSyncing] = useState(false);
  const [syncStepText, setSyncStepText] = useState('');
  const [syncPercent, setSyncPercent] = useState(0);
  const [toast, setToast] = useState(null);

  const saveTimerRef = useRef(null);
  const pollTimerRef = useRef(null);

  const refreshAllSnapshots = async () => {
    try {
      const res = await fetch('/api/snapshots/all');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.snapshots)) {
          setAllSnapshots(data.snapshots);
        }
      }
    } catch {}
  };

  useEffect(() => {
    async function load() {
      try {
        const [snapRes, cfgRes, prinRes, allSnapRes] = await Promise.all([
          fetch('/api/snapshot'),
          fetch('/api/config'),
          fetch('/api/principals'),
          fetch('/api/snapshots/all'),
        ]);
        if (!cfgRes.ok) {
          throw new Error('无法读取本地配置接口，请确认本地服务已启动');
        }
        const cfgData = await cfgRes.json();
        setConfig(cfgData);

        if (allSnapRes.ok) {
          try {
            const allData = await allSnapRes.json();
            if (Array.isArray(allData.snapshots)) {
              setAllSnapshots(allData.snapshots);
            }
          } catch {}
        }

        let loadedPrincipals = [];
        if (prinRes.ok) {
          const pData = await prinRes.json();
          loadedPrincipals = pData.principals || [];
          setPrincipals(loadedPrincipals);
          if (pData.marketplaces?.length > 0) setMarketplaces(pData.marketplaces);
          setCachedKeys(pData.cachedKeys || []);
        } else {
          try {
            const errBody = await prinRes.json();
            if (errBody?.error) setMcpHint(errBody.error);
          } catch {}
        }

        if (snapRes.ok) {
          const snapData = await snapRes.json();
          setSnapshot(snapData);
          if (snapData.meta?.principal_uid) {
            setSelectedPrincipalUid(snapData.meta.principal_uid);
          }
          if (snapData.meta?.marketplace) {
            setSelectedSite(String(snapData.meta.marketplace).toUpperCase());
          }
          if (snapData.mskus?.length > 0) {
            setSelectedMsku(snapData.mskus[0].msku);
          }
        } else if (loadedPrincipals.length > 0) {
          // Fresh clone with MCP ready but no snapshot yet
          setSelectedPrincipalUid(loadedPrincipals[0].uid);
        }
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((cur) => (cur?.text === text ? null : cur));
    }, 5500);
  };

  const getSiteName = (code) => {
    return marketplaces.find((m) => m.code === code)?.name || code;
  };

  const triggerLiveSync = async (uidToSync, siteToSync, realnameToSync) => {
    if (syncing) return;
    const uid = Number(uidToSync || selectedPrincipalUid);
    const site = String(siteToSync || selectedSite || 'US').toUpperCase();
    const matched = principals.find((p) => p.uid === uid);
    const realname = realnameToSync || matched?.realname || snapshot?.meta?.principal_name || '';
    const siteName = getSiteName(site);

    setSyncing(true);
    setSyncStepText(`正在通过领星 MCP 获取「${realname || uid} · ${siteName}站」最新数据...`);
    setSyncPercent(8);

    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    pollTimerRef.current = setInterval(async () => {
      try {
        const sRes = await fetch('/api/sync/status');
        if (sRes.ok) {
          const st = await sRes.json();
          if (st.step) setSyncStepText(st.step);
          if (typeof st.percent === 'number' && st.percent > 0) setSyncPercent(st.percent);
        }
      } catch {}
    }, 700);

    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, realname, site }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '领星 MCP 同步失败');
      }
      setSnapshot(data.snapshot);
      setSelectedPrincipalUid(data.snapshot.meta.principal_uid);
      setSelectedSite(String(data.snapshot.meta.marketplace || site).toUpperCase());
      setSelectedStore('ALL');
      if (data.principals && data.principals.length > 0) {
        setPrincipals(data.principals);
      }
      if (data.cachedKeys) {
        setCachedKeys(data.cachedKeys);
      }
      refreshAllSnapshots();
      if (data.snapshot.mskus?.length > 0) {
        setSelectedMsku(data.snapshot.mskus[0].msku);
      } else {
        setSelectedMsku(null);
      }
      const dealCount = data.snapshot.meta.synced_deals_count ?? (data.snapshot.synced_deals || []).filter((d) => !d.isCanceled).length;
      showToast(
        'success',
        `已通过领星 MCP 同步「${data.snapshot.meta.principal_name} · ${data.snapshot.meta.marketplace_name || siteName}站」最新数据：${data.snapshot.meta.msku_count} 个 FBA MSKU、${dealCount} 场已报名秒杀（${data.snapshot.meta.synced_at}）`
      );
    } catch (e) {
      showToast('error', `获取最新数据失败：${e.message}`);
    } finally {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      setSyncing(false);
      setSyncStepText('');
      setSyncPercent(0);
    }
  };

  const switchPrincipalOrSite = async (nextUid, nextSite) => {
    const uid = Number(nextUid);
    const site = String(nextSite || 'US').toUpperCase();
    const matched = principals.find((p) => p.uid === uid);
    setSelectedPrincipalUid(uid);
    setSelectedSite(site);

    try {
      const res = await fetch(`/api/snapshot?uid=${uid}&site=${site}`);
      if (res.ok) {
        const snapData = await res.json();
        setSnapshot(snapData);
        setSelectedStore('ALL');
        setSelectedMsku(snapData.mskus?.[0]?.msku || null);
        showToast(
          'success',
          `已切换至「${snapData.meta.principal_name} · ${getSiteName(site)}站」（本地缓存 ${snapData.meta.synced_at}，可点右上角刷新实时数据）`
        );
        return;
      }
      await triggerLiveSync(uid, site, matched?.realname || '');
    } catch {
      await triggerLiveSync(uid, site, matched?.realname || '');
    }
  };

  const handlePrincipalChange = (nextUidStr) => {
    const nextUid = Number(nextUidStr);
    if (!nextUid || nextUid === selectedPrincipalUid) return;
    switchPrincipalOrSite(nextUid, selectedSite);
  };

  const handleSiteChange = (nextSiteCode) => {
    const code = String(nextSiteCode).toUpperCase();
    if (!code || code === selectedSite) return;
    switchPrincipalOrSite(selectedPrincipalUid, code);
  };

  const persistConfig = (nextConfig) => {
    setConfig(nextConfig);
    setSaveState('saving');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextConfig),
        });
        if (!res.ok) throw new Error('保存失败');
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    }, 350);
  };

  const scopedSnapshot = useMemo(() => {
    if (!snapshot) return null;
    if (selectedStore === 'ALL') return snapshot;
    const mskus = snapshot.mskus.filter((m) => m.store_name === selectedStore);
    const allowedSkuSet = new Set(mskus.map((m) => m.local_sku));
    const local_skus = snapshot.local_skus
      .filter((s) => allowedSkuSet.has(s.local_sku))
      .map((s) => ({
        ...s,
        mskus: s.mskus.filter((mk) => mskus.some((m) => m.msku === mk)),
      }));
    return { ...snapshot, mskus, local_skus };
  }, [snapshot, selectedStore]);

  const companyPortfolio = useMemo(() => {
    if (!config) return null;
    const mergedList = [...allSnapshots];
    if (snapshot && snapshot.meta) {
      const curKey = `${snapshot.meta.principal_uid}_${String(snapshot.meta.marketplace || 'US').toUpperCase()}`;
      const idx = mergedList.findIndex(
        (s) => `${s.meta?.principal_uid}_${String(s.meta?.marketplace || 'US').toUpperCase()}` === curKey
      );
      if (idx >= 0) mergedList[idx] = snapshot;
      else if ((snapshot.mskus || []).length > 0) mergedList.push(snapshot);
    }
    return runCrossSiteCompanyEngine(
      mergedList,
      config,
      snapshot?.meta?.principal_uid || selectedPrincipalUid,
      snapshot?.meta?.principal_name || '',
      snapshot?.meta?.marketplace || selectedSite
    );
  }, [allSnapshots, snapshot, config, selectedPrincipalUid, selectedSite]);

  const engineResult = useMemo(() => {
    if (!scopedSnapshot || !config) return null;
    return runInventoryEngine(scopedSnapshot, config, companyPortfolio?.peerMapBySku || null);
  }, [scopedSnapshot, config, companyPortfolio]);

  const handleUpdateGlobalConfig = (patch) => {
    persistConfig({
      ...config,
      global: { ...(config.global || {}), ...patch },
    });
  };

  const handleUpdateMskuOverride = (msku, patch) => {
    const prev = config.mskuOverrides?.[msku] || {};
    const merged = { ...prev, ...patch };
    Object.keys(merged).forEach((k) => {
      if (merged[k] === undefined) delete merged[k];
    });
    const nextOverrides = { ...(config.mskuOverrides || {}) };
    if (Object.keys(merged).length === 0) {
      delete nextOverrides[msku];
    } else {
      nextOverrides[msku] = merged;
    }
    persistConfig({ ...config, mskuOverrides: nextOverrides });
  };

  const handleUpdateSkuOverride = (localSku, patch) => {
    const prev = config.skuOverrides?.[localSku] || {};
    const merged = { ...prev, ...patch };
    persistConfig({
      ...config,
      skuOverrides: { ...(config.skuOverrides || {}), [localSku]: merged },
    });
  };

  const handleUpdateShipmentDraft = (batchKey, draftObj) => {
    const nextDrafts = { ...(config.shipmentDrafts || {}) };
    if (!draftObj) {
      delete nextDrafts[batchKey];
    } else {
      nextDrafts[batchKey] = draftObj;
    }
    persistConfig({ ...config, shipmentDrafts: nextDrafts });
  };

  const handleUpdatePurchaseDraft = (localSku, draftObj) => {
    const nextDrafts = { ...(config.purchaseDrafts || {}) };
    if (!draftObj) {
      delete nextDrafts[localSku];
    } else {
      nextDrafts[localSku] = draftObj;
    }
    persistConfig({ ...config, purchaseDrafts: nextDrafts });
  };

  const handleResetDefaults = async () => {
    if (!window.confirm('确认将所有全局参数、淡旺季系数、单品覆写及草稿恢复为默认配置？')) return;
    try {
      const res = await fetch('/api/config/reset', { method: 'POST' });
      const data = await res.json();
      if (data.config) {
        setConfig(data.config);
        setSaveState('saved');
      }
    } catch {
      setSaveState('error');
    }
  };

  const handleSelectMskuForSim = (msku) => {
    setSelectedMsku(msku);
    setActiveTab('simulation');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
        正在加载领星供应链实时数据与推演引擎...
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md text-center space-y-2">
          <div className="text-red-600 font-bold">加载失败</div>
          <div className="text-sm text-slate-600">{error}</div>
        </div>
      </div>
    );
  }

  // First-time / Fresh-clone onboarding screen when no local snapshot exists yet
  if (!snapshot || !engineResult) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-7 max-w-lg w-full space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold">
              SC
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">亚马逊供应链与库存管理工作台</h1>
              <p className="text-xs text-slate-500">首次启动 · 请选择负责人与站点拉取领星实时数据</p>
            </div>
          </div>

          {mcpHint && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 space-y-1">
              <div className="font-semibold">尚未检测到领星 MCP 配置</div>
              <div>{mcpHint}</div>
            </div>
          )}

          {principals.length > 0 && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="block">
                <span className="text-slate-600 font-medium">选择 Listing 负责人</span>
                <select
                  value={selectedPrincipalUid}
                  onChange={(e) => setSelectedPrincipalUid(Number(e.target.value))}
                  className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {principals.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.realname}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600 font-medium">选择站点</span>
                <select
                  value={selectedSite}
                  onChange={(e) => setSelectedSite(e.target.value)}
                  className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {marketplaces.map((mp) => (
                    <option key={mp.code} value={mp.code}>
                      {mp.name} ({mp.code})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {syncing && (
            <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-3 text-xs text-indigo-800 space-y-2">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>{syncStepText || '正在连接领星 MCP...'}</span>
              </div>
              <div className="w-full h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                <div style={{ width: `${syncPercent}%` }} className="h-full bg-indigo-600 transition-all" />
              </div>
            </div>
          )}

          {toast && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-700">
              {toast.text}
            </div>
          )}

          <button
            onClick={() => triggerLiveSync(selectedPrincipalUid, selectedSite)}
            disabled={syncing || principals.length === 0}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? `正在同步 (${syncPercent}%)` : '立即通过领星 MCP 获取最新数据'}
          </button>
        </div>
      </div>
    );
  }

  const principalOptions =
    principals.length > 0
      ? principals
      : [{ uid: snapshot.meta.principal_uid, realname: snapshot.meta.principal_name }];

  const activeSiteName = getSiteName(selectedSite);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Sticky Enterprise Header */}
      <header className="sticky top-0 z-40 bg-slate-900 text-white shadow-sm">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-500 flex items-center justify-center font-bold text-sm shrink-0">
              SC
            </div>
            <h1 className="text-sm sm:text-base font-bold tracking-tight truncate hidden md:block">
              亚马逊供应链与库存管理工作台
            </h1>

            {/* Principal Single-Select Dropdown */}
            <div
              className="flex items-center gap-1.5 bg-indigo-500/20 border border-indigo-400/40 rounded-lg px-2 py-1 text-xs shrink-0"
              title="切换 Listing 负责人（若本地无缓存将自动通过领星 MCP 实时拉取）"
            >
              <UserCheck className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
              <span className="text-indigo-200 hidden sm:inline">负责人:</span>
              <select
                aria-label="选择负责人"
                value={selectedPrincipalUid}
                disabled={syncing}
                onChange={(e) => handlePrincipalChange(e.target.value)}
                className="bg-transparent text-white font-semibold text-xs focus:outline-none cursor-pointer disabled:opacity-60 max-w-[105px]"
              >
                {principalOptions.map((p) => {
                  const isCached = cachedKeys.includes(`${p.uid}_${selectedSite}`);
                  return (
                    <option key={p.uid} value={p.uid} className="text-slate-900">
                      {p.realname}
                      {isCached ? ' ●' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Country / Marketplace Single-Select Dropdown */}
            <div
              className="flex items-center gap-1.5 bg-sky-500/20 border border-sky-400/40 rounded-lg px-2 py-1 text-xs shrink-0"
              title="切换亚马逊站点/国家（支持美国、加拿大、英国及欧洲主要国家）"
            >
              <Globe className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="text-sky-200 hidden sm:inline">站点:</span>
              <select
                aria-label="选择站点"
                value={selectedSite}
                disabled={syncing}
                onChange={(e) => handleSiteChange(e.target.value)}
                className="bg-transparent text-white font-semibold text-xs focus:outline-none cursor-pointer disabled:opacity-60"
              >
                {marketplaces.map((mp) => {
                  const isCached = cachedKeys.includes(`${selectedPrincipalUid}_${mp.code}`);
                  return (
                    <option key={mp.code} value={mp.code} className="text-slate-900">
                      {mp.name} ({mp.code}){isCached ? ' ●' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs shrink-0">
            {/* Store Filter */}
            <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5">
              <Store className="w-3.5 h-3.5 text-slate-400" />
              <select
                aria-label="筛选店铺"
                value={selectedStore}
                onChange={(e) => setSelectedStore(e.target.value)}
                className="bg-transparent text-slate-100 text-xs focus:outline-none cursor-pointer max-w-[135px]"
              >
                <option value="ALL" className="text-slate-900">
                  全部店铺 ({snapshot.meta.msku_count} MSKU)
                </option>
                {snapshot.meta.stores.map((st) => (
                  <option key={st} value={st} className="text-slate-900">
                    {st}
                  </option>
                ))}
              </select>
            </div>

            {/* Snapshot Timestamp */}
            <div
              className="hidden xl:flex items-center gap-1.5 text-slate-300 bg-slate-800/70 px-2.5 py-1.5 rounded-lg"
              title={`数据来源: ${snapshot.meta.source}`}
            >
              <Database className="w-3.5 h-3.5 text-sky-400" />
              <span>更新于 {snapshot.meta.synced_at.slice(5, 16)}</span>
            </div>

            {/* Disk Auto-Save Indicator */}
            <div className="hidden lg:flex items-center gap-1 text-[11px] px-2 py-1.5 rounded-lg bg-slate-800/90">
              {saveState === 'saving' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  <span className="text-amber-300">保存中</span>
                </>
              ) : saveState === 'error' ? (
                <span className="text-red-400">存盘异常</span>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">已存盘</span>
                </>
              )}
            </div>

            {/* Live MCP Refresh Button (Top-Right) */}
            <button
              onClick={() => triggerLiveSync(selectedPrincipalUid, selectedSite)}
              disabled={syncing}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs transition shadow-xs cursor-pointer ${
                syncing
                  ? 'bg-indigo-500/70 text-indigo-100 cursor-wait'
                  : 'bg-indigo-500 hover:bg-indigo-400 text-white'
              }`}
              title={`直接调用领星 MCP 拉取当前负责人（${activeSiteName}站）的最新数据`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? `同步中 ${syncPercent}%` : '获取最新数据'}</span>
            </button>
          </div>
        </div>

        {/* Live Sync Progress Bar */}
        {syncing && (
          <div className="bg-indigo-950/95 border-t border-indigo-800/60 px-4 sm:px-6 py-2">
            <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2 text-indigo-200">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                <span>{syncStepText || '正在从领星 MCP 拉取最新数据...'}</span>
              </div>
              <div className="w-48 h-1.5 bg-indigo-900 rounded-full overflow-hidden">
                <div
                  style={{ width: `${syncPercent}%` }}
                  className="h-full bg-sky-400 transition-all duration-300"
                />
              </div>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="bg-white border-b border-slate-200 text-slate-700">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto">
            {TABS.map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.id;
              let badge = null;
              if (t.id === 'shipments' && engineResult.summary.urgentShipments14dCount > 0) {
                badge = (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
                    {engineResult.summary.urgentShipments14dCount}
                  </span>
                );
              } else if (t.id === 'purchase' && engineResult.summary.urgentPoCount > 0) {
                badge = (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                    {engineResult.summary.urgentPoCount}
                  </span>
                );
              } else if (t.id === 'inventory' && engineResult.summary.criticalCount > 0) {
                badge = (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                    {engineResult.summary.criticalCount}
                  </span>
                );
              }

              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`flex items-center gap-1.5 px-2.5 lg:px-3.5 py-2.5 text-xs font-medium border-b-2 transition whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'border-indigo-600 text-indigo-700 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {t.label}
                  {badge}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 pt-3">
          <div
            className={`rounded-lg border px-3.5 py-2 text-xs flex items-center justify-between gap-3 shadow-xs ${
              toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span className="font-medium">{toast.text}</span>
            </div>
            <button
              onClick={() => setToast(null)}
              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-4">
        {snapshot.mskus.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
            <div className="text-sm font-bold text-slate-800">
              负责人「{snapshot.meta.principal_name}」在「{activeSiteName}站」名下暂无 FBA 在售/有库存/有销量的 MSKU
            </div>
            <div className="text-xs text-slate-500">
              请在上方切换其他「负责人」或「站点」，或点击右上角「获取最新数据」重新同步。
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardTab
                engineResult={engineResult}
                config={config}
                onSelectMskuForSim={handleSelectMskuForSim}
                onNavigate={setActiveTab}
                onApplyStockoutFix={(msku, suggested) =>
                  handleUpdateMskuOverride(msku, { manualDailySales: suggested })
                }
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryTableTab
                engineResult={engineResult}
                config={config}
                onUpdateMskuOverride={handleUpdateMskuOverride}
                onSelectMskuForSim={handleSelectMskuForSim}
              />
            )}

            {activeTab === 'simulation' && (
              <SimulationTab
                engineResult={engineResult}
                snapshot={snapshot}
                config={config}
                selectedMsku={selectedMsku}
                onSelectMsku={setSelectedMsku}
                onUpdateMskuOverride={handleUpdateMskuOverride}
                onChangeConfig={persistConfig}
              />
            )}

            {activeTab === 'shipments' && (
              <ShipmentPlanTab
                engineResult={engineResult}
                config={config}
                onUpdateShipmentDraft={handleUpdateShipmentDraft}
                onSelectMskuForSim={handleSelectMskuForSim}
              />
            )}

            {activeTab === 'purchase' && (
              <PurchasePlanTab
                engineResult={engineResult}
                companyPortfolio={companyPortfolio}
                snapshot={snapshot}
                config={config}
                onUpdateSkuOverride={handleUpdateSkuOverride}
                onUpdatePurchaseDraft={handleUpdatePurchaseDraft}
                onUpdateGlobalConfig={handleUpdateGlobalConfig}
                onSelectMskuForSim={handleSelectMskuForSim}
                onSwitchPrincipalOrSite={switchPrincipalOrSite}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsTab
                config={config}
                snapshot={snapshot}
                onChangeConfig={persistConfig}
                onResetDefaults={handleResetDefaults}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
