import React, { useMemo, useState } from 'react';
import {
  ShoppingCart,
  Download,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Search,
  Factory,
  LineChart,
} from 'lucide-react';
import { downloadCsv } from '../utils/exportCsv';

const URGENCY_STYLE = {
  '立即下单': 'bg-red-50 text-red-700 border-red-200',
  '近期排产': 'bg-amber-50 text-amber-700 border-amber-200',
  '远期备货': 'bg-sky-50 text-sky-700 border-sky-200',
  '暂无需下单': 'bg-slate-100 text-slate-500 border-slate-200',
};

export default function PurchasePlanTab({
  engineResult,
  config,
  onUpdateSkuOverride,
  onUpdatePurchaseDraft,
  onSelectMskuForSim,
}) {
  const [filterMode, setFilterMode] = useState('needed'); // 'needed' | 'urgent' | 'all'
  const [search, setSearch] = useState('');
  const [expandedSkus, setExpandedSkus] = useState({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return engineResult.skuPlans.filter((p) => {
      if (filterMode === 'needed' && p.finalPoQty <= 0) return false;
      if (filterMode === 'urgent' && !['立即下单', '近期排产'].includes(p.poUrgency)) return false;
      if (q) {
        const hay = `${p.localSku} ${p.productName} ${p.supplier} ${p.linkedMskus.map((m) => m.msku).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [engineResult.skuPlans, filterMode, search]);

  const totals = useMemo(() => {
    const qty = filtered.reduce((s, p) => s + p.finalPoQty, 0);
    const boxes = filtered.reduce((s, p) => s + p.finalBoxes, 0);
    const cny = filtered.reduce((s, p) => s + p.estAmountCny, 0);
    const usd = filtered.reduce((s, p) => s + p.estAmountUsd, 0);
    return { count: filtered.length, qty, boxes, cny, usd };
  }, [filtered]);

  const toggleExpand = (sku) => {
    setExpandedSkus((prev) => ({ ...prev, [sku]: !prev[sku] }));
  };

  const handleExport = () => {
    const headers = [
      '紧急度', '最晚下单日', '本地SKU', '品名', '供应商', '采购员', '关联MSKU数', '关联MSKU列表',
      '合计预期日销', 'FBA架上合计', 'FBA在途合计', '国内现货', '海外仓/AWD', '采购在制', '待审批计划',
      '覆盖期内发货需求', '可用供给', '净缺口', '工厂交期(天)', 'MOQ', '箱规',
      '建议采购量(件)', '采购箱数', '含税单价(CNY)', '预计采购金额(CNY)', '预计采购金额(USD)', '预计交货日',
    ];
    const rows = filtered.map((p) => [
      p.isOverdueOrder ? `${p.poUrgency}(已超点)` : p.poUrgency,
      p.latestOrderDate || '',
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
      p.poInTransit,
      p.poPlan,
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
    downloadCsv(`工厂采购下单计划表_${engineResult.baseDate}.csv`, headers, rows);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar + Financial Budget Summary */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
            {[
              { id: 'needed', label: '需采购 SKU' },
              { id: 'urgent', label: '立即/近期下单' },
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
              placeholder="搜索本地 SKU / 品名 / 供应商 / MSKU..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
            <span>
              SKU: <strong className="text-slate-900">{totals.count}</strong>
            </span>
            <span>
              总量: <strong className="text-amber-800">{totals.qty.toLocaleString()} 件</strong> ({totals.boxes}箱)
            </span>
            <span>
              采购预算: <strong className="text-amber-800 text-sm">¥{totals.cny.toLocaleString()}</strong>
              <span className="text-slate-500 ml-1">(${Math.round(totals.usd).toLocaleString()})</span>
            </span>
          </div>

          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出采购下单表 (Excel CSV)
          </button>
        </div>
      </div>

      {/* Purchase Plan Table with Frozen Sticky Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-auto max-h-[calc(100vh-220px)] relative">
          <table className="w-full text-xs border-separate border-spacing-0">
            <thead>
              <tr className="text-slate-600">
                <th className="w-8 px-2 py-2.5 sticky top-0 bg-slate-100 z-20 border-b border-slate-200"></th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">紧急度 / 最晚下单日</th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[200px]">本地 SKU / 供应商</th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">合计日销 / FBA在库+在途</th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">国内仓 / 采购在制+计划</th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">覆盖期需求 / 净缺口</th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[155px]">交期(天) / MOQ / 单价¥</th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200 min-w-[150px]">建议下单量（可改草稿）</th>
                <th className="text-right px-3 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">预计资金 / 交货日</th>
              </tr>
            </thead>
            <tbody className="[&_td]:border-b [&_td]:border-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="9" className="py-10 text-center text-slate-400">
                    当前筛选条件下无采购计划
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const isExp = Boolean(expandedSkus[p.localSku]);
                  const sOv = config.skuOverrides?.[p.localSku] || {};
                  const poDraft = config.purchaseDrafts?.[p.localSku];
                  return (
                    <React.Fragment key={p.localSku}>
                      <tr className="hover:bg-slate-50/90">
                        <td className="px-2 py-2.5 text-center">
                          <button
                            onClick={() => toggleExpand(p.localSku)}
                            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                            title="展开关联 MSKU 与在途采购单明细"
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
                              <div className="font-bold text-slate-900">{p.localSku}</div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                {p.productName} · {p.linkedMskus.length}个MSKU
                              </div>
                              <div className="text-[10px] text-slate-400 truncate max-w-[190px]">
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
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums">
                          <div className="text-slate-800">仓 {p.localReady.toLocaleString()}</div>
                          <div className="text-[10px] text-amber-700">
                            在制 {p.poInTransit.toLocaleString()}
                            {p.poPlan > 0 ? ` + 计划 ${p.poPlan.toLocaleString()}` : ''}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums">
                          <div className="text-slate-800">{p.demandInPoHorizon.toLocaleString()} 件</div>
                          <div className={`text-[10px] font-semibold ${p.rawPoShortfall > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                            净缺口 {p.rawPoShortfall.toLocaleString()}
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

                      {/* Expanded Details: Linked MSKUs + Open POs */}
                      {isExp && (
                        <tr className="bg-amber-50/30">
                          <td colSpan="9" className="px-6 py-3">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              {/* Linked MSKUs */}
                              <div className="bg-white rounded-lg border border-amber-100 p-3">
                                <div className="text-[11px] font-semibold text-slate-700 mb-2">
                                  关联美国站 FBA MSKU（共用本本地 SKU 库存池）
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

                              {/* Open POs & Local Warehouses */}
                              <div className="bg-white rounded-lg border border-amber-100 p-3">
                                <div className="text-[11px] font-semibold text-slate-700 mb-2">
                                  领星在制采购单（待到货）与现货仓明细
                                </div>
                                {p.openPurchaseOrders.length === 0 ? (
                                  <div className="text-[11px] text-slate-400 mb-2">当前无待到货采购单</div>
                                ) : (
                                  <div className="space-y-1 mb-2">
                                    {p.openPurchaseOrders.map((po, idx) => (
                                      <div
                                        key={idx}
                                        className="flex items-center justify-between text-[11px] py-1 border-b border-slate-100"
                                      >
                                        <div>
                                          <span className="font-semibold text-slate-800">{po.order_sn}</span>
                                          <span className="ml-2 text-slate-400">{po.warehouse}</span>
                                        </div>
                                        <div className="tabular-nums">
                                          <span className="font-bold text-amber-700">待到 {po.qty_remaining}件</span>
                                          <span className="ml-2 text-slate-500">预计 {po.expect_date}</span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {p.warehouses.length > 0 && (
                                  <div className="pt-1 flex flex-wrap gap-1.5">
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
    </div>
  );
}
