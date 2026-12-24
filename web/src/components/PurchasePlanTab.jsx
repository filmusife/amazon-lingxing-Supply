import React, { useMemo, useState } from 'react';
import {
  Download,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Search,
  Factory,
  LineChart,
  Users,
  UserCheck,
  ArrowLeftRight,
  Building2,
  Info,
  CheckSquare,
  Square,
} from 'lucide-react';
import { downloadCsv } from '../utils/exportCsv';

const URGENCY_STYLE = {
  '立即下单': 'bg-red-50 text-red-700 border-red-200',
  '近期排产': 'bg-amber-50 text-amber-700 border-amber-200',
  '远期备货': 'bg-sky-50 text-sky-700 border-sky-200',
  '暂无需下单': 'bg-slate-100 text-slate-500 border-slate-200',
};

function OwnerBadge({ ownerType, ownerLabel, isSameOwnerOtherSite }) {
  if (ownerType === 'own') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold shrink-0">
        本人 · {ownerLabel}
      </span>
    );
  }
  if (ownerType === 'other') {
    return (
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${
          isSameOwnerOtherSite
            ? 'bg-sky-50 text-sky-700 border-sky-200'
            : 'bg-violet-50 text-violet-700 border-violet-200'
        }`}
      >
        {isSameOwnerOtherSite ? '本人跨站' : '他人'} · {ownerLabel}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-medium shrink-0">
      {ownerLabel || '公共/未标提报人'}
    </span>
  );
}

export default function PurchasePlanTab({
  engineResult,
  companyPortfolio,
  snapshot,
  config,
  onUpdateSkuOverride,
  onUpdatePurchaseDraft,
  onUpdateGlobalConfig,
  onSelectMskuForSim,
  onSwitchPrincipalOrSite,
}) {
  const [viewMode, setViewMode] = useState('personal'); // 'personal' | 'company'
  const [filterMode, setFilterMode] = useState('needed'); // 'needed' | 'urgent' | 'cross' | 'all'
  const [companyFilterMode, setCompanyFilterMode] = useState('shared'); // 'shared' | 'needed' | 'transfer' | 'all'
  const [search, setSearch] = useState('');
  const [expandedSkus, setExpandedSkus] = useState({});

  const globalPoMode = config.global?.poOwnershipMode === 'company' ? 'company' : 'own';
  const includeUnattributed = config.global?.includeUnattributedPo !== false;
  const siteName = engineResult.marketplaceName || snapshot?.meta?.marketplace_name || '当前';
  const principalName = engineResult.principalName || snapshot?.meta?.principal_name || '当前运营';

  // --- Personal / Active Operator View Data ---
  const filteredPersonal = useMemo(() => {
    const q = search.trim().toLowerCase();
    return engineResult.skuPlans.filter((p) => {
      if (filterMode === 'needed' && p.finalPoQty <= 0) return false;
      if (filterMode === 'urgent' && !['立即下单', '近期排产'].includes(p.poUrgency)) return false;
      if (filterMode === 'cross' && !p.hasCrossOwnerPo) return false;
      if (q) {
        const ownerStr = (p.otherOwnersBreakdown || []).map((o) => `${o.label} ${o.site}`).join(' ');
        const hay = `${p.localSku} ${p.productName} ${p.supplier} ${ownerStr} ${p.linkedMskus
          .map((m) => m.msku)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [engineResult.skuPlans, filterMode, search]);

  const personalTotals = useMemo(() => {
    const qty = filteredPersonal.reduce((s, p) => s + p.finalPoQty, 0);
    const boxes = filteredPersonal.reduce((s, p) => s + p.finalBoxes, 0);
    const cny = filteredPersonal.reduce((s, p) => s + p.estAmountCny, 0);
    const usd = filteredPersonal.reduce((s, p) => s + p.estAmountUsd, 0);
    return { count: filteredPersonal.length, qty, boxes, cny, usd };
  }, [filteredPersonal]);

  // --- Company Cross-Site Merged View Data ---
  const companyPlans = companyPortfolio?.companySkuPlans || [];
  const filteredCompany = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companyPlans.filter((p) => {
      if (companyFilterMode === 'shared' && !p.isSharedSku) return false;
      if (companyFilterMode === 'needed' && p.suggestedPoQty <= 0) return false;
      if (companyFilterMode === 'transfer' && !p.canInternalTransfer) return false;
      if (q) {
        const opStr = (p.operators || []).map((o) => `${o.principalName} ${o.siteName} ${o.site}`).join(' ');
        const ownerStr = (p.ownersPool || []).map((o) => `${o.name} ${o.site}`).join(' ');
        const hay = `${p.localSku} ${p.productName} ${p.supplier} ${opStr} ${ownerStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [companyPlans, companyFilterMode, search]);

  const companyTotals = useMemo(() => {
    const qty = filteredCompany.reduce((s, p) => s + p.suggestedPoQty, 0);
    const boxes = filteredCompany.reduce((s, p) => s + p.suggestedBoxes, 0);
    const cny = filteredCompany.reduce((s, p) => s + p.estAmountCny, 0);
    const usd = filteredCompany.reduce((s, p) => s + p.estAmountUsd, 0);
    return { count: filteredCompany.length, qty, boxes, cny, usd };
  }, [filteredCompany]);

  const toggleExpand = (sku) => {
    setExpandedSkus((prev) => ({ ...prev, [sku]: !prev[sku] }));
  };

  // Toggle borrowing a single other-operator PO or Purchase Plan item
  const handleToggleBorrowKey = (localSku, itemKey) => {
    const curOverride = config.skuOverrides?.[localSku] || {};
    const curList = Array.isArray(curOverride.borrowedPoKeys) ? curOverride.borrowedPoKeys : [];
    const nextList = curList.includes(itemKey)
      ? curList.filter((k) => k !== itemKey)
      : [...curList, itemKey];
    onUpdateSkuOverride(localSku, { borrowedPoKeys: nextList });
  };

  // Toggle borrowing ALL other-operator POs/Plans on one SKU at once
  const handleToggleBorrowAllForSku = (planRecord, borrowAll) => {
    if (!borrowAll) {
      onUpdateSkuOverride(planRecord.localSku, { borrowedPoKeys: [] });
      return;
    }
    const otherKeys = [
      ...(planRecord.openPurchaseOrders || [])
        .filter((po) => po.ownerType === 'other')
        .map((po) => po.poKey),
      ...(planRecord.openPurchasePlans || [])
        .filter((pl) => pl.ownerType === 'other')
        .map((pl) => pl.planKey),
    ];
    onUpdateSkuOverride(planRecord.localSku, { borrowedPoKeys: otherKeys });
  };

  const handleExportPersonal = () => {
    const headers = [
      '紧急度', '最晚下单日', '负责人', '站点', '本地SKU', '品名', '供应商', '采购员', '关联MSKU数', '关联MSKU列表',
      '合计预期日销', 'FBA架上合计', 'FBA在途合计', '国内现货', '海外仓/AWD',
      '核算模式', '本人在制', '他人在制', '已借用他人在制', '公共/未归属在制', '全司在制合计', '有效计入在制', '有效待审批计划', '他人在制归属明细',
      '覆盖期内发货需求', '可用供给', '净缺口', '工厂交期(天)', 'MOQ', '箱规',
      '建议采购量(件)', '采购箱数', '含税单价(CNY)', '预计采购金额(CNY)', '预计采购金额(USD)', '预计交货日',
    ];
    const rows = filteredPersonal.map((p) => [
      p.isOverdueOrder ? `${p.poUrgency}(已超点)` : p.poUrgency,
      p.latestOrderDate || '',
      principalName,
      siteName,
      p.localSku,
      p.productName,
      p.supplier,
      p.buyer,
      p.linkedMskus.length,
      p.linkedMskus.map((m) => m.msku).join(' | '),
      p.totalNext30Daily,
      p.totalFbaOnShelf,
      p.totalFbaInbound,
      p.localReady,
      p.overseaValid + p.awdValid,
      p.effectivePoMode === 'company' ? '全司共享' : '独立核算',
      p.poOwnQty,
      p.poOtherQty,
      p.poBorrowedQty,
      p.poUnattributedQty,
      p.poCompanyTotal,
      p.poInTransit,
      p.poPlan,
      (p.otherOwnersBreakdown || [])
        .map((o) => `${o.label}${o.site ? `(${o.site})` : ''}:${o.totalQty}`)
        .join(' | '),
      p.demandInPoHorizon,
      p.availableInPoHorizon,
      p.rawPoShortfall,
      p.factoryLeadDays,
      p.moq,
      p.boxPcs,
      p.finalPoQty,
      p.finalBoxes,
      p.unitCostCny,
      p.estAmountCny,
      p.estAmountUsd,
      p.expectedReadyDate,
    ]);
    downloadCsv(`工厂采购下单计划表_${principalName}_${siteName}_${engineResult.baseDate}.csv`, headers, rows);
  };

  const handleExportCompany = () => {
    const headers = [
      '全司紧急度', '最晚下单日', '是否跨运营共用', '本地SKU', '品名', '供应商',
      '涉及运营与站点', '全司合计日销', '全司FBA架上', '全司FBA在途',
      '国内现货(共享)', '本人在制', '他人在制', '公共/未归属在制', '全司在制合计', '全司待审批计划', '在制归属明细',
      '全司覆盖期总需求', '全司可用供给', '全司净缺口', '建议全司下单量', '采购箱数',
      '含税单价(CNY)', '预计采购金额(CNY)', '预计交货日',
    ];
    const rows = filteredCompany.map((p) => [
      p.isOverdueOrder ? `${p.poUrgency}(已超点)` : p.poUrgency,
      p.latestOrderDate || '',
      p.isSharedSku ? '是' : '否',
      p.localSku,
      p.productName,
      p.supplier,
      (p.operators || []).map((o) => `${o.principalName}·${o.siteName}(需求${o.demandInPoHorizon})`).join(' | '),
      p.totalNext30Daily,
      p.totalFbaOnShelf,
      p.totalFbaInbound,
      p.localReady,
      p.poOwnQty,
      p.poOtherQty,
      p.poUnattributedQty,
      p.poCompanyTotal,
      p.planCompanyTotal,
      (p.ownersPool || [])
        .map((o) => `${o.name}${o.site ? `(${o.site})` : ''}:${o.totalQty}`)
        .join(' | '),
      p.demandInPoHorizon,
      p.availableInPoHorizon,
      p.rawPoShortfall,
      p.suggestedPoQty,
      p.suggestedBoxes,
      p.unitCostCny,
      p.estAmountCny,
      p.expectedReadyDate,
    ]);
    downloadCsv(`全司跨站联合采购汇总表_${companyPortfolio?.baseDate || engineResult.baseDate}.csv`, headers, rows);
  };

  return (
    <div className="space-y-4">
      {/* Top Mode & Ownership Policy Strip */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Primary View Mode Switcher */}
          <div className="inline-flex rounded-xl border border-slate-200 p-1 bg-slate-100/80 text-xs">
            <button
              onClick={() => setViewMode('personal')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                viewMode === 'personal'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              当前运营独立计划（{principalName} · {siteName}站）
            </button>
            <button
              onClick={() => setViewMode('company')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                viewMode === 'company'
                  ? 'bg-white text-violet-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              全司跨站联合汇总
              {(companyPortfolio?.summary?.sharedSkuCount || 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700">
                  {companyPortfolio.summary.sharedSkuCount} 共用
                </span>
              )}
            </button>
          </div>

          {/* Ownership Mode Toggle (for Personal View) OR Snapshot Coverage Summary (for Company View) */}
          {viewMode === 'personal' ? (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="text-slate-500 font-medium">在制抵扣口径:</span>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                <button
                  onClick={() => onUpdateGlobalConfig && onUpdateGlobalConfig({ poOwnershipMode: 'own' })}
                  className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                    globalPoMode === 'own'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="默认仅把本人提报的采购单（及公共单）计入可用在制，他人的在制单仅展示且可在展开行中按单临时借用"
                >
                  各自独立用自己的货（推荐）
                </button>
                <button
                  onClick={() => onUpdateGlobalConfig && onUpdateGlobalConfig({ poOwnershipMode: 'company' })}
                  className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                    globalPoMode === 'company'
                      ? 'bg-violet-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="将公司所有运营的在制采购单统一计入当前可用在制"
                >
                  全司共享在制
                </button>
              </div>
              <label
                className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none px-2 py-1 rounded-lg border border-slate-200 bg-slate-50"
                title="领星中部分直接下达的采购单未关联采购计划（无提报人），默认计入公共可用在制"
              >
                <input
                  type="checkbox"
                  checked={includeUnattributed}
                  onChange={(e) =>
                    onUpdateGlobalConfig && onUpdateGlobalConfig({ includeUnattributedPo: e.target.checked })
                  }
                  className="rounded accent-indigo-600"
                />
                含未标提报人公共单
              </label>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-medium text-slate-700">
                已合并 {companyPortfolio?.summary?.snapshotCount || 0} 份本地缓存快照：
              </span>
              {(companyPortfolio?.snapshotsMeta || []).map((sm) => (
                <button
                  key={sm.key}
                  onClick={() => onSwitchPrincipalOrSite && onSwitchPrincipalOrSite(sm.principalUid, sm.site)}
                  className={`px-2 py-0.5 rounded-full border text-[11px] font-medium transition cursor-pointer ${
                    sm.principalUid === engineResult.principalUid && sm.site === engineResult.marketplaceCode
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                  title={`同步于 ${sm.syncedAt} · ${sm.mskuCount}个MSKU · 点击切换至该视角`}
                >
                  {sm.principalName}·{sm.siteName} ({sm.localSkuCount})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Company vs Own vs Other Inventory Pool Breakdown Bar */}
        {viewMode === 'personal' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                全司在制总池: <strong className="text-slate-900">{engineResult.summary.totalPoCompanyUnits.toLocaleString()}</strong> 件
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                本人({principalName})在制: <strong>{engineResult.summary.totalPoOwnUnits.toLocaleString()}</strong> 件
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 font-medium">
                他人/跨站在制: <strong>{engineResult.summary.totalPoOtherUnits.toLocaleString()}</strong> 件
                {engineResult.summary.totalPoBorrowedUnits > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded bg-violet-600 text-white text-[10px]">
                    已借用 {engineResult.summary.totalPoBorrowedUnits.toLocaleString()}
                  </span>
                )}
              </span>
              {engineResult.summary.totalPoUnattributedUnits > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
                  公共/未标提报人: <strong className="text-slate-800">{engineResult.summary.totalPoUnattributedUnits.toLocaleString()}</strong> 件
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {globalPoMode === 'own'
                ? '独立核算中：他人货默认不抵扣你的采购需求；如需临时借用别人某批在制，展开对应 SKU 勾选「临时借用此单」即可实时重算'
                : '全司共享中：已将本人、公共及他人在制统一抵扣，建议配合「全司跨站联合汇总」核对跨运营总需求'}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                全司本地SKU: <strong className="text-slate-900">{companyPortfolio?.summary?.totalSkus || 0}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 font-medium">
                跨运营/跨站共用: <strong>{companyPortfolio?.summary?.sharedSkuCount || 0}</strong> 个
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                全司在制合计: <strong>{(companyPortfolio?.summary?.totalCompanyPoUnits || 0).toLocaleString()}</strong> 件
              </span>
              {(companyPortfolio?.summary?.transferOpportunityCount || 0) > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  可内部借货/调拨: <strong>{companyPortfolio.summary.transferOpportunityCount}</strong> 个 SKU
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500">
              提示：如需纳入加拿大站等其他运营的销量与需求，顶部切换该负责人与站点同步一次即自动合并进本汇总表
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* VIEW 1: PERSONAL / ACTIVE OPERATOR INDEPENDENT PURCHASE PLAN          */}
      {/* ===================================================================== */}
      {viewMode === 'personal' && (
        <>
          {/* Filter Toolbar + Budget Summary */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
                {[
                  { id: 'needed', label: '需采购 SKU' },
                  { id: 'urgent', label: '立即/近期下单' },
                  { id: 'cross', label: `含他人货/共用 (${engineResult.summary.crossOwnerSkuCount})` },
                  { id: 'all', label: `全部本地SKU (${engineResult.skuPlans.length})` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setFilterMode(opt.id)}
                    className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                      filterMode === opt.id
                        ? 'bg-white text-amber-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索本地 SKU / 品名 / 供应商 / 提报人..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                <span>
                  SKU: <strong className="text-slate-900">{personalTotals.count}</strong>
                </span>
                <span>
                  总量: <strong className="text-amber-800">{personalTotals.qty.toLocaleString()} 件</strong> ({personalTotals.boxes}箱)
                </span>
                <span>
                  采购预算: <strong className="text-amber-800 text-sm">¥{personalTotals.cny.toLocaleString()}</strong>
                  <span className="text-slate-500 ml-1">(${Math.round(personalTotals.usd).toLocaleString()})</span>
                </span>
              </div>

              <button
                onClick={handleExportPersonal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                导出采购下单表 (CSV)
              </button>
            </div>
          </div>

          {/* Personal Purchase Plan Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-auto max-h-[calc(100vh-290px)] relative">
              <table className="w-full text-xs border-separate border-spacing-0">
                <thead>
                  <tr className="text-slate-600">
                    <th className="w-8 px-2 py-2.5 sticky top-0 bg-slate-100 z-20 border-b border-slate-200"></th>
                    <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">紧急度 / 最晚下单日</th>
                    <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[205px]">本地 SKU / 供应商</th>
                    <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">合计日销 / FBA在库+在途</th>
                    <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[185px]">国内仓 / 在制（本人 vs 他人）</th>
                    <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">覆盖期需求 / 净缺口</th>
                    <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[155px]">交期(天) / MOQ / 单价¥</th>
                    <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[150px]">建议下单量（可改草稿）</th>
                    <th className="text-right px-3 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">预计资金 / 交货日</th>
                  </tr>
                </thead>
                <tbody className="[&_td]:border-b [&_td]:border-slate-100">
                  {filteredPersonal.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="py-10 text-center text-slate-400">
                        当前筛选条件下无采购计划
                      </td>
                    </tr>
                  ) : (
                    filteredPersonal.map((p) => {
                      const isExp = Boolean(expandedSkus[p.localSku]);
                      const sOv = config.skuOverrides?.[p.localSku] || {};
                      const poDraft = config.purchaseDrafts?.[p.localSku];
                      const otherSummaryText = (p.otherOwnersBreakdown || [])
                        .map((o) => `${o.label}${o.site ? `·${o.site}` : ''} ${o.totalQty}`)
                        .join(' / ');
                      const totalOtherPool = p.poOtherQty + p.planOtherQty;

                      return (
                        <React.Fragment key={p.localSku}>
                          <tr className="hover:bg-slate-50/90">
                            <td className="px-2 py-2.5 text-center">
                              <button
                                onClick={() => toggleExpand(p.localSku)}
                                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                title="展开查看关联 MSKU、全司在制拆分与临时借用他人单"
                              >
                                {isExp ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                              </button>
                            </td>
                            <td className="px-2 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                  URGENCY_STYLE[p.poUrgency] || URGENCY_STYLE['暂无需下单']
                                }`}
                              >
                                {p.isOverdueOrder ? `${p.poUrgency}·已超点` : p.poUrgency}
                              </span>
                              <div className="font-semibold text-slate-900 mt-1">
                                {p.latestOrderDate || '-'}
                              </div>
                              {p.firstShortageDate && (
                                <div className="text-[10px] text-red-500">
                                  断供发货日 {p.firstShortageDate}
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="flex items-center gap-2">
                                {p.imageUrl && (
                                  <img
                                    src={p.imageUrl}
                                    alt=""
                                    className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-slate-900">{p.localSku}</span>
                                    {p.hasCrossOwnerPo && (
                                      <span
                                        className="px-1.5 py-0.2 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[10px] font-semibold"
                                        title={
                                          otherSummaryText
                                            ? `存在他人/跨站在制：${otherSummaryText}`
                                            : '其他运营/站点共用此本地 SKU'
                                        }
                                      >
                                        跨运营共用
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[190px]">
                                    {p.productName} · {p.linkedMskus.length}个MSKU
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate max-w-[195px]">
                                    <Factory className="w-3 h-3 inline mr-0.5" />
                                    {p.supplier} ({p.buyer})
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-right tabular-nums">
                              <div className="font-semibold text-slate-900">{p.totalNext30Daily} /天</div>
                              <div className="text-[10px] text-slate-500">
                                架上 {p.totalFbaOnShelf.toLocaleString()} + 途 {p.totalFbaInbound.toLocaleString()}
                              </div>
                              {p.otherPeers.length > 0 && (
                                <div
                                  className="text-[10px] text-violet-600 mt-0.5"
                                  title={p.otherPeers
                                    .map((op) => `${op.principalName}·${op.siteName}: 需求${op.demandInPoHorizon}件`)
                                    .join('；')}
                                >
                                  另 {p.otherPeers.length} 个跨站需求 {p.otherPeersDemandInHorizon.toLocaleString()}
                                </div>
                              )}
                            </td>

                            {/* Own vs Other vs Company PO Column */}
                            <td className="px-2 py-2.5 text-right tabular-nums">
                              <div className="text-slate-800">
                                仓 <strong>{p.localReady.toLocaleString()}</strong>
                                {p.overseaValid + p.awdValid > 0 && (
                                  <span className="text-sky-600 text-[10px] ml-1">
                                    +外{(p.overseaValid + p.awdValid).toLocaleString()}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] mt-0.5 flex items-center justify-end gap-1 flex-wrap">
                                <span
                                  className="font-semibold text-emerald-700"
                                  title={`本人(${principalName})名下待到货在制 ${p.poOwnQty} 件`}
                                >
                                  本人制 {p.poOwnQty.toLocaleString()}
                                </span>
                                {p.poUnattributedQty > 0 && (
                                  <span
                                    className="text-[10px] text-slate-500"
                                    title={`未标提报人公共单/SCM差额 ${p.poUnattributedQty} 件（${includeUnattributed ? '已计入' : '未计入'}）`}
                                  >
                                    +公{p.poUnattributedQty.toLocaleString()}
                                  </span>
                                )}
                                {p.poBorrowedQty > 0 && (
                                  <span
                                    className="px-1 py-0.2 rounded bg-violet-100 text-violet-800 text-[10px] font-semibold"
                                    title="已借用/共享计入的他人采购在制与计划"
                                  >
                                    +借{p.poBorrowedQty.toLocaleString()}
                                  </span>
                                )}
                              </div>
                              {(totalOtherPool > 0 || p.poCompanyTotal !== p.poInTransit || p.poPlan > 0) && (
                                <div className="text-[10px] mt-0.5 flex items-center justify-end gap-1.5 flex-wrap">
                                  {totalOtherPool > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpand(p.localSku)}
                                      className={`px-1.5 py-0.2 rounded border cursor-pointer transition ${
                                        p.poExcludedOtherQty > 0 && p.rawPoShortfall > 0
                                          ? 'bg-violet-50 text-violet-700 border-violet-300 hover:bg-violet-100 font-semibold'
                                          : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                                      }`}
                                      title={`他人/跨站货：${otherSummaryText || totalOtherPool + '件'}（点击展开查看并可按单借用）`}
                                    >
                                      他人 {totalOtherPool.toLocaleString()}
                                      {p.poExcludedOtherQty > 0 && p.rawPoShortfall > 0 ? '·可借' : ''}
                                    </button>
                                  )}
                                  <span className="text-slate-400">
                                    全司 {(p.poCompanyTotal + p.planCompanyTotal).toLocaleString()}
                                  </span>
                                </div>
                              )}
                            </td>

                            <td className="px-2 py-2.5 text-right tabular-nums">
                              <div className="text-slate-800">{p.demandInPoHorizon.toLocaleString()} 件</div>
                              <div
                                className={`text-[10px] font-semibold ${
                                  p.rawPoShortfall > 0 ? 'text-red-600' : 'text-emerald-600'
                                }`}
                              >
                                净缺口 {p.rawPoShortfall.toLocaleString()}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                可用 {p.availableInPoHorizon.toLocaleString()}
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="5"
                                  max="120"
                                  value={sOv.factoryLeadDays ?? p.factoryLeadDays}
                                  onChange={(e) =>
                                    onUpdateSkuOverride(p.localSku, {
                                      factoryLeadDays: Math.max(1, Number(e.target.value) || 30),
                                    })
                                  }
                                  className="w-11 px-1 py-1 border border-slate-200 rounded text-center tabular-nums"
                                  title="工厂生产交期（天）"
                                />
                                <input
                                  type="number"
                                  min="0"
                                  step="50"
                                  value={sOv.moq ?? p.moq}
                                  onChange={(e) =>
                                    onUpdateSkuOverride(p.localSku, {
                                      moq: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-14 px-1 py-1 border border-slate-200 rounded text-center tabular-nums"
                                  title="工厂最小起订量 (MOQ)"
                                />
                                <input
                                  type="number"
                                  min="1"
                                  step="0.5"
                                  value={sOv.unitCostCny ?? p.unitCostCny}
                                  onChange={(e) =>
                                    onUpdateSkuOverride(p.localSku, {
                                      unitCostCny: Math.max(0.1, Number(e.target.value) || 1),
                                    })
                                  }
                                  className="w-14 px-1 py-1 border border-slate-200 rounded text-center tabular-nums"
                                  title="含税采购单价 (CNY)"
                                />
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                交期(天) / MOQ / 单价¥ · 箱规 {p.boxPcs}
                              </div>
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="0"
                                  step={p.boxPcs}
                                  value={poDraft?.qty ?? p.finalPoQty}
                                  onChange={(e) =>
                                    onUpdatePurchaseDraft(p.localSku, {
                                      qty: e.target.value === '' ? undefined : Number(e.target.value),
                                    })
                                  }
                                  className={`w-20 px-2 py-1 rounded border text-xs font-bold tabular-nums ${
                                    p.isPoDraftEdited
                                      ? 'border-amber-500 bg-amber-50 text-amber-900'
                                      : 'border-slate-300 text-slate-900'
                                  }`}
                                />
                                <span className="text-[11px] text-slate-500">{p.finalBoxes}箱</span>
                                {p.isPoDraftEdited && (
                                  <button
                                    onClick={() => onUpdatePurchaseDraft(p.localSku, null)}
                                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                    title="恢复系统建议下单量"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              {p.isPoDraftEdited && (
                                <div className="text-[10px] text-amber-700 mt-0.5">
                                  系统原建议 {p.suggestedPoQty.toLocaleString()} 件
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                              <div className="font-bold text-amber-800">
                                ¥{p.estAmountCny.toLocaleString()}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                今日下单 → {p.expectedReadyDate} 交货
                              </div>
                            </td>
                          </tr>

                          {/* Expanded Details: Linked MSKUs + Cross-Site Peers + Company PO Split & Borrowing */}
                          {isExp && (
                            <tr className="bg-amber-50/30">
                              <td colSpan="9" className="px-5 py-3.5">
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                  {/* Left (5 cols): Linked MSKUs + Other Cached Operators/Sites */}
                                  <div className="lg:col-span-5 space-y-3">
                                    <div className="bg-white rounded-lg border border-amber-100 p-3">
                                      <div className="text-[11px] font-semibold text-slate-700 mb-2">
                                        关联{siteName}站 FBA MSKU（{principalName} 名下）
                                      </div>
                                      <div className="space-y-1.5">
                                        {p.linkedMskus.map((lm) => (
                                          <div
                                            key={lm.msku}
                                            className="flex items-center justify-between text-[11px] py-1 border-b border-slate-100 last:border-0"
                                          >
                                            <div>
                                              <button
                                                onClick={() => onSelectMskuForSim(lm.msku)}
                                                className="font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                                              >
                                                {lm.msku} <LineChart className="w-3 h-3" />
                                              </button>
                                              <span className="ml-1.5 text-slate-400">{lm.storeName}</span>
                                            </div>
                                            <div className="flex items-center gap-3 tabular-nums">
                                              <span>日销 {lm.next30Avg}</span>
                                              <span>架上 {lm.onShelf} / 途 {lm.fbaInbound}</span>
                                              <span className="font-semibold text-slate-700">DOS {lm.currentDos}天</span>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>

                                    {p.otherPeers.length > 0 && (
                                      <div className="bg-violet-50/70 rounded-lg border border-violet-200 p-3">
                                        <div className="text-[11px] font-semibold text-violet-900 mb-1.5 flex items-center gap-1.5">
                                          <Users className="w-3.5 h-3.5 text-violet-600" />
                                          其他已同步运营/站点也在售此本地 SKU（注意共享国内现货）
                                        </div>
                                        <div className="space-y-1.5">
                                          {p.otherPeers.map((peer) => (
                                            <div
                                              key={peer.key}
                                              className="flex items-center justify-between text-[11px] bg-white rounded px-2.5 py-1.5 border border-violet-100"
                                            >
                                              <div className="flex items-center gap-1.5">
                                                <span className="font-semibold text-violet-800">
                                                  {peer.principalName} · {peer.siteName}站
                                                </span>
                                                <span className="text-[10px] text-slate-400">
                                                  ({peer.mskuCount}个MSKU)
                                                </span>
                                              </div>
                                              <div className="flex items-center gap-2.5 tabular-nums text-slate-600">
                                                <span>日销 {peer.totalNext30Daily}</span>
                                                <span className="font-semibold text-violet-700">
                                                  同期需求 {peer.demandInPoHorizon.toLocaleString()}件
                                                </span>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Right (7 cols): Full Company POs & Plans with Own/Other badges + Per-PO Borrow Checkboxes */}
                                  <div className="lg:col-span-7 bg-white rounded-lg border border-amber-100 p-3 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="text-[11px] font-semibold text-slate-800">
                                        全司在制采购单与采购计划明细（全司 {(p.poCompanyTotal + p.planCompanyTotal).toLocaleString()} = 本人 {(p.poOwnQty + p.planOwnQty).toLocaleString()} + 他人 {totalOtherPool.toLocaleString()}
                                        {p.poUnattributedQty + p.planUnattributedQty > 0
                                          ? ` + 公共 ${(p.poUnattributedQty + p.planUnattributedQty).toLocaleString()}`
                                          : ''}
                                        ）
                                      </div>
                                      {totalOtherPool > 0 && p.effectivePoMode === 'own' && (
                                        <div className="flex items-center gap-1.5">
                                          {p.poExcludedOtherQty > 0 ? (
                                            <button
                                              type="button"
                                              onClick={() => handleToggleBorrowAllForSku(p, true)}
                                              className="px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-medium cursor-pointer"
                                            >
                                              全部临时借用他人货 (+{totalOtherPool.toLocaleString()})
                                            </button>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => handleToggleBorrowAllForSku(p, false)}
                                              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-medium cursor-pointer"
                                            >
                                              取消借用他人货
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {p.openPurchaseOrders.length === 0 && p.openPurchasePlans.length === 0 ? (
                                      <div className="text-[11px] text-slate-400">当前无待到货采购单与待审批采购计划</div>
                                    ) : (
                                      <div className="space-y-1.5">
                                        {p.openPurchaseOrders.map((po) => (
                                          <div
                                            key={po.poKey}
                                            className={`flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-2 rounded-lg border ${
                                              po.ownerType === 'own'
                                                ? 'bg-emerald-50/35 border-emerald-100'
                                                : po.isBorrowed
                                                ? 'bg-violet-50/70 border-violet-300'
                                                : po.ownerType === 'other'
                                                ? 'bg-slate-50/80 border-slate-200'
                                                : 'bg-slate-50/50 border-slate-200'
                                            }`}
                                          >
                                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                              <OwnerBadge
                                                ownerType={po.ownerType}
                                                ownerLabel={po.ownerLabel}
                                                isSameOwnerOtherSite={po.isSameOwnerOtherSite}
                                              />
                                              <span className="font-semibold text-slate-800">{po.order_sn}</span>
                                              {po.plan_sn && (
                                                <span className="text-[10px] text-slate-400">({po.plan_sn})</span>
                                              )}
                                              <span className="text-slate-500">{po.warehouse}</span>
                                              {po.seller_name && (
                                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-600">
                                                  {po.seller_name}
                                                </span>
                                              )}
                                              {po.remark && (
                                                <span
                                                  className="text-[10px] text-slate-400 truncate max-w-[200px]"
                                                  title={po.remark}
                                                >
                                                  备注: {po.remark}
                                                </span>
                                              )}
                                            </div>

                                            <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                                              <span
                                                className={`font-bold ${
                                                  po.isIncluded ? 'text-amber-700' : 'text-slate-400 line-through'
                                                }`}
                                                title={po.isIncluded ? '已计入当前可用在制' : '他人货，未计入本人可用在制'}
                                              >
                                                待到 {po.qty_remaining.toLocaleString()}件
                                              </span>
                                              <span className="text-slate-500">预计 {po.expect_date}</span>

                                              {po.ownerType === 'other' && p.effectivePoMode === 'own' && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleToggleBorrowKey(p.localSku, po.poKey)}
                                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer transition ${
                                                    po.isExplicitlyBorrowed
                                                      ? 'bg-violet-600 text-white border-violet-600'
                                                      : 'bg-white text-violet-700 border-violet-300 hover:bg-violet-50'
                                                  }`}
                                                  title="勾选后将本张他人在制单临时借用并计入你的可用供给"
                                                >
                                                  {po.isExplicitlyBorrowed ? (
                                                    <CheckSquare className="w-3 h-3" />
                                                  ) : (
                                                    <Square className="w-3 h-3" />
                                                  )}
                                                  {po.isExplicitlyBorrowed ? '已借用此单' : '临时借用此单'}
                                                </button>
                                              )}
                                              {po.ownerType === 'other' && p.effectivePoMode === 'company' && (
                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 font-medium">
                                                  共享已计入
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        ))}

                                        {p.openPurchasePlans.map((pl) => (
                                          <div
                                            key={pl.planKey}
                                            className={`flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-2 rounded-lg border border-dashed ${
                                              pl.ownerType === 'own'
                                                ? 'bg-emerald-50/25 border-emerald-200'
                                                : pl.isBorrowed
                                                ? 'bg-violet-50/70 border-violet-300'
                                                : 'bg-slate-50/60 border-slate-200'
                                            }`}
                                          >
                                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                              <span className="px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold">
                                                计划·{pl.status}
                                              </span>
                                              <OwnerBadge
                                                ownerType={pl.ownerType}
                                                ownerLabel={pl.ownerLabel}
                                                isSameOwnerOtherSite={pl.isSameOwnerOtherSite}
                                              />
                                              <span className="font-semibold text-slate-800">{pl.plan_sn}</span>
                                              {pl.seller_name && (
                                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-600">
                                                  {pl.seller_name}
                                                </span>
                                              )}
                                              {pl.remark && (
                                                <span
                                                  className="text-[10px] text-slate-400 truncate max-w-[190px]"
                                                  title={pl.remark}
                                                >
                                                  备注: {pl.remark}
                                                </span>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                                              <span
                                                className={`font-bold ${
                                                  pl.isIncluded ? 'text-sky-700' : 'text-slate-400 line-through'
                                                }`}
                                              >
                                                计划 {pl.qty.toLocaleString()}件
                                              </span>
                                              {pl.expect_date && (
                                                <span className="text-slate-500">预计 {pl.expect_date}</span>
                                              )}
                                              {pl.ownerType === 'other' && p.effectivePoMode === 'own' && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleToggleBorrowKey(p.localSku, pl.planKey)}
                                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                                                    pl.isExplicitlyBorrowed
                                                      ? 'bg-violet-600 text-white border-violet-600'
                                                      : 'bg-white text-violet-700 border-violet-300 hover:bg-violet-50'
                                                  }`}
                                                >
                                                  {pl.isExplicitlyBorrowed ? (
                                                    <CheckSquare className="w-3 h-3" />
                                                  ) : (
                                                    <Square className="w-3 h-3" />
                                                  )}
                                                  {pl.isExplicitlyBorrowed ? '已借用' : '临时借用'}
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {p.poUnlinkedDiff > 0 && (
                                      <div className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                                        注：领星 SCM 汇总在途比明细分单多出 <strong>{p.poUnlinkedDiff.toLocaleString()} 件</strong>（归入公共/未关联在途）。建议点击右上角「获取最新数据」同步完整采购单明细（已修复多品采购单截断问题）。
                                      </div>
                                    )}

                                    {p.warehouses.length > 0 && (
                                      <div className="pt-1 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] text-slate-400">国内/海外现货仓（共享池）:</span>
                                        {p.warehouses.map((w, idx) => (
                                          <span
                                            key={idx}
                                            className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700"
                                          >
                                            {w.wh_name}: 可用 {w.available} (库龄{w.avg_age}天)
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: COMPANY-WIDE CROSS-SITE / CROSS-OPERATOR MERGED SUMMARY       */}
      {/* ===================================================================== */}
      {viewMode === 'company' && (
        <>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
                {[
                  {
                    id: 'shared',
                    label: `跨运营/跨站共用 (${companyPortfolio?.summary?.sharedSkuCount || 0})`,
                  },
                  {
                    id: 'transfer',
                    label: `可内部借货调拨 (${companyPortfolio?.summary?.transferOpportunityCount || 0})`,
                  },
                  {
                    id: 'needed',
                    label: `全司需采购 (${companyPortfolio?.summary?.needPoCount || 0})`,
                  },
                  {
                    id: 'all',
                    label: `全司全部 SKU (${companyPortfolio?.summary?.totalSkus || 0})`,
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setCompanyFilterMode(opt.id)}
                    className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                      companyFilterMode === opt.id
                        ? 'bg-white text-violet-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索 SKU / 运营姓名 / 站点 / 供应商..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="flex items-center gap-3 bg-violet-50 border border-violet-200 rounded-lg px-3 py-1.5">
                <span>
                  SKU: <strong className="text-slate-900">{companyTotals.count}</strong>
                </span>
                <span>
                  全司建议采购: <strong className="text-violet-800">{companyTotals.qty.toLocaleString()} 件</strong> ({companyTotals.boxes}箱)
                </span>
                <span>
                  预算: <strong className="text-violet-800 text-sm">¥{companyTotals.cny.toLocaleString()}</strong>
                </span>
              </div>
              <button
                onClick={handleExportCompany}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                导出全司联合汇总表 (CSV)
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-auto max-h-[calc(100vh-290px)] relative">
              <table className="w-full text-xs border-separate border-spacing-0">
                <thead>
                  <tr className="text-slate-600">
                    <th className="w-8 px-2 py-2.5 sticky top-0 bg-slate-100 z-20 border-b border-slate-200"></th>
                    <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">全司紧急度 / 最晚下单</th>
                    <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[230px]">本地 SKU / 涉及运营与站点</th>
                    <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">全司日销 / FBA总盘</th>
                    <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[230px]">公司总货池（自己 vs 别人）</th>
                    <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">全司覆盖期需求 / 净缺口</th>
                    <th className="text-right px-3 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">全司联合建议下单 / 资金</th>
                  </tr>
                </thead>
                <tbody className="[&_td]:border-b [&_td]:border-slate-100">
                  {filteredCompany.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="py-10 text-center text-slate-400">
                        当前筛选条件下无匹配的本地 SKU
                      </td>
                    </tr>
                  ) : (
                    filteredCompany.map((p) => {
                      const expKey = `comp__${p.localSku}`;
                      const isExp = Boolean(expandedSkus[expKey]);
                      return (
                        <React.Fragment key={p.localSku}>
                          <tr className={`hover:bg-slate-50/90 ${p.involvesCurrentOperator ? 'bg-indigo-50/15' : ''}`}>
                            <td className="px-2 py-2.5 text-center">
                              <button
                                onClick={() => toggleExpand(expKey)}
                                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                title="展开查看各运营独立需求/富余对比与全司在制单明细"
                              >
                                {isExp ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                              </button>
                            </td>
                            <td className="px-2 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                  URGENCY_STYLE[p.poUrgency] || URGENCY_STYLE['暂无需下单']
                                }`}
                              >
                                {p.isOverdueOrder ? `${p.poUrgency}·已超点` : p.poUrgency}
                              </span>
                              <div className="font-semibold text-slate-900 mt-1">
                                {p.latestOrderDate || '-'}
                              </div>
                              {p.canInternalTransfer && (
                                <span className="inline-flex items-center gap-0.5 mt-0.5 px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                  <ArrowLeftRight className="w-2.5 h-2.5" /> 可内部调拨
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2.5">
                              <div className="flex items-start gap-2">
                                {p.imageUrl && (
                                  <img
                                    src={p.imageUrl}
                                    alt=""
                                    className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0 mt-0.5"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-slate-900">{p.localSku}</span>
                                    {p.isSharedSku && (
                                      <span className="px-1.5 py-0.2 rounded bg-violet-100 text-violet-700 text-[10px] font-semibold">
                                        共用SKU
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[210px]">
                                    {p.productName} · {p.supplier}
                                  </div>
                                  <div className="flex flex-wrap gap-1 mt-1">
                                    {p.operators.map((op) => (
                                      <span
                                        key={op.key}
                                        className={`text-[10px] px-1.5 py-0.2 rounded border font-medium ${
                                          op.isCurrentOperator
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-slate-100 text-slate-700 border-slate-200'
                                        }`}
                                      >
                                        {op.principalName}·{op.siteName}
                                      </span>
                                    ))}
                                    {p.externalPoOwners.map((ex, i) => (
                                      <span
                                        key={`ex-${i}`}
                                        className="text-[10px] px-1.5 py-0.2 rounded border border-dashed border-violet-300 bg-violet-50 text-violet-700 font-medium"
                                        title="该运营有此 SKU 的在制采购单，但尚未在本工作台缓存其站点快照"
                                      >
                                        +{ex.name}{ex.site ? `·${ex.site}` : ''}(在制{ex.totalQty})
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-right tabular-nums">
                              <div className="font-semibold text-slate-900">{p.totalNext30Daily} /天</div>
                              <div className="text-[10px] text-slate-500">
                                架上 {p.totalFbaOnShelf.toLocaleString()} + 途 {p.totalFbaInbound.toLocaleString()}
                              </div>
                            </td>

                            {/* Full Company Pool Split by Owner */}
                            <td className="px-2 py-2.5 text-right tabular-nums">
                              <div className="text-slate-800">
                                国内仓 <strong>{p.localReady.toLocaleString()}</strong> · 全司在制{' '}
                                <strong className="text-indigo-700">
                                  {(p.poCompanyTotal + p.planCompanyTotal).toLocaleString()}
                                </strong>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center justify-end gap-1">
                                {p.ownersPool.length === 0 ? (
                                  <span className="text-[10px] text-slate-400">无在制采购单</span>
                                ) : (
                                  p.ownersPool.map((ow, idx) => (
                                    <span
                                      key={idx}
                                      className={`text-[10px] px-1.5 py-0.2 rounded border font-medium ${
                                        ow.isCurrentUser
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : ow.name === '公共/未标提报人'
                                          ? 'bg-slate-100 text-slate-600 border-slate-200'
                                          : 'bg-violet-50 text-violet-700 border-violet-200'
                                      }`}
                                    >
                                      {ow.isCurrentUser ? '本人·' : ''}
                                      {ow.name}
                                      {ow.site ? `(${ow.site})` : ''} {ow.totalQty.toLocaleString()}
                                    </span>
                                  ))
                                )}
                              </div>
                            </td>

                            <td className="px-2 py-2.5 text-right tabular-nums">
                              <div className="text-slate-800">{p.demandInPoHorizon.toLocaleString()} 件</div>
                              <div
                                className={`text-[10px] font-semibold ${
                                  p.rawPoShortfall > 0 ? 'text-red-600' : 'text-emerald-600'
                                }`}
                              >
                                全司净缺口 {p.rawPoShortfall.toLocaleString()}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                全司可用 {p.availableInPoHorizon.toLocaleString()}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                              <div className="font-bold text-violet-800 text-sm">
                                {p.suggestedPoQty.toLocaleString()} 件{' '}
                                <span className="text-[11px] font-normal text-slate-500">({p.suggestedBoxes}箱)</span>
                              </div>
                              <div className="text-[11px] font-semibold text-amber-800">
                                ¥{p.estAmountCny.toLocaleString()}
                              </div>
                            </td>
                          </tr>

                          {isExp && (
                            <tr className="bg-violet-50/30">
                              <td colSpan="7" className="px-5 py-3.5">
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                  {/* Left: Operator-by-Operator Demand vs Own PO Comparison */}
                                  <div className="lg:col-span-6 bg-white rounded-lg border border-violet-100 p-3">
                                    <div className="text-[11px] font-semibold text-slate-800 mb-2">
                                      各运营 / 各站点独立需求与自有在制对比（便于决定谁需补单、谁有余货可借）
                                    </div>
                                    <table className="w-full text-[11px]">
                                      <thead>
                                        <tr className="text-slate-500 border-b border-slate-100">
                                          <th className="text-left py-1 font-medium">运营 / 站点</th>
                                          <th className="text-right py-1 font-medium">日销</th>
                                          <th className="text-right py-1 font-medium">覆盖期需求</th>
                                          <th className="text-right py-1 font-medium">自有在制</th>
                                          <th className="text-right py-1 font-medium">自有余缺（不含现货）</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100 tabular-nums">
                                        {p.operators.map((op) => (
                                          <tr key={op.key}>
                                            <td className="py-1.5">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onSwitchPrincipalOrSite &&
                                                  onSwitchPrincipalOrSite(op.principalUid, op.site)
                                                }
                                                className="font-semibold text-indigo-700 hover:underline cursor-pointer"
                                                title="点击切换顶部视角至此运营与站点"
                                              >
                                                {op.principalName} · {op.siteName}站
                                              </button>
                                              {op.isCurrentOperator && (
                                                <span className="ml-1 text-[10px] px-1 rounded bg-emerald-100 text-emerald-700">
                                                  当前视角
                                                </span>
                                              )}
                                              <div className="text-[10px] text-slate-400">
                                                架上 {op.totalFbaOnShelf} / 途 {op.totalFbaInbound} · {op.mskuCount}个MSKU
                                              </div>
                                            </td>
                                            <td className="py-1.5 text-right">{op.totalNext30Daily}</td>
                                            <td className="py-1.5 text-right font-medium text-slate-800">
                                              {op.demandInPoHorizon.toLocaleString()}
                                            </td>
                                            <td className="py-1.5 text-right font-semibold text-emerald-700">
                                              {op.ownPipeline.toLocaleString()}
                                            </td>
                                            <td className="py-1.5 text-right font-semibold">
                                              {op.ownSurplus > 0 ? (
                                                <span className="text-emerald-600">富余 +{op.ownSurplus.toLocaleString()}</span>
                                              ) : op.ownGap > 0 ? (
                                                <span className="text-red-600">缺口 -{op.ownGap.toLocaleString()}</span>
                                              ) : (
                                                <span className="text-slate-400">平衡</span>
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                        {p.externalPoOwners.map((ex, i) => (
                                          <tr key={`exrow-${i}`} className="bg-violet-50/40">
                                            <td className="py-1.5">
                                              <span className="font-semibold text-violet-800">
                                                {ex.name}
                                                {ex.site ? ` · ${ex.site}站` : ''}
                                              </span>
                                              <div className="text-[10px] text-violet-500">
                                                尚未同步该运营/站点快照（仅显示其在制单）
                                              </div>
                                            </td>
                                            <td className="py-1.5 text-right text-slate-400">-</td>
                                            <td className="py-1.5 text-right text-slate-400">待同步</td>
                                            <td className="py-1.5 text-right font-semibold text-violet-700">
                                              {ex.totalQty.toLocaleString()}
                                            </td>
                                            <td className="py-1.5 text-right text-violet-600">在制可参照</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>

                                  {/* Right: Company Deduplicated Open POs & Plans */}
                                  <div className="lg:col-span-6 bg-white rounded-lg border border-violet-100 p-3 space-y-2">
                                    <div className="text-[11px] font-semibold text-slate-800">
                                      全司去重在制采购单与待审批计划（共 {(p.poCompanyTotal + p.planCompanyTotal).toLocaleString()} 件）
                                    </div>
                                    {p.openPurchaseOrders.length === 0 && p.openPurchasePlans.length === 0 ? (
                                      <div className="text-[11px] text-slate-400">当前无在制采购单</div>
                                    ) : (
                                      <div className="space-y-1.5">
                                        {p.openPurchaseOrders.map((po) => (
                                          <div
                                            key={po.poKey}
                                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded border border-slate-100 bg-slate-50/60"
                                          >
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <OwnerBadge
                                                ownerType={po.ownerType}
                                                ownerLabel={po.ownerLabel}
                                                isSameOwnerOtherSite={po.isSameOwnerOtherSite}
                                              />
                                              <span className="font-semibold text-slate-800">{po.order_sn}</span>
                                              <span className="text-slate-500">{po.warehouse}</span>
                                              {po.remark && (
                                                <span className="text-[10px] text-slate-400 truncate max-w-[160px]" title={po.remark}>
                                                  {po.remark}
                                                </span>
                                              )}
                                            </div>
                                            <div className="tabular-nums">
                                              <strong className="text-amber-700">待到 {po.qty_remaining.toLocaleString()}件</strong>
                                              <span className="ml-2 text-slate-500">预计 {po.expect_date}</span>
                                            </div>
                                          </div>
                                        ))}
                                        {p.openPurchasePlans.map((pl) => (
                                          <div
                                            key={pl.planKey}
                                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded border border-dashed border-sky-200 bg-sky-50/40"
                                          >
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <span className="px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold">
                                                计划·{pl.status}
                                              </span>
                                              <OwnerBadge
                                                ownerType={pl.ownerType}
                                                ownerLabel={pl.ownerLabel}
                                                isSameOwnerOtherSite={pl.isSameOwnerOtherSite}
                                              />
                                              <span className="font-semibold text-slate-800">{pl.plan_sn}</span>
                                            </div>
                                            <div className="tabular-nums">
                                              <strong className="text-sky-700">计划 {pl.qty.toLocaleString()}件</strong>
                                              {pl.expect_date && (
                                                <span className="ml-2 text-slate-500">预计 {pl.expect_date}</span>
                                              )}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                    {p.warehouses.length > 0 && (
                                      <div className="pt-1 border-t border-slate-100 flex flex-wrap gap-1.5">
                                        {p.warehouses.map((w, idx) => (
                                          <span
                                            key={idx}
                                            className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700"
                                          >
                                            {w.wh_name}: 可用 {w.available}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
