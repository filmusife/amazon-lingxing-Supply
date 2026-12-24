import React, { useMemo, useState } from 'react';
import {
  Sliders,
  Ship,
  CalendarHeart,
  Sparkles,
  Plus,
  Trash2,
  RotateCcw,
  Search,
  X,
  Check,
  ListChecks,
  Edit3,
} from 'lucide-react';

const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

export default function SettingsTab({
  config,
  snapshot,
  onChangeConfig,
  onResetDefaults,
}) {
  const g = config.global;
  const [newEvt, setNewEvt] = useState({
    name: '',
    type: '秒杀',
    startDate: '2027-01-15',
    endDate: '2027-01-21',
    scopeType: 'all',
    selectedMskus: [],
    selectedStores: [],
    mode: 'multiplier',
    multiplier: 1.6,
    extraDailyUnits: 0,
    note: '',
  });

  // Modal state for MSKU Multi-Select Picker (supports both new event & editing an existing event)
  const [pickerTarget, setPickerTarget] = useState(null); // null | { mode: 'new' } | { mode: 'edit', eventId: string }
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerSelected, setPickerSelected] = useState([]);

  const availableMskus = useMemo(() => {
    return [...(snapshot?.mskus || [])].sort(
      (a, b) => (b.sales?.vol_30 || 0) - (a.sales?.vol_30 || 0)
    );
  }, [snapshot]);

  const filteredPickerMskus = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return availableMskus;
    return availableMskus.filter((m) => {
      const hay = `${m.msku} ${m.local_sku} ${m.product_name} ${m.store_name} ${m.asin}`.toLowerCase();
      return hay.includes(q);
    });
  }, [availableMskus, pickerSearch]);

  const openMskuPicker = (target, initialValues) => {
    setPickerTarget(target);
    setPickerSelected(Array.from(new Set(initialValues || [])));
    setPickerSearch('');
  };

  const togglePickerItem = (msku) => {
    setPickerSelected((prev) =>
      prev.includes(msku) ? prev.filter((x) => x !== msku) : [...prev, msku]
    );
  };

  const confirmPicker = () => {
    if (!pickerTarget) return;
    if (pickerTarget.mode === 'new') {
      setNewEvt((prev) => ({ ...prev, selectedMskus: pickerSelected }));
    } else if (pickerTarget.mode === 'edit') {
      const nextEvents = config.events.map((e) =>
        e.id === pickerTarget.eventId ? { ...e, scopeValues: pickerSelected } : e
      );
      onChangeConfig({ ...config, events: nextEvents });
    }
    setPickerTarget(null);
  };

  const updateGlobal = (patch) => {
    onChangeConfig({
      ...config,
      global: { ...config.global, ...patch },
    });
  };

  const updateWeights = (key, val) => {
    onChangeConfig({
      ...config,
      global: {
        ...config.global,
        weights: { ...config.global.weights, [key]: Number(val) || 0 },
      },
    });
  };

  const updateSeasonality = (monthIdx, val) => {
    onChangeConfig({
      ...config,
      seasonality: {
        ...config.seasonality,
        [String(monthIdx)]: Math.max(0.2, Math.min(3.5, Number(val) || 1)),
      },
    });
  };

  const updateChannelWh = (channelId, whIdx, patch) => {
    const nextChannels = config.channels.map((ch) => {
      if (ch.id !== channelId) return ch;
      const nextWhs = ch.warehouses.map((w, i) => (i === whIdx ? { ...w, ...patch } : w));
      return { ...ch, warehouses: nextWhs };
    });
    onChangeConfig({ ...config, channels: nextChannels });
  };

  const toggleEvent = (id) => {
    const nextEvents = config.events.map((e) =>
      e.id === id ? { ...e, enabled: !e.enabled } : e
    );
    onChangeConfig({ ...config, events: nextEvents });
  };

  const deleteEvent = (id) => {
    onChangeConfig({
      ...config,
      events: config.events.filter((e) => e.id !== id),
    });
  };

  const updateSyncedDealOverride = (promotionId, patch) => {
    const prev = config.syncedDealOverrides?.[promotionId] || {};
    onChangeConfig({
      ...config,
      syncedDealOverrides: {
        ...(config.syncedDealOverrides || {}),
        [promotionId]: { ...prev, ...patch },
      },
    });
  };

  const syncedDeals = snapshot?.synced_deals || [];
  const activeSyncedCount = syncedDeals.filter((d) => !d.isCanceled).length;
  const canceledSyncedCount = syncedDeals.filter((d) => d.isCanceled).length;

  const toggleStoreSelection = (st) => {
    setNewEvt((prev) => ({
      ...prev,
      selectedStores: prev.selectedStores.includes(st)
        ? prev.selectedStores.filter((x) => x !== st)
        : [...prev.selectedStores, st],
    }));
  };

  const addEvent = (e) => {
    e.preventDefault();
    if (!newEvt.name.trim()) return;
    let scopeValues = [];
    if (newEvt.scopeType === 'mskus') {
      scopeValues = newEvt.selectedMskus;
      if (scopeValues.length === 0) {
        window.alert('请先点击选择至少 1 个指定 MSKU！');
        return;
      }
    } else if (newEvt.scopeType === 'stores') {
      scopeValues = newEvt.selectedStores;
      if (scopeValues.length === 0) {
        window.alert('请至少勾选 1 个店铺！');
        return;
      }
    }

    const created = {
      id: `evt_${Date.now()}`,
      name: newEvt.name.trim(),
      type: newEvt.type,
      startDate: newEvt.startDate,
      endDate: newEvt.endDate,
      scopeType: newEvt.scopeType,
      scopeValues,
      mode: newEvt.mode,
      multiplier: Number(newEvt.multiplier) || 1.5,
      extraDailyUnits: Number(newEvt.extraDailyUnits) || 0,
      enabled: true,
      note: newEvt.note.trim(),
    };
    onChangeConfig({ ...config, events: [...config.events, created] });
    setNewEvt({
      ...newEvt,
      name: '',
      selectedMskus: [],
      selectedStores: [],
      note: '',
    });
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Global Core Policy Parameters */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">核心库存目标与预测参数（修改即刻实时生效并存盘）</h3>
          </div>
          <button
            onClick={onResetDefaults}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            恢复默认配置
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
          {/* Target DOS Band */}
          <div className="bg-slate-50 rounded-lg p-3.5 space-y-3 border border-slate-200/80">
            <div className="font-semibold text-slate-800">架上库存目标安全带（天）</div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-slate-500">良性下限（补货线）</span>
                <input
                  type="number"
                  min="10"
                  max="90"
                  value={g.targetDosMin}
                  onChange={(e) => updateGlobal({ targetDosMin: Number(e.target.value) || 30 })}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">良性上限（控幅天花板）</span>
                <input
                  type="number"
                  min="15"
                  max="120"
                  value={g.targetDosMax}
                  onChange={(e) => updateGlobal({ targetDosMax: Number(e.target.value) || 45 })}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">高危断货红线</span>
                <input
                  type="number"
                  min="3"
                  max="30"
                  value={g.criticalDos}
                  onChange={(e) => updateGlobal({ criticalDos: Number(e.target.value) || 15 })}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">积压预警线</span>
                <input
                  type="number"
                  min="45"
                  max="180"
                  value={g.overstockDos}
                  onChange={(e) => updateGlobal({ overstockDos: Number(e.target.value) || 60 })}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </label>
            </div>
          </div>

          {/* Cadence & Factory Defaults */}
          <div className="bg-slate-50 rounded-lg p-3.5 space-y-3 border border-slate-200/80">
            <div className="font-semibold text-slate-800">发货批次与采购下单默认约束</div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-slate-500">海运发货合并节奏</span>
                <select
                  value={g.shipmentCadenceDays}
                  onChange={(e) => updateGlobal({ shipmentCadenceDays: Number(e.target.value) })}
                  className="mt-1 w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                >
                  <option value={7}>每 7 天一班</option>
                  <option value={14}>每 14 天一班（推荐）</option>
                  <option value={21}>每 21 天一班</option>
                  <option value={30}>每 30 天一班</option>
                </select>
              </label>
              <label className="block">
                <span className="text-slate-500">单次采购覆盖天数</span>
                <input
                  type="number"
                  min="15"
                  max="120"
                  value={g.purchaseCoverDays}
                  onChange={(e) => updateGlobal({ purchaseCoverDays: Number(e.target.value) || 45 })}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">默认工厂交期（天）</span>
                <input
                  type="number"
                  min="5"
                  max="90"
                  value={g.defaultFactoryLeadDays}
                  onChange={(e) => updateGlobal({ defaultFactoryLeadDays: Number(e.target.value) || 30 })}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">默认起订量 (MOQ)</span>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={g.defaultMoq}
                  onChange={(e) => updateGlobal({ defaultMoq: Number(e.target.value) || 300 })}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </label>
            </div>
          </div>

          {/* Velocity Weights & Supply Pool */}
          <div className="bg-slate-50 rounded-lg p-3.5 space-y-3 border border-slate-200/80">
            <div className="font-semibold text-slate-800">日销加权权重 & 供给池设置</div>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-slate-500">近7天权重</span>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={g.weights.d7}
                  onChange={(e) => updateWeights('d7', e.target.value)}
                  className="mt-1 w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">近14天权重</span>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={g.weights.d14}
                  onChange={(e) => updateWeights('d14', e.target.value)}
                  className="mt-1 w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                />
              </label>
              <label className="block">
                <span className="text-slate-500">近30天权重</span>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={g.weights.d30}
                  onChange={(e) => updateWeights('d30', e.target.value)}
                  className="mt-1 w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                />
              </label>
            </div>
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={g.deseasonalizeBaseline}
                  onChange={(e) => updateGlobal({ deseasonalizeBaseline: e.target.checked })}
                  className="rounded accent-indigo-600"
                />
                <span className="text-slate-700">自动当月去季节化（避免旺季基数重复乘旺季系数）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={g.includeOverseaInShippable}
                  onChange={(e) => updateGlobal({ includeOverseaInShippable: e.target.checked })}
                  className="rounded accent-indigo-600"
                />
                <span className="text-slate-700">采购扣减时计入海外仓可用库存</span>
              </label>
              <label className="block pt-1">
                <span className="text-slate-500">跨运营/跨站采购在制归属口径</span>
                <select
                  value={g.poOwnershipMode || 'own'}
                  onChange={(e) => updateGlobal({ poOwnershipMode: e.target.value })}
                  className="mt-1 w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-medium text-slate-800"
                >
                  <option value="own">各自独立用自己的货（推荐：仅计本人+公共单，他人单可按需借用）</option>
                  <option value="company">全司共享在制（统一扣减全司同一本地SKU在制单）</option>
                </select>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={g.includeUnattributedPo !== false}
                  onChange={(e) => updateGlobal({ includeUnattributedPo: e.target.checked })}
                  className="rounded accent-indigo-600"
                />
                <span className="text-slate-700">将「未标注提报人」的公共采购单计入可用在制</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: 12-Month Seasonality Curve Editor */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <CalendarHeart className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">12 个月淡旺季销量系数（1.00 = 全年平季基准）</h3>
          </div>
          <span className="text-xs text-slate-500">
            小家电默认 Q4(11-12月)与 7月 Prime Day 为旺季，Q1(1-2月) 为淡季，可直接调整
          </span>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2.5">
          {MONTHS.map((label, idx) => {
            const mKey = String(idx + 1);
            const val = Number(config.seasonality[mKey]) || 1;
            const barH = Math.min(100, Math.round((val / 1.6) * 100));
            return (
              <div
                key={mKey}
                className="rounded-lg border border-slate-200 bg-slate-50 p-2 flex flex-col items-center"
              >
                <span className="text-[11px] font-semibold text-slate-700">{label}</span>
                <div className="h-16 w-6 bg-slate-200/70 rounded-sm mt-1.5 flex items-end overflow-hidden">
                  <div
                    style={{ height: `${barH}%` }}
                    className={`w-full transition-all ${
                      val >= 1.15 ? 'bg-rose-500' : val <= 0.88 ? 'bg-sky-400' : 'bg-indigo-500'
                    }`}
                  />
                </div>
                <input
                  type="number"
                  step="0.05"
                  min="0.3"
                  max="3.0"
                  value={val}
                  onChange={(e) => updateSeasonality(idx + 1, e.target.value)}
                  className="mt-2 w-full text-center text-xs font-semibold border border-slate-300 rounded py-0.5 bg-white tabular-nums"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Staggered 5-Warehouse, Single-Warehouse & Air Channel Templates */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Ship className="w-4 h-4 text-indigo-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                货运头程渠道模板（5仓错峰 / 单仓锁仓 / 空派 · 配比与头程上架天数均可自定义）
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                修改各仓头程到达天数后，将同步实时重算「未来 180 天建议发货排期」与「领星已发在途货件预计上架日」
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">全局默认渠道:</span>
            <select
              value={g.defaultChannelId}
              onChange={(e) => updateGlobal({ defaultChannelId: e.target.value })}
              className="border border-slate-300 rounded-lg px-2.5 py-1 bg-white font-medium text-indigo-700"
            >
              {config.channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {config.channels.map((ch) => {
            const ratioSum = Math.round(ch.warehouses.reduce((s, w) => s + w.ratio * 100, 0));
            return (
              <div key={ch.id} className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/70">
                <div className="flex items-center justify-between mb-1">
                  <div className="font-bold text-xs text-slate-900">{ch.name}</div>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                      ratioSum === 100 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    配比和 {ratioSum}%
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mb-3">{ch.description}</div>
                <div className="space-y-2">
                  {ch.warehouses.map((w, idx) => (
                    <div key={w.code} className="grid grid-cols-12 gap-1.5 items-center text-xs">
                      <span className="col-span-5 text-slate-700 font-medium truncate" title={w.name}>
                        {w.name}
                      </span>
                      <div className="col-span-3 flex items-center gap-0.5">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={Math.round(w.ratio * 100)}
                          onChange={(e) =>
                            updateChannelWh(ch.id, idx, { ratio: (Number(e.target.value) || 0) / 100 })
                          }
                          className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-center tabular-nums"
                        />
                        <span className="text-[10px] text-slate-400">%</span>
                      </div>
                      <div className="col-span-4 flex items-center gap-0.5">
                        <input
                          type="number"
                          min="5"
                          max="90"
                          value={w.transitDays}
                          onChange={(e) =>
                            updateChannelWh(ch.id, idx, { transitDays: Math.max(1, Number(e.target.value) || 30) })
                          }
                          className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white text-center font-semibold text-indigo-700 tabular-nums"
                        />
                        <span className="text-[10px] text-slate-400">天</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 4A: Amazon Scheduled Deals Synced Live from LingXing MCP */}
      <div className="bg-white rounded-xl border border-indigo-200 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              亚马逊已报名秒杀活动（领星 MCP 实时同步 · 可独立设倍率）
            </h3>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
              有效 {activeSyncedCount} 场{canceledSyncedCount > 0 ? ` · 已取消 ${canceledSyncedCount} 场` : ''}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            每次点右上角「获取最新数据」自动刷新；若活动被取消/撤回会自动剔除，未取消活动保留你设定的倍率
          </span>
        </div>

        {syncedDeals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-indigo-200 bg-indigo-50/30 p-4 text-xs text-slate-600">
            {snapshot?.synced_deals === undefined
              ? '当前快照尚未包含已报名秒杀数据，请点击右上角「获取最新数据」自动从领星 MCP 拉取。'
              : `当前负责人（${snapshot?.meta?.principal_name}）在领星中暂无进行中或未开始的亚马逊已报名秒杀活动。`}
          </div>
        ) : (
          <div className="space-y-2">
            {syncedDeals.map((deal) => {
              const ov = config.syncedDealOverrides?.[deal.promotionId] || {};
              const isEnabled = !deal.isCanceled && (ov.enabled !== undefined ? Boolean(ov.enabled) : true);
              const mode = ov.mode || 'multiplier';
              const multiplier =
                ov.multiplier !== undefined ? ov.multiplier : deal.defaultMultiplier || 1.5;
              const extraDailyUnits = ov.extraDailyUnits !== undefined ? ov.extraDailyUnits : 0;

              return (
                <div
                  key={deal.promotionId}
                  className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                    deal.isCanceled
                      ? 'border-slate-200 bg-slate-100/80 opacity-65'
                      : isEnabled
                      ? 'border-indigo-200 bg-indigo-50/35'
                      : 'border-slate-200 bg-slate-50 opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      disabled={deal.isCanceled}
                      checked={isEnabled}
                      onChange={(e) =>
                        updateSyncedDealOverride(deal.promotionId, { enabled: e.target.checked })
                      }
                      className="w-4 h-4 mt-0.5 rounded accent-indigo-600 cursor-pointer disabled:cursor-not-allowed"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`font-bold ${
                            deal.isCanceled ? 'line-through text-slate-500' : 'text-slate-900'
                          }`}
                        >
                          {deal.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-semibold">
                          {deal.dealType}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            deal.isCanceled
                              ? 'bg-red-100 text-red-700'
                              : deal.status === 1
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-sky-100 text-sky-700'
                          }`}
                        >
                          {deal.isCanceled ? `${deal.statusText} (不计入推演)` : deal.statusText}
                          {deal.originStatus ? ` · ${deal.originStatus}` : ''}
                        </span>
                        <span className="text-slate-700 font-semibold">
                          {deal.startDate} ~ {deal.endDate}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <span className="text-[11px] text-slate-500 mr-1">涉及 MSKU:</span>
                        {(deal.mskus || []).map((mk) => (
                          <span
                            key={mk}
                            className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-medium"
                          >
                            {mk}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Per-Deal Multiplier / Extra Daily Units Control */}
                  {!deal.isCanceled && (
                    <div className="flex items-center gap-1.5 bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 shrink-0">
                      <select
                        value={mode}
                        onChange={(e) =>
                          updateSyncedDealOverride(deal.promotionId, { mode: e.target.value })
                        }
                        className="text-[11px] text-slate-700 bg-transparent focus:outline-none cursor-pointer"
                      >
                        <option value="multiplier">日销倍率</option>
                        <option value="extra">日增件数</option>
                      </select>
                      {mode === 'multiplier' ? (
                        <div className="flex items-center gap-1">
                          <span className="text-indigo-600 font-bold">×</span>
                          <input
                            type="number"
                            step="0.1"
                            min="1"
                            max="10"
                            value={multiplier}
                            onChange={(e) =>
                              updateSyncedDealOverride(deal.promotionId, {
                                multiplier: Math.max(0.5, Number(e.target.value) || 1),
                              })
                            }
                            className="w-14 px-1.5 py-0.5 border border-slate-300 rounded text-center font-bold text-indigo-700 tabular-nums"
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-indigo-600 font-bold">+</span>
                          <input
                            type="number"
                            step="5"
                            min="0"
                            value={extraDailyUnits}
                            onChange={(e) =>
                              updateSyncedDealOverride(deal.promotionId, {
                                extraDailyUnits: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-16 px-1.5 py-0.5 border border-slate-300 rounded text-center font-bold text-indigo-700 tabular-nums"
                          />
                          <span className="text-[10px] text-slate-400">件/天</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 4B: Custom Forecast Promotions & Big Events Calendar */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-pink-600" />
            <h3 className="text-sm font-bold text-slate-900">
              自定义预测秒杀 / 大促计划（运营预计 · 不受领星同步覆盖）
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            用于提前预估尚未报名的秒杀、Prime Day / 春促 / 站外放量等备货需求
          </span>
        </div>

        {/* Existing Events List */}
        <div className="space-y-2 mb-5">
          {config.events.map((evt) => (
            <div
              key={evt.id}
              className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                evt.enabled ? 'border-pink-200 bg-pink-50/40' : 'border-slate-200 bg-slate-50 opacity-70'
              }`}
            >
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={evt.enabled}
                  onChange={() => toggleEvent(evt.id)}
                  className="w-4 h-4 rounded accent-pink-600 cursor-pointer"
                />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900">{evt.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-pink-100 text-pink-700 text-[10px] font-semibold">
                      {evt.type}
                    </span>
                    <span className="text-slate-600 font-medium">
                      {evt.startDate} ~ {evt.endDate}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>
                      作用范围:{' '}
                      {evt.scopeType === 'all'
                        ? '全量 MSKU'
                        : `${evt.scopeType === 'stores' ? '指定店铺' : `指定 MSKU (${(evt.scopeValues || []).length}个)`}: ${(evt.scopeValues || []).join(', ')}`}
                    </span>
                    {evt.scopeType === 'mskus' && (
                      <button
                        type="button"
                        onClick={() => openMskuPicker({ mode: 'edit', eventId: evt.id }, evt.scopeValues || [])}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-pink-200 text-pink-700 hover:bg-pink-50 text-[10px] font-medium cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" /> 修改MSKU
                      </button>
                    )}
                    <span>·</span>
                    <span>
                      增量规则:{' '}
                      <strong className="text-pink-700">
                        {evt.mode === 'extra'
                          ? `每日额外 +${evt.extraDailyUnits} 件`
                          : `日销倍率 ×${evt.multiplier}`}
                      </strong>
                    </span>
                    {evt.note ? <span>· {evt.note}</span> : null}
                  </div>
                </div>
              </div>
              <button
                onClick={() => deleteEvent(evt.id)}
                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                title="删除活动"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Add New Event Form */}
        <form
          onSubmit={addEvent}
          className="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-4 space-y-3 text-xs"
        >
          <div className="font-semibold text-slate-800 flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-indigo-600" />
            新增秒杀 / 大促备货计划
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <input
              type="text"
              required
              placeholder="活动名称（如 1月核心爆款7DD）"
              value={newEvt.name}
              onChange={(e) => setNewEvt({ ...newEvt, name: e.target.value })}
              className="lg:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
            <select
              value={newEvt.type}
              onChange={(e) => setNewEvt({ ...newEvt, type: e.target.value })}
              className="px-2 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="秒杀">秒杀 (LD/7DD/BD)</option>
              <option value="大促">平台大促 (PD/黑五)</option>
              <option value="站外推广">站外放量/红人</option>
            </select>
            <input
              type="date"
              value={newEvt.startDate}
              onChange={(e) => setNewEvt({ ...newEvt, startDate: e.target.value })}
              className="px-2 py-1.5 border border-slate-300 rounded bg-white"
            />
            <input
              type="date"
              value={newEvt.endDate}
              onChange={(e) => setNewEvt({ ...newEvt, endDate: e.target.value })}
              className="px-2 py-1.5 border border-slate-300 rounded bg-white"
            />
            <select
              value={newEvt.mode}
              onChange={(e) => setNewEvt({ ...newEvt, mode: e.target.value })}
              className="px-2 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="multiplier">按倍率放大 (×倍)</option>
              <option value="extra">每日额外件数 (+件)</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-start">
            <select
              aria-label="活动作用范围"
              value={newEvt.scopeType}
              onChange={(e) => setNewEvt({ ...newEvt, scopeType: e.target.value })}
              className="px-2 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="all">全部 MSKU</option>
              <option value="stores">按店铺筛选</option>
              <option value="mskus">指定 MSKU 列表</option>
            </select>

            {/* Scope Selector Area: Interactive Popup for MSKUs / Pill Checkboxes for Stores */}
            <div className="lg:col-span-2">
              {newEvt.scopeType === 'all' && (
                <div className="px-2.5 py-1.5 border border-slate-200 rounded bg-slate-100 text-slate-400">
                  对当前负责人名下全部 {availableMskus.length} 个 MSKU 生效
                </div>
              )}

              {newEvt.scopeType === 'stores' && (
                <div className="px-2 py-1 border border-slate-300 rounded bg-white flex flex-wrap gap-1.5 min-h-[32px] items-center">
                  {(snapshot?.meta?.stores || []).length === 0 ? (
                    <span className="text-slate-400">暂无店铺</span>
                  ) : (
                    (snapshot?.meta?.stores || []).map((st) => {
                      const active = newEvt.selectedStores.includes(st);
                      return (
                        <button
                          type="button"
                          key={st}
                          onClick={() => toggleStoreSelection(st)}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer transition ${
                            active
                              ? 'bg-pink-600 text-white border-pink-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {st}
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {newEvt.scopeType === 'mskus' && (
                <button
                  type="button"
                  onClick={() => openMskuPicker({ mode: 'new' }, newEvt.selectedMskus)}
                  className="w-full text-left px-2.5 py-1.5 border border-pink-300 hover:border-pink-500 rounded bg-white flex items-center justify-between gap-2 cursor-pointer transition min-h-[32px]"
                >
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    {newEvt.selectedMskus.length === 0 ? (
                      <span className="text-pink-600 font-medium flex items-center gap-1.5">
                        <ListChecks className="w-3.5 h-3.5 shrink-0" />
                        点击弹出「{snapshot?.meta?.principal_name}」的 SKU/MSKU 多选列表...
                      </span>
                    ) : (
                      <>
                        {newEvt.selectedMskus.slice(0, 3).map((mk) => (
                          <span
                            key={mk}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-pink-100 text-pink-800 text-[11px] font-semibold"
                          >
                            {mk}
                          </span>
                        ))}
                        {newEvt.selectedMskus.length > 3 && (
                          <span className="text-[11px] text-pink-700 font-semibold">
                            +{newEvt.selectedMskus.length - 3} 个
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-pink-50 text-pink-700 font-semibold">
                    已选 {newEvt.selectedMskus.length}
                  </span>
                </button>
              )}
            </div>

            {newEvt.mode === 'multiplier' ? (
              <input
                type="number"
                step="0.1"
                min="1"
                max="10"
                value={newEvt.multiplier}
                onChange={(e) => setNewEvt({ ...newEvt, multiplier: e.target.value })}
                placeholder="倍率如 1.8"
                className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            ) : (
              <input
                type="number"
                step="10"
                min="1"
                value={newEvt.extraDailyUnits}
                onChange={(e) => setNewEvt({ ...newEvt, extraDailyUnits: e.target.value })}
                placeholder="每日额外件数"
                className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            )}
            <input
              type="text"
              placeholder="备注（可选）"
              value={newEvt.note}
              onChange={(e) => setNewEvt({ ...newEvt, note: e.target.value })}
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 text-white font-semibold cursor-pointer"
            >
              添加到活动日历
            </button>
          </div>
        </form>
      </div>

      {/* Interactive MSKU Multi-Select Modal */}
      {pickerTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setPickerTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-pink-600" />
                  选择参与活动的 MSKU / SKU（多选）
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  负责人：{snapshot?.meta?.principal_name} · {snapshot?.meta?.marketplace_name || snapshot?.meta?.marketplace}站（按近 30 天销量从高到低排序，共 {availableMskus.length} 个）
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search & Quick Actions */}
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  autoFocus
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="快速搜索 MSKU / 本地SKU / 品名 / 店铺 / ASIN..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/30 focus:border-pink-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    setPickerSelected(availableMskus.slice(0, 5).map((m) => m.msku))
                  }
                  className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                >
                  选前5爆款
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPickerSelected(availableMskus.slice(0, 10).map((m) => m.msku))
                  }
                  className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                >
                  选前10爆款
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = new Set(pickerSelected);
                    filteredPickerMskus.forEach((m) => next.add(m.msku));
                    setPickerSelected(Array.from(next));
                  }}
                  className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                >
                  全选当前
                </button>
                <button
                  type="button"
                  onClick={() => setPickerSelected([])}
                  className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:bg-red-50 hover:text-red-600 text-slate-600 font-medium cursor-pointer"
                >
                  清空
                </button>
              </div>
            </div>

            {/* Scrollable MSKU Checklist */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-3 py-1">
              {filteredPickerMskus.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  没有匹配的 MSKU
                </div>
              ) : (
                filteredPickerMskus.map((m) => {
                  const checked = pickerSelected.includes(m.msku);
                  return (
                    <div
                      key={m.msku}
                      onClick={() => togglePickerItem(m.msku)}
                      className={`flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg cursor-pointer transition ${
                        checked ? 'bg-pink-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-pink-600 border-pink-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </div>
                        {m.image_url ? (
                          <img
                            src={m.image_url}
                            alt=""
                            className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0 bg-slate-50"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded bg-slate-100 border border-slate-200 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {m.msku}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                              {m.store_name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {m.local_sku} · {m.product_name || m.asin}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 text-[11px] tabular-nums">
                        <div className="font-semibold text-slate-800">
                          30天销 {(m.sales?.vol_30 || 0).toLocaleString()}
                        </div>
                        <div className="text-slate-400">
                          架上 {(m.inventory?.on_shelf || 0).toLocaleString()} 件
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="text-xs text-slate-600">
                已选择 <strong className="text-pink-700 text-sm">{pickerSelected.length}</strong> 个 MSKU
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerTarget(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={confirmPicker}
                  className="px-4 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-xs font-semibold cursor-pointer"
                >
                  确认选择 ({pickerSelected.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
