import React, { useMemo, useState } from 'react';
import {
  Ship,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Sparkles,
  RotateCcw,
  PackageCheck,
  ArrowRightLeft,
  Factory,
  Clock,
  Pin,
  PinOff,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { simulateListingReplacement } from '../engine/inventoryEngine';
import OffsiteMarketingCard from './OffsiteMarketingCard';

export default function SimulationTab({
  engineResult,
  snapshot,
  config,
  selectedMsku,
  onSelectMsku,
  onUpdateMskuOverride,
  onChangeConfig,
}) {
  const [metricMode, setMetricMode] = useState('dos'); // 'dos' | 'units'
  const [replacementMode, setReplacementMode] = useState(false);
  const [activeDayIdx, setActiveDayIdx] = useState(0); // Persistent inspected day (never clears on mouse leave!)
  const [isPinned, setIsPinned] = useState(false);
  const [copiedDay, setCopiedDay] = useState(false);

  // Listing replacement handover parameters (local What-If controls)
  const [repOverlapDays, setRepOverlapDays] = useState(5);
  const [repAlignMode, setRepAlignMode] = useState('first'); // 'first' | 'weighted' | 'full'
  const [repVelocityPct, setRepVelocityPct] = useState(100);
  const [repChannelId, setRepChannelId] = useState('');
  const [repFactoryLead, setRepFactoryLead] = useState('');

  const mskuList = engineResult.mskuResults;
  const activeResult =
    engineResult.mskuResultMap[selectedMsku] || mskuList[0];

  if (!activeResult) {
    return <div className="p-8 text-center text-slate-400">暂无 MSKU 数据</div>;
  }

  const g = config.global;
  const ov = config.mskuOverrides?.[activeResult.msku] || {};
  const skuOv = config.skuOverrides?.[activeResult.raw.local_sku] || {};
  const defaultFactoryLead = Number(skuOv.factoryLeadDays || g.defaultFactoryLeadDays || 30);

  const repResult = useMemo(() => {
    if (!replacementMode) return null;
    return simulateListingReplacement(activeResult, config, {
      overlapBufferDays: repOverlapDays,
      alignMode: repAlignMode,
      newVelocityRatio: repVelocityPct / 100,
      channelId: repChannelId || activeResult.channelId,
      factoryLeadDays: repFactoryLead === '' ? defaultFactoryLead : Number(repFactoryLead),
    });
  }, [
    replacementMode,
    activeResult,
    config,
    repOverlapDays,
    repAlignMode,
    repVelocityPct,
    repChannelId,
    repFactoryLead,
    defaultFactoryLead,
  ]);

  const series = replacementMode && repResult ? repResult.series : activeResult.dailySeries;

  // SVG Chart dimensions
  const W = 920;
  const H = 340;
  const padL = 52;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const { maxY, maxArrival } = useMemo(() => {
    let mY = metricMode === 'dos' ? 90 : 500;
    let mA = 100;
    for (const pt of series) {
      if (replacementMode && repResult) {
        const v1 = metricMode === 'dos' ? pt.combinedDos : pt.combinedShelf;
        const v2 = metricMode === 'dos' ? pt.oldDos : pt.oldShelf;
        const v3 = metricMode === 'dos' ? pt.newDos : pt.newShelf;
        if (v1 > mY) mY = v1;
        if (v2 > mY) mY = v2;
        if (v3 > mY) mY = v3;
        const arr = pt.oldInboundQty + pt.newInboundQty;
        if (arr > mA) mA = arr;
      } else {
        const v1 = metricMode === 'dos' ? pt.dosWithPlan : pt.shelfWithPlan;
        const v2 = metricMode === 'dos' ? pt.dosNoAction : pt.shelfNoAction;
        if (v1 > mY) mY = v1;
        if (v2 > mY) mY = v2;
        const arr = pt.existingInboundQty + pt.plannedInboundQty;
        if (arr > mA) mA = arr;
      }
    }
    if (metricMode === 'dos') {
      mY = Math.min(180, Math.ceil(mY / 15) * 15);
    } else {
      mY = Math.ceil((mY * 1.1) / 100) * 100;
    }
    return { maxY: Math.max(10, mY), maxArrival: Math.max(1, mA) };
  }, [series, metricMode, replacementMode, repResult]);

  const xOf = (idx) => padL + (idx / Math.max(1, series.length - 1)) * plotW;
  const yOf = (val) => {
    const clamped = Math.max(0, Math.min(maxY, val));
    return padT + plotH - (clamped / maxY) * plotH;
  };

  // Normal mode paths
  const pathWithPlan = useMemo(() => {
    if (replacementMode) return '';
    return series
      .map((pt, i) => {
        const val = metricMode === 'dos' ? pt.dosWithPlan : pt.shelfWithPlan;
        return `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(val).toFixed(1)}`;
      })
      .join(' ');
  }, [series, metricMode, maxY, replacementMode]);

  const pathNoAction = useMemo(() => {
    if (replacementMode) return '';
    return series
      .map((pt, i) => {
        const val = metricMode === 'dos' ? pt.dosNoAction : pt.shelfNoAction;
        return `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(val).toFixed(1)}`;
      })
      .join(' ');
  }, [series, metricMode, maxY, replacementMode]);

  // Replacement mode paths: Old listing (depleting), New listing (ramping/taking over), Combined total
  const repPaths = useMemo(() => {
    if (!replacementMode || !repResult) return { oldP: '', newP: '', combP: '' };
    const oldP = series
      .map((pt, i) => {
        const val = metricMode === 'dos' ? pt.oldDos : pt.oldShelf;
        return `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(val).toFixed(1)}`;
      })
      .join(' ');
    const newP = series
      .map((pt, i) => {
        const val = metricMode === 'dos' ? pt.newDos : pt.newShelf;
        return `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(val).toFixed(1)}`;
      })
      .join(' ');
    const combP = series
      .map((pt, i) => {
        const val = metricMode === 'dos' ? pt.combinedDos : pt.combinedShelf;
        return `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(val).toFixed(1)}`;
      })
      .join(' ');
    return { oldP, newP, combP };
  }, [series, metricMode, maxY, replacementMode, repResult]);

  // Month tick marks (skip ticks too close to the previous one, e.g. 11-30 vs 12-01)
  const monthTicks = useMemo(() => {
    const ticks = [];
    let prevM = -1;
    let lastTickIdx = -99;
    series.forEach((pt, idx) => {
      if (pt.month !== prevM) {
        if (idx - lastTickIdx >= 14) {
          ticks.push({ idx, label: `${pt.date.slice(0, 7)}` });
          lastTickIdx = idx;
        }
        prevM = pt.month;
      }
    });
    return ticks;
  }, [series]);

  const safeDayIdx = Math.max(0, Math.min(series.length - 1, activeDayIdx));
  const inspected = series[safeDayIdx] || null;

  // Dynamic arrival label synced with whichever freight channel template is currently active
  const activeChannel = replacementMode && repResult ? repResult.channel : activeResult.channel;
  const activeWhs = activeChannel?.warehouses || [];
  const activeWhCount = activeWhs.length;
  const activeMinT = replacementMode && repResult ? repResult.minTransit : activeResult.minTransit;
  const activeMaxT = replacementMode && repResult ? repResult.maxTransit : activeResult.maxTransit;
  const dynamicArrivalLabel =
    activeWhCount === 1
      ? `单仓直发到仓 (${activeMinT}天)`
      : activeChannel?.id === 'air_express'
      ? `空派直发${activeWhCount}仓到仓 (${activeMinT}~${activeMaxT}天)`
      : activeChannel?.id === 'ocean_fast_5wh'
      ? `美森快船${activeWhCount}仓到仓 (${activeMinT}~${activeMaxT}天)`
      : `${(activeChannel?.name || '海运').split('·')[0]}${activeWhCount}仓错峰到仓 (${activeMinT}~${activeMaxT}天)`;

  const inTransitShipments =
    activeResult.inTransitShipments || activeResult.raw.in_transit_shipments || [];

  const pb = activeResult.poBreakdown;
  const localReadyQty =
    (activeResult.raw.inventory.local_valid || 0) + (activeResult.raw.inventory.local_qc || 0);
  const poInTransitQty = pb ? pb.poEffectiveInTransit : (activeResult.raw.inventory.purchase_in_transit || 0);
  const poOwnQty = pb ? pb.poOwnQty : poInTransitQty;
  const poOtherQty = pb ? pb.poOtherQty : 0;
  const poBorrowedQty = pb ? pb.poBorrowedQty : 0;
  const poCompanyTotalQty = pb ? pb.poCompanyTotal : (activeResult.raw.inventory.purchase_in_transit || 0);
  const poPlanQty = pb ? pb.poEffectivePlan : (activeResult.raw.inventory.purchase_plan || 0);
  const overseaAndAwdQty =
    (activeResult.raw.inventory.oversea_valid || 0) + (activeResult.raw.inventory.awd_valid || 0);
  const openPoCount = (activeResult.raw.open_purchase_orders || []).length;

  const renderSourceSplitTags = (split) => {
    if (!split) return null;
    const ownPoUsed = split.fromOwnPo !== undefined ? split.fromOwnPo : split.fromPo;
    const borrowedPoUsed = split.fromBorrowedPo || 0;
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        {split.fromLocal > 0 && (
          <span
            className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold"
            title="优先消耗当前国内本地仓现货"
          >
            本地仓 {split.fromLocal.toLocaleString()}
          </span>
        )}
        {split.fromOversea > 0 && (
          <span
            className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold"
            title="使用现有海外仓 / AWD 可用库存"
          >
            海外仓 {split.fromOversea.toLocaleString()}
          </span>
        )}
        {ownPoUsed > 0 && (
          <span
            className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold"
            title={
              split.fromPoNotYetArrived > 0
                ? `消耗本人/公共在制采购单（部分预计晚于本批发货日到货，请留意交期）`
                : '消耗本人/公共工厂在制采购单（预计发运前可到货）'
            }
          >
            本人在制 {ownPoUsed.toLocaleString()}
            {split.fromPoNotYetArrived > 0 && borrowedPoUsed === 0 ? '·待到' : ''}
          </span>
        )}
        {borrowedPoUsed > 0 && (
          <span
            className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200 text-[10px] font-semibold"
            title="本部分消耗已勾选借用/共享的他人采购在制"
          >
            借用他人在制 {borrowedPoUsed.toLocaleString()}
          </span>
        )}
        {split.fromNewOrder > 0 && (
          <span
            className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold"
            title="本地仓与可用在制PO已耗尽，本部分需新下工厂采购计划"
          >
            新下计划 {split.fromNewOrder.toLocaleString()}
          </span>
        )}
      </span>
    );
  };

  const handleStepDay = (delta) => {
    setActiveDayIdx((cur) => Math.max(0, Math.min(series.length - 1, cur + delta)));
    setIsPinned(true);
  };

  const handleCopyDetail = async () => {
    if (!inspected) return;
    let lines = [];
    if (replacementMode) {
      lines = [
        `[${activeResult.msku} · 换新链接推演] 日期: ${inspected.date}`,
        `老链接架上: ${inspected.oldShelf.toLocaleString()}件 (${inspected.oldDos}天) | 新链接架上: ${inspected.newShelf.toLocaleString()}件 (${inspected.newDos}天) | 合计: ${inspected.combinedShelf.toLocaleString()}件 (${inspected.combinedDos}天)`,
      ];
      if (inspected.newArrivalDetails?.length > 0) {
        lines.push(
          '当日新链接到仓: ' +
            inspected.newArrivalDetails
              .map((ad) => `${ad.type === 'new_first' ? '首批' : '滚动'}[${ad.region}] +${ad.qty}件`)
              .join('；')
        );
      }
    } else {
      lines = [
        `[${activeResult.msku}] 日期: ${inspected.date}`,
        `预测日销: ${inspected.demand}件 (季节×${inspected.seasonMult}${inspected.eventMult !== 1 ? `, 活动×${inspected.eventMult}` : ''})`,
        `按计划架上: ${inspected.shelfWithPlan.toLocaleString()}件 (${inspected.dosWithPlan}天) | 不发新货: ${inspected.shelfNoAction.toLocaleString()}件 (${inspected.dosNoAction}天)`,
      ];
      if (inspected.arrivalDetails?.length > 0) {
        lines.push(
          '当日到仓明细: ' +
            inspected.arrivalDetails
              .map((ad) => `${ad.type === 'existing' ? '在途' : '计划'}[${ad.region}] +${ad.qty}件`)
              .join('；')
        );
      }
      if (inspected.events?.length > 0) {
        lines.push('当日活动: ' + inspected.events.map((e) => e.name).join(' / '));
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedDay(true);
      setTimeout(() => setCopiedDay(false), 1800);
    } catch {}
  };

  return (
    <div className="space-y-5">
      {/* Top MSKU Picker + Quick Parameter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {activeResult.raw.image_url && (
            <img
              src={activeResult.raw.image_url}
              alt=""
              className="w-11 h-11 rounded-lg object-cover border border-slate-200"
            />
          )}
          <div>
            <div className="flex items-center gap-2">
              <select
                value={activeResult.msku}
                onChange={(e) => onSelectMsku(e.target.value)}
                className="text-sm font-bold text-slate-900 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white max-w-[340px]"
              >
                {mskuList.map((m) => (
                  <option key={m.msku} value={m.msku}>
                    {m.msku} ({m.raw.store_name}) · 30d销{m.raw.sales.vol_30} · DOS {m.currentDos}天
                  </option>
                ))}
              </select>
              <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                本地SKU: {activeResult.raw.local_sku}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {activeResult.raw.product_name} · ASIN: {activeResult.raw.asin} · 采购单价 ¥{activeResult.raw.unit_cost_cny} · 箱规 {activeResult.boxPcs}件/箱
            </div>
          </div>
        </div>

        {/* Inline What-If Controls */}
        <div className="flex flex-wrap items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">预期日销:</span>
            <input
              type="number"
              step="0.5"
              min="0"
              placeholder={String(activeResult.rawWeightedDaily)}
              value={ov.manualDailySales ?? ''}
              onChange={(e) =>
                onUpdateMskuOverride(activeResult.msku, {
                  manualDailySales: e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
              className="w-16 px-1.5 py-1 border border-slate-300 rounded bg-white font-semibold text-indigo-700"
            />
            {activeResult.hasManualDaily && (
              <button
                onClick={() => onUpdateMskuOverride(activeResult.msku, { manualDailySales: undefined })}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                title="恢复自动加权日销"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="h-4 w-px bg-slate-300" />
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">渠道:</span>
            <select
              value={ov.channelId || ''}
              onChange={(e) =>
                onUpdateMskuOverride(activeResult.msku, { channelId: e.target.value || undefined })
              }
              className="border border-slate-300 rounded px-2 py-1 bg-white"
            >
              <option value="">全局默认 ({config.channels.find((c) => c.id === g.defaultChannelId)?.name})</option>
              {config.channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* KPI Strip for Selected MSKU (7 Cards including Domestic Warehouse & In-Production PO) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3">
          <div className="text-[11px] text-slate-500">当前架上库存</div>
          <div className="text-lg font-bold text-slate-900 mt-0.5">
            {activeResult.raw.inventory.on_shelf.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">
            可售 {activeResult.raw.inventory.fba_fulfillable} + FC {activeResult.raw.inventory.on_shelf - activeResult.raw.inventory.fba_fulfillable}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3">
          <div className="text-[11px] text-slate-500">当前架上 DOS</div>
          <div className="text-lg font-bold text-indigo-700 mt-0.5">{activeResult.currentDos} 天</div>
          <div className="text-[11px] text-slate-400">含在途 {activeResult.totalFbaAndInboundDos} 天</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3">
          <div className="text-[11px] text-slate-500">现有 FBA 在途</div>
          <div className="text-lg font-bold text-sky-700 mt-0.5">
            {activeResult.raw.inventory.fba_inbound_total.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">
            {inTransitShipments.length} 票货件到仓
          </div>
        </div>

        <div className="bg-white rounded-xl border border-amber-200/90 p-3">
          <div className="text-[11px] text-slate-600 font-medium">本地仓现货 / 采购在制</div>
          <div className="text-base font-bold mt-0.5 flex items-baseline gap-1.5 flex-wrap tabular-nums">
            <span className="text-emerald-700" title="国内本地仓可用现货（含待检）">
              仓 {localReadyQty.toLocaleString()}
            </span>
            <span className="text-slate-300 font-normal">/</span>
            <span
              className="text-amber-700"
              title={`当前有效计入在制 ${poInTransitQty.toLocaleString()} 件（本人 ${poOwnQty.toLocaleString()} / 借用 ${poBorrowedQty.toLocaleString()} / 全司合计 ${poCompanyTotalQty.toLocaleString()}）`}
            >
              制 {poInTransitQty.toLocaleString()}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {poOtherQty > 0 ? (
              <span className="text-violet-600 font-medium">
                他人制 {poOtherQty.toLocaleString()} · 全司 {poCompanyTotalQty.toLocaleString()}
              </span>
            ) : openPoCount > 0 ? (
              `在制 ${openPoCount} 单`
            ) : (
              '无在制PO'
            )}
            {poPlanQty > 0 ? ` · 计划 ${poPlanQty}` : ''}
            {overseaAndAwdQty > 0 ? ` · 海外 ${overseaAndAwdQty}` : ''}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3">
          <div className="text-[11px] text-slate-500">未来30天预测日销</div>
          <div className="text-lg font-bold text-slate-900 mt-0.5">{activeResult.next30Avg} /天</div>
          <div className="text-[11px] text-slate-400">30d总量 {activeResult.demand30dForecast.toLocaleString()}</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3">
          <div className="text-[11px] text-slate-500">不发预计断货日</div>
          <div className={`text-lg font-bold mt-0.5 ${activeResult.firstStockoutDate ? 'text-red-600' : 'text-emerald-600'}`}>
            {activeResult.firstStockoutDate || '180天不断货'}
          </div>
          <div className="text-[11px] text-slate-400">
            跌破{g.targetDosMin}天日: {activeResult.firstBelow30Date || '无'}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-emerald-200 p-3">
          <div className="text-[11px] text-emerald-700">按计划后良性率</div>
          <div className="text-lg font-bold text-emerald-700 mt-0.5">{activeResult.dosInBandRate}%</div>
          <div className="text-[11px] text-slate-500">
            180天内排期 {activeResult.plannedShipments.length} 批
          </div>
        </div>
      </div>

      {/* Main 180-Day Interactive Projection Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2 flex-wrap">
              {replacementMode
                ? '换新链接无缝衔接 · 180 天老退新进推演曲线'
                : `180 天逐日库存与头程到仓推演曲线`}
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium border border-indigo-100">
                当前模板：
                {replacementMode && repResult
                  ? `${repResult.channel.name} (${
                      repResult.minTransit === repResult.maxTransit
                        ? `${repResult.minTransit}天`
                        : `${repResult.minTransit}~${repResult.maxTransit}天`
                    })`
                  : `${activeResult.channel.name} (${
                      activeResult.minTransit === activeResult.maxTransit
                        ? `${activeResult.minTransit}天`
                        : `${activeResult.minTransit}~${activeResult.maxTransit}天`
                    })`}
              </span>
              {replacementMode && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-semibold">
                  老链接停发清库 → 新链接自动接棒
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {replacementMode
                ? `老链接不再补货，售罄前由新链接按「${dynamicArrivalLabel}」提前接棒并稳定在 ${g.targetDosMin}–${g.targetDosMax} 天绿色安全带`
                : `绿色安全带为目标架上 ${g.targetDosMin}–${g.targetDosMax} 天；蓝色柱为已有在途货件到仓，靛蓝柱为「新计划${dynamicArrivalLabel}」；粉色底色为大促/秒杀活动区间`}
            </p>
          </div>

          {/* Right Controls: [换新链接推演] placed directly to the LEFT of [架上可售天数 (DOS) | 架上库存件数 (Units)] */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReplacementMode((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                replacementMode
                  ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                  : 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100'
              }`}
              title="老链接不再补货，测算老链接清完日与新链接首批发货/下单无缝衔接时间表"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              换新链接推演
            </button>

            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
              <button
                onClick={() => setMetricMode('dos')}
                className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                  metricMode === 'dos' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                架上可售天数 (DOS)
              </button>
              <button
                onClick={() => setMetricMode('units')}
                className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                  metricMode === 'units' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                架上库存件数 (Units)
              </button>
            </div>
          </div>
        </div>

        {/* Listing Replacement Handover Control & Summary Panel */}
        {replacementMode && repResult && (
          <div className="mb-4 space-y-3">
            {/* Parameter Controls */}
            <div className="rounded-xl bg-violet-50/70 border border-violet-200 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5">
                  <span className="text-violet-900 font-medium">新链接提前上架缓冲:</span>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={repOverlapDays}
                    onChange={(e) => setRepOverlapDays(Math.max(0, Number(e.target.value) || 0))}
                    className="w-12 px-1.5 py-1 border border-violet-300 rounded bg-white text-center font-semibold text-violet-800"
                  />
                  <span className="text-slate-500">天</span>
                </label>

                <label className="flex items-center gap-1.5">
                  <span className="text-violet-900 font-medium">衔接基准:</span>
                  <select
                    value={repAlignMode}
                    onChange={(e) => setRepAlignMode(e.target.value)}
                    className="px-2 py-1 border border-violet-300 rounded bg-white text-slate-800"
                  >
                    <option value="first">首仓(美西 {repResult.minTransit}天)先到接棒</option>
                    <option value="weighted">加权均时({repResult.weightedTransit}天)接棒</option>
                    <option value="full">全5仓({repResult.maxTransit}天)到齐接棒</option>
                  </select>
                </label>

                <label className="flex items-center gap-1.5">
                  <span className="text-violet-900 font-medium">新链接头程:</span>
                  <select
                    value={repChannelId}
                    onChange={(e) => setRepChannelId(e.target.value)}
                    className="px-2 py-1 border border-violet-300 rounded bg-white text-slate-800"
                  >
                    <option value="">同老链接 ({activeResult.channel.name})</option>
                    {config.channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5">
                  <span className="text-violet-900 font-medium">新链接日销系数:</span>
                  <input
                    type="number"
                    min="20"
                    max="300"
                    step="10"
                    value={repVelocityPct}
                    onChange={(e) => setRepVelocityPct(Math.max(20, Number(e.target.value) || 100))}
                    className="w-14 px-1.5 py-1 border border-violet-300 rounded bg-white text-center font-semibold text-violet-800"
                  />
                  <span className="text-slate-500">%</span>
                </label>

                <label className="flex items-center gap-1.5">
                  <span className="text-violet-900 font-medium">工厂交期:</span>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    placeholder={String(defaultFactoryLead)}
                    value={repFactoryLead}
                    onChange={(e) => setRepFactoryLead(e.target.value)}
                    className="w-12 px-1.5 py-1 border border-violet-300 rounded bg-white text-center font-semibold"
                  />
                  <span className="text-slate-500">天</span>
                </label>
              </div>
            </div>

            {/* Handover Verdict Banner */}
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center gap-2 font-medium ${
                repResult.statusLevel === 'gap'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : repResult.statusLevel === 'urgent'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : repResult.statusLevel === 'no_sellout'
                  ? 'bg-slate-50 border-slate-200 text-slate-600'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {repResult.statusLevel === 'gap' || repResult.statusLevel === 'urgent' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{repResult.statusSummary}</span>
            </div>

            {/* 4 Key Handover Milestone Cards */}
            {repResult.oldSelloutDate && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3">
                  <div className="text-[11px] text-rose-700 font-semibold flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> ① 老链接预计清完日
                  </div>
                  <div className="text-base font-bold text-rose-700 mt-1">
                    {repResult.oldSelloutDate}
                    <span className="text-xs font-medium ml-1.5">({repResult.oldSelloutDay}天后)</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    老链接停止补货 · 待清总数 {(activeResult.raw.inventory.on_shelf + activeResult.raw.inventory.fba_inbound_total).toLocaleString()} 件
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                  <div className="text-[11px] text-amber-800 font-semibold flex items-center gap-1">
                    <Factory className="w-3.5 h-3.5" /> ② 新链接最晚工厂下单日
                  </div>
                  <div className="text-base font-bold text-amber-800 mt-1">
                    {repResult.idealOrderDate}
                    {repResult.orderOverdueDays > 0 && (
                      <span className="text-[11px] ml-1.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                        已超{repResult.orderOverdueDays}天
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {repResult.canUseLocalRelabel
                      ? `国内仓现货 ${repResult.localReady.toLocaleString()} 件足够直接换新 FNSKU 标发运`
                      : repResult.canUseLocalPlusPo
                      ? `国内现货 ${repResult.localReady} + 在制PO ${repResult.poInTransit} 够换标发运`
                      : `现货+在制不足，需新下单 ${repResult.needNewPoQty.toLocaleString()} 件`}
                  </div>
                </div>

                <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
                  <div className="text-[11px] text-violet-800 font-semibold flex items-center gap-1">
                    <Ship className="w-3.5 h-3.5" /> ③ 新链接首批建议发货日 & 数量
                  </div>
                  <div className="text-base font-bold text-violet-800 mt-1">
                    {repResult.actualShipDate}
                    {repResult.firstBatch && (
                      <span className="text-sm ml-2 text-indigo-700">
                        {repResult.firstBatch.qty.toLocaleString()} 件 ({repResult.firstBatch.boxes}箱)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {repResult.shipOverdueDays > 0
                      ? `理想发运日 ${repResult.idealShipDate}（建议立即发运）`
                      : `距发运还剩 ${repResult.actualShipDay} 天 · ${repResult.channel.name}`}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                  <div className="text-[11px] text-emerald-800 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> ④ 新链接首仓上架 & 衔接状态
                  </div>
                  <div className="text-base font-bold text-emerald-800 mt-1">
                    {repResult.actualFirstArriveDate || '-'}
                    <span
                      className={`text-[11px] ml-1.5 px-1.5 py-0.5 rounded font-semibold ${
                        repResult.gapDays > 0
                          ? 'bg-red-100 text-red-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {repResult.gapDays > 0
                        ? `预计断档 ${repResult.gapDays} 天`
                        : `提前 ${Math.max(0, (repResult.oldSelloutDay ?? 0) - (repResult.actualFirstArriveDay ?? 0))} 天接棒`}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    首批5仓到齐后水位 {repResult.firstBatch?.postDosAfter ?? '-'} 天（峰值 {repResult.firstBatch?.peakDosAfter ?? '-'} 天）
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="relative w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full min-w-[720px] h-auto select-none"
          >
            {/* Event / Promotion Shaded Zones */}
            {series.map((pt, i) =>
              pt.events.length > 0 ? (
                <rect
                  key={`ev-${i}`}
                  x={xOf(i) - plotW / series.length / 2}
                  y={padT}
                  width={Math.max(2, plotW / series.length + 0.5)}
                  height={plotH}
                  fill="#fdf2f8"
                />
              ) : null
            )}

            {/* Target Green Band (DOS mode) */}
            {metricMode === 'dos' && (
              <>
                <rect
                  x={padL}
                  y={yOf(g.targetDosMax)}
                  width={plotW}
                  height={Math.max(0, yOf(g.targetDosMin) - yOf(g.targetDosMax))}
                  fill="#10b981"
                  fillOpacity="0.14"
                />
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={yOf(g.targetDosMax)}
                  y2={yOf(g.targetDosMax)}
                  stroke="#10b981"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={yOf(g.targetDosMin)}
                  y2={yOf(g.targetDosMin)}
                  stroke="#059669"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
                <rect x={W - padR - 54} y={yOf(g.targetDosMax) - 14} width="52" height="13" rx="3" fill="#ffffff" fillOpacity="0.88" />
                <text x={W - padR - 4} y={yOf(g.targetDosMax) - 4} textAnchor="end" fontSize="10" fontWeight="600" fill="#059669">
                  上限 {g.targetDosMax}天
                </text>
                <rect x={W - padR - 54} y={yOf(g.targetDosMin) + 2} width="52" height="13" rx="3" fill="#ffffff" fillOpacity="0.88" />
                <text x={W - padR - 4} y={yOf(g.targetDosMin) + 12} textAnchor="end" fontSize="10" fontWeight="600" fill="#059669">
                  下限 {g.targetDosMin}天
                </text>
              </>
            )}

            {/* Horizontal Grid Lines & Y Axis Labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const val = Math.round(maxY * frac);
              const y = yOf(val);
              return (
                <g key={`gy-${frac}`}>
                  <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" />
                  <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                    {metricMode === 'dos' ? `${val}天` : val.toLocaleString()}
                  </text>
                </g>
              );
            })}

            {/* Arrival Bars */}
            {series.map((pt, i) => {
              const exQty = replacementMode ? pt.oldInboundQty : pt.existingInboundQty;
              const plQty = replacementMode ? pt.newInboundQty : pt.plannedInboundQty;
              const exH = exQty > 0 ? Math.max(4, (exQty / maxArrival) * (plotH * 0.35)) : 0;
              const plH = plQty > 0 ? Math.max(4, (plQty / maxArrival) * (plotH * 0.35)) : 0;
              if (exH === 0 && plH === 0) return null;
              const x = xOf(i);
              return (
                <g key={`bar-${i}`}>
                  {exH > 0 && (
                    <rect
                      x={x - 2.5}
                      y={padT + plotH - exH}
                      width={5}
                      height={exH}
                      rx={1.5}
                      fill="#0ea5e9"
                      fillOpacity="0.75"
                    />
                  )}
                  {plH > 0 && (
                    <rect
                      x={x - 2.5}
                      y={padT + plotH - exH - plH}
                      width={5}
                      height={plH}
                      rx={1.5}
                      fill={replacementMode ? '#7c3aed' : '#6366f1'}
                      fillOpacity="0.82"
                    />
                  )}
                </g>
              );
            })}

            {/* Old Listing Sellout Vertical Milestone Line in Replacement Mode */}
            {replacementMode &&
              repResult &&
              repResult.oldSelloutDay !== null &&
              repResult.oldSelloutDay < series.length && (
                <g>
                  <line
                    x1={xOf(repResult.oldSelloutDay)}
                    x2={xOf(repResult.oldSelloutDay)}
                    y1={padT}
                    y2={padT + plotH}
                    stroke="#e11d48"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                  <rect
                    x={Math.min(W - padR - 102, Math.max(padL + 2, xOf(repResult.oldSelloutDay) - 48))}
                    y={padT + 2}
                    width="98"
                    height="16"
                    rx="4"
                    fill="#ffe4e6"
                    stroke="#fda4af"
                    strokeWidth="0.8"
                  />
                  <text
                    x={Math.min(W - padR - 53, Math.max(padL + 51, xOf(repResult.oldSelloutDay) + 1))}
                    y={padT + 13}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fill="#be123c"
                  >
                    老链接清完 {repResult.oldSelloutDate.slice(5)}
                  </text>
                </g>
              )}

            {/* Curves */}
            {replacementMode && repResult ? (
              <>
                <path d={repPaths.oldP} fill="none" stroke="#f43f5e" strokeWidth="2" strokeDasharray="5 4" />
                <path d={repPaths.newP} fill="none" stroke="#7c3aed" strokeWidth="2.2" />
                <path d={repPaths.combP} fill="none" stroke="#0f766e" strokeWidth="2.6" />
              </>
            ) : (
              <>
                <path d={pathNoAction} fill="none" stroke="#f43f5e" strokeWidth="1.8" strokeDasharray="5 4" />
                <path d={pathWithPlan} fill="none" stroke="#0f766e" strokeWidth="2.6" />
              </>
            )}

            {/* X-Axis Month Labels */}
            {monthTicks.map((t) => (
              <g key={`mt-${t.idx}`}>
                <line x1={xOf(t.idx)} x2={xOf(t.idx)} y1={padT + plotH} y2={padT + plotH + 5} stroke="#94a3b8" />
                <text x={xOf(t.idx) + 2} y={H - 10} fontSize="10" fill="#64748b">
                  {t.label}
                </text>
              </g>
            ))}

            {/* Interactive Crosshair (persists on activeDayIdx; solid indigo when pinned by click) */}
            {inspected && (
              <g>
                <line
                  x1={xOf(safeDayIdx)}
                  x2={xOf(safeDayIdx)}
                  y1={padT}
                  y2={padT + plotH}
                  stroke={isPinned ? '#4f46e5' : '#475569'}
                  strokeWidth={isPinned ? '1.6' : '1'}
                  strokeDasharray={isPinned ? undefined : '3 3'}
                />
                {replacementMode ? (
                  <>
                    <circle
                      cx={xOf(safeDayIdx)}
                      cy={yOf(metricMode === 'dos' ? inspected.combinedDos : inspected.combinedShelf)}
                      r="4.5"
                      fill="#0f766e"
                      stroke="#fff"
                      strokeWidth="2"
                    />
                    <circle
                      cx={xOf(safeDayIdx)}
                      cy={yOf(metricMode === 'dos' ? inspected.newDos : inspected.newShelf)}
                      r="3.8"
                      fill="#7c3aed"
                      stroke="#fff"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={xOf(safeDayIdx)}
                      cy={yOf(metricMode === 'dos' ? inspected.oldDos : inspected.oldShelf)}
                      r="3.2"
                      fill="#f43f5e"
                      stroke="#fff"
                      strokeWidth="1.5"
                    />
                  </>
                ) : (
                  <>
                    <circle
                      cx={xOf(safeDayIdx)}
                      cy={yOf(metricMode === 'dos' ? inspected.dosWithPlan : inspected.shelfWithPlan)}
                      r="4.5"
                      fill="#0f766e"
                      stroke="#fff"
                      strokeWidth="2"
                    />
                    <circle
                      cx={xOf(safeDayIdx)}
                      cy={yOf(metricMode === 'dos' ? inspected.dosNoAction : inspected.shelfNoAction)}
                      r="3.5"
                      fill="#f43f5e"
                      stroke="#fff"
                      strokeWidth="1.5"
                    />
                  </>
                )}
              </g>
            )}

            {/* Invisible Hover & Click-to-Pin Capture Rects */}
            {series.map((_, i) => (
              <rect
                key={`hit-${i}`}
                x={xOf(i) - plotW / series.length / 2}
                y={padT}
                width={plotW / series.length + 1}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => {
                  if (!isPinned) setActiveDayIdx(i);
                }}
                onClick={() => {
                  if (isPinned && safeDayIdx === i) {
                    setIsPinned(false);
                  } else {
                    setActiveDayIdx(i);
                    setIsPinned(true);
                  }
                }}
              />
            ))}
          </svg>

          {/* Chart Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-xs text-slate-600">
            {replacementMode ? (
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-teal-700 inline-block" /> 老+新合计架上曲线
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-violet-600 inline-block" /> 新链接独立架上曲线
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-0.5 border-t-2 border-dashed border-rose-500 inline-block" /> 老链接停发清库曲线
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-violet-600 inline-block" /> 新链接{dynamicArrivalLabel}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" /> 老链接已有在途
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-teal-700 inline-block" /> 按建议发货后架上曲线
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-0.5 border-t-2 border-dashed border-rose-500 inline-block" /> 不发新货自然消耗曲线
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" /> 领星已有在途到仓
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500 inline-block" /> 新计划{dynamicArrivalLabel}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-2.5 bg-pink-100 border border-pink-200 inline-block" /> 秒杀/大促活动日
                </span>
              </div>
            )}
            <span className="text-[11px] text-slate-400">
              悬停曲线实时查看 · 点击曲线可锁定单日方便复制明细
            </span>
          </div>

          {/* Persistent Detail Card (Fixed 2-row zero-jump layout; never disappears on mouse leave; selectable text + copy button + day stepping) */}
          {inspected && (
            <div
              data-testid="inspected-day-card"
              className="mt-3 p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs select-text space-y-2 border border-slate-700/80"
            >
              {/* Row 1: Fixed single-line header with date stepper, metrics, and pin/copy actions */}
              <div className="min-h-[28px] h-[28px] flex items-center justify-between gap-3 whitespace-nowrap">
                <div className="flex items-center gap-3 min-w-0 overflow-x-auto overflow-y-hidden whitespace-nowrap [&::-webkit-scrollbar]:h-[3px] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-slate-700 [&::-webkit-scrollbar-thumb]:rounded-full">
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStepDay(-1)}
                      disabled={safeDayIdx <= 0}
                      className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
                      title="前一天"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-bold text-white text-sm px-1.5 tabular-nums">
                      {inspected.date}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStepDay(1)}
                      disabled={safeDayIdx >= series.length - 1}
                      className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
                      title="后一天"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {replacementMode ? (
                    <>
                      <span className="shrink-0 tabular-nums">
                        老链接架上: <strong className="text-rose-300">{inspected.oldShelf.toLocaleString()}件 ({inspected.oldDos}天)</strong>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        新链接架上: <strong className="text-violet-300">{inspected.newShelf.toLocaleString()}件 ({inspected.newDos}天)</strong>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        老+新合计: <strong className="text-emerald-300">{inspected.combinedShelf.toLocaleString()}件 ({inspected.combinedDos}天)</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="shrink-0 tabular-nums">
                        预测日销: <strong className="text-amber-300">{inspected.demand}</strong> 件
                        （季节×{inspected.seasonMult}{inspected.eventMult !== 1 ? ` · 活动×${inspected.eventMult}` : ''}）
                      </span>
                      <span className="shrink-0 tabular-nums">
                        按计划架上: <strong className="text-emerald-300">{inspected.shelfWithPlan.toLocaleString()}件 ({inspected.dosWithPlan}天)</strong>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        不发新货: <strong className="text-rose-300">{inspected.shelfNoAction.toLocaleString()}件 ({inspected.dosNoAction}天)</strong>
                      </span>
                    </>
                  )}
                </div>

                {/* Pin Status & One-Click Copy */}
                <div className="flex items-center gap-2 shrink-0 select-none whitespace-nowrap">
                  {isPinned ? (
                    <button
                      type="button"
                      onClick={() => setIsPinned(false)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-500/30 hover:bg-indigo-500/40 text-indigo-200 text-[11px] font-medium cursor-pointer"
                      title="解除日期锁定，恢复悬停切换"
                    >
                      <PinOff className="w-3 h-3" /> 已锁定 · 点此解锁
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsPinned(true)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
                      title="锁定当前日期（或直接点击上方曲线锁定）"
                    >
                      <Pin className="w-3 h-3" /> 锁定当日
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyDetail}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600/85 hover:bg-emerald-600 text-white text-[11px] font-medium cursor-pointer"
                    title="一键复制当前日期完整库存与到仓明细"
                  >
                    {copiedDay ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedDay ? '已复制' : '复制明细'}
                  </button>
                </div>
              </div>

              {/* Row 2: Fixed-height Arrivals & Active Events Row (ALWAYS rendered for 0px vertical layout shift) */}
              <div className="h-[28px] pt-1.5 border-t border-slate-800 flex items-center gap-2 overflow-x-auto overflow-y-hidden whitespace-nowrap [&::-webkit-scrollbar]:h-[3px] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-slate-700 [&::-webkit-scrollbar-thumb]:rounded-full">
                {replacementMode ? (
                  inspected.newArrivalDetails?.length > 0 || inspected.events?.length > 0 ? (
                    <>
                      {inspected.newArrivalDetails?.map((ad, idx) => (
                        <span
                          key={idx}
                          className="shrink-0 px-2 py-0.5 leading-tight rounded text-[11px] font-medium bg-violet-500/30 text-violet-200"
                        >
                          {ad.type === 'new_first' ? '新链接首批' : '新链接滚动'}[{ad.region}] +{ad.qty}件 (发于 {ad.shipDate})
                        </span>
                      ))}
                      {inspected.events?.map((ev, idx) => (
                        <span
                          key={`rep-evtag-${idx}`}
                          className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 leading-tight rounded text-[11px] font-medium ${
                            ev.source === 'synced'
                              ? 'bg-indigo-500/30 text-indigo-200'
                              : 'bg-pink-500/25 text-pink-200'
                          }`}
                        >
                          <Sparkles className="w-3 h-3 shrink-0" />
                          {ev.name}
                        </span>
                      ))}
                    </>
                  ) : (
                    <span className="text-[11px] leading-tight text-slate-500">当日无到仓计划与促销活动</span>
                  )
                ) : inspected.arrivalDetails?.length > 0 || inspected.events?.length > 0 ? (
                  <>
                    {inspected.arrivalDetails?.map((ad, idx) => (
                      <span
                        key={idx}
                        className={`shrink-0 px-2 py-0.5 leading-tight rounded text-[11px] font-medium ${
                          ad.type === 'existing' ? 'bg-sky-500/20 text-sky-200' : 'bg-indigo-500/30 text-indigo-200'
                        }`}
                      >
                        {ad.type === 'existing'
                          ? `在途[${ad.region} · ${ad.shipmentId || ''}]`
                          : `计划[${ad.region} · 发于${ad.shipDate}]`}{' '}
                        +{ad.qty}件
                      </span>
                    ))}
                    {inspected.events?.map((ev, idx) => (
                      <span
                        key={`evtag-${idx}`}
                        className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 leading-tight rounded text-[11px] font-medium ${
                          ev.source === 'synced'
                            ? 'bg-indigo-500/30 text-indigo-200'
                            : 'bg-pink-500/25 text-pink-200'
                        }`}
                      >
                        <Sparkles className="w-3 h-3 shrink-0" />
                        {ev.name}
                      </span>
                    ))}
                  </>
                ) : (
                  <span className="text-[11px] leading-tight text-slate-500">当日无到仓计划与促销活动</span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split: Existing In-Transit Shipments + Recommended Batches (switches to New Listing batches in Replacement Mode) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Existing LingXing In-Transit Shipments */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-sky-600 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-800">
                {replacementMode
                  ? `老链接已有在途货件（不再加发，售罄前将全部消化：${activeResult.raw.inventory.fba_inbound_total.toLocaleString()} 件）`
                  : `领星已有在途货件明细（已精确对账至 ${activeResult.raw.inventory.fba_inbound_total.toLocaleString()} 件）`}
              </h3>
            </div>
            <span
              className="text-[10px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-medium"
              title="所有已发在途货件的预计上架日均实时与「参数与活动日历」中设定的各仓头程到达天数保持一致"
            >
              已按参数时效实时重算
            </span>
          </div>
          <div className="overflow-x-auto max-h-72">
            {inTransitShipments.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">当前无 FBA 在途货件</div>
            ) : (
              <table className="w-full text-xs border-separate border-spacing-0">
                <thead className="text-slate-600">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">货件ID / 区域仓</th>
                    <th className="text-left px-2 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">渠道/方式</th>
                    <th className="text-left px-2 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">发货日 → 预计上架</th>
                    <th className="text-right px-3 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">待上架量</th>
                  </tr>
                </thead>
                <tbody className="[&_td]:border-b [&_td]:border-slate-100">
                  {inTransitShipments.map((s, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-800">{s.shipment_id || s.shipment_sn}</div>
                        <div className="text-[11px] text-slate-400">
                          {s.region} ({s.fc_code}) · {s.status}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-slate-600">
                        <div>{s.method}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[130px]">{s.channel}</div>
                      </td>
                      <td
                        className="px-2 py-2"
                        title={
                          s.orig_eta_date && s.orig_eta_date !== s.eta_date
                            ? `已按参数配置(${s.matched_channel_name || '当前渠道'} ${s.applied_transit_days || ''}天)实时更新，同步快照原推算为 ${s.orig_eta_date}`
                            : undefined
                        }
                      >
                        <div className="font-medium text-sky-700">{s.eta_date}</div>
                        <div className="text-[10px] text-slate-400">
                          发于 {s.ship_date || '-'} ({s.eta_source})
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-slate-900">
                        {s.qty.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right Panel: Normal Mode Shipments OR Replacement Mode New-Listing Shipments */}
        {replacementMode && repResult ? (
          <div className="bg-white rounded-xl border border-violet-200 shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 border-b border-violet-100 bg-violet-50/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-violet-600 shrink-0" />
                <h3 className="text-sm font-semibold text-violet-950">
                  新链接发货排期（首批衔接 + 滚动排期）
                </h3>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-[11px] text-violet-700">货运模板:</span>
                <select
                  aria-label="切换新链接货运模板"
                  value={repChannelId}
                  onChange={(e) => setRepChannelId(e.target.value)}
                  className="text-xs border border-violet-300 rounded-lg px-2 py-1 bg-white text-violet-900 font-medium focus:outline-none focus:ring-2 focus:ring-violet-500/30 cursor-pointer max-w-[200px]"
                >
                  <option value="">同老链接 ({activeResult.channel.name})</option>
                  {config.channels.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-4 py-1.5 bg-violet-50/20 border-b border-slate-100 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
              <span>货源扣减顺序：</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">① 本地仓现货</span>
              <span>→</span>
              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">② 本人在制PO</span>
              <span>→</span>
              <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200 font-medium">③ 借用他人制(若勾选)</span>
              <span>→</span>
              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-medium">④ 新下采购计划</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {repResult.newBatches.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  老链接暂未在 180 天内售罄或无预测日销，暂无需安排新链接发货
                </div>
              ) : (
                repResult.newBatches.map((sh, idx) => {
                  const whGridClass =
                    sh.warehouseSplits.length === 1
                      ? 'grid-cols-1'
                      : sh.warehouseSplits.length <= 3
                      ? 'grid-cols-3'
                      : 'grid-cols-5';
                  return (
                    <div
                      key={idx}
                      className={`p-3 space-y-2 ${sh.isFirst ? 'bg-violet-50/40' : 'hover:bg-slate-50'}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                              sh.isFirst
                                ? 'bg-violet-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {sh.label}
                          </span>
                          <span className="text-xs font-bold text-slate-900">发货日 {sh.shipDate}</span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                            {sh.qty.toLocaleString()} 件 ({sh.boxes}箱)
                          </span>
                          {renderSourceSplitTags(sh.sourceSplit)}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          到仓峰值 {sh.peakDosAfter}天 / 尾仓后 {sh.postDosAfter}天
                        </span>
                      </div>
                      <div className={`grid ${whGridClass} gap-1.5`}>
                        {sh.warehouseSplits.map((w) => (
                          <div
                            key={w.code}
                            className="rounded border border-violet-100 bg-white px-2.5 py-1.5 text-[10px] flex items-center justify-between gap-2"
                          >
                            {sh.warehouseSplits.length === 1 ? (
                              <>
                                <span className="font-semibold text-slate-700">{w.name} (100%单仓直入)</span>
                                <span className="text-violet-700 font-bold text-xs">{w.qty.toLocaleString()} 件</span>
                                <span className="text-emerald-700 font-medium">预计上架 {w.etaDate} ({w.transitDays}天)</span>
                              </>
                            ) : (
                              <div className="w-full">
                                <div className="font-semibold text-slate-700 truncate">{w.name.split(' ')[0]}</div>
                                <div className="text-violet-700 font-bold">{w.qty} 件</div>
                                <div className="text-slate-400">{w.etaDate.slice(5)} ({w.transitDays}d)</div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ship className="w-4 h-4 text-indigo-600 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-800">
                  本品未来 180 天建议海运发货排期
                </h3>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-[11px] text-slate-500">货运模板:</span>
                <select
                  aria-label="切换本品货运模板"
                  value={ov.channelId || ''}
                  onChange={(e) =>
                    onUpdateMskuOverride(activeResult.msku, {
                      channelId: e.target.value || undefined,
                    })
                  }
                  className="text-xs border border-indigo-200 rounded-lg px-2 py-1 bg-indigo-50/50 text-indigo-800 font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/30 cursor-pointer max-w-[215px]"
                  title="切换不同货运模板（5仓/单仓/快船/空派），上方180天曲线与下方发货排期同步实时重算"
                >
                  <option value="">
                    全局默认 ({config.channels.find((c) => c.id === g.defaultChannelId)?.name})
                  </option>
                  {config.channels.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-4 py-1.5 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
              <span>货源扣减顺序：</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">① 本地仓现货</span>
              <span>→</span>
              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">② 本人在制PO</span>
              <span>→</span>
              <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200 font-medium">③ 借用他人制(若勾选)</span>
              <span>→</span>
              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-medium">④ 新下采购计划</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {activeResult.plannedShipments.length === 0 ? (
                <div className="p-6 text-center text-xs text-emerald-600 flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  未来 180 天现有架上与在途库存充足，暂无需新增发货
                </div>
              ) : (
                activeResult.plannedShipments.map((sh) => {
                  const whGridClass =
                    sh.warehouseSplits.length === 1
                      ? 'grid-cols-1'
                      : sh.warehouseSplits.length <= 3
                      ? 'grid-cols-3'
                      : 'grid-cols-5';
                  return (
                    <div key={sh.batchKey} className="p-3 space-y-2 hover:bg-slate-50">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                          <span className="text-xs font-bold text-slate-900">发货日 {sh.shipDate}</span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                            {sh.qty.toLocaleString()} 件 ({sh.boxes}箱)
                          </span>
                          {renderSourceSplitTags(sh.sourceSplit)}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          到仓峰值 {sh.peakDosAfter}天 / 尾仓后 {sh.postDosAfter}天
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">{sh.advisory}</div>
                      <div className={`grid ${whGridClass} gap-1.5`}>
                        {sh.warehouseSplits.map((w) => (
                          <div
                            key={w.code}
                            className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] flex items-center justify-between gap-2"
                          >
                            {sh.warehouseSplits.length === 1 ? (
                              <>
                                <span className="font-semibold text-slate-700">{w.name} (100%单仓直入)</span>
                                <span className="text-indigo-700 font-bold text-xs">{w.qty.toLocaleString()} 件</span>
                                <span className="text-emerald-700 font-medium">预计上架 {w.etaDate} ({w.transitDays}天)</span>
                              </>
                            ) : (
                              <div className="w-full">
                                <div className="font-semibold text-slate-700 truncate">{w.name.split(' ')[0]}</div>
                                <div className="text-indigo-700 font-bold">{w.qty} 件</div>
                                <div className="text-slate-400">{w.etaDate.slice(5)} ({w.transitDays}d)</div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* AI Offsite Marketing Copywriting Card (ClickDeal & Deal Sites) */}
      <OffsiteMarketingCard
        activeResult={activeResult}
        snapshot={snapshot}
        config={config}
        onChangeConfig={onChangeConfig}
      />
    </div>
  );
}
