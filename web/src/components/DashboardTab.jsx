import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Package,
  Ship,
  ShoppingCart,
  TrendingUp,
  Layers,
  ArrowRight,
  Flame,
  CalendarClock,
} from 'lucide-react';

const HEALTH_BADGE = {
  stockout: 'bg-red-100 text-red-700 border-red-200',
  critical: 'bg-red-50 text-red-700 border-red-200',
  low: 'bg-amber-50 text-amber-700 border-amber-200',
  healthy: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  high: 'bg-sky-50 text-sky-700 border-sky-200',
  overstock: 'bg-purple-50 text-purple-700 border-purple-200',
  stagnant: 'bg-slate-100 text-slate-600 border-slate-200',
  inactive: 'bg-slate-100 text-slate-500 border-slate-200',
};

export default function DashboardTab({
  engineResult,
  config,
  onSelectMskuForSim,
  onNavigate,
  onApplyStockoutFix,
}) {
  const { summary, mskuResults, allShipments, skuPlans } = engineResult;
  const g = config.global;

  const urgentMskus = mskuResults
    .filter((r) => r.health.key === 'stockout' || r.health.key === 'critical' || r.health.key === 'low')
    .sort((a, b) => a.currentDos - b.currentDos)
    .slice(0, 8);

  const stockoutDistorted = mskuResults
    .filter((r) => r.raw.sales.stockout_flag && !r.hasManualDaily);

  const overstockMskus = mskuResults
    .filter((r) => r.health.key === 'overstock' && r.raw.inventory.on_shelf > 100)
    .sort((a, b) => b.raw.inventory.on_shelf - a.raw.inventory.on_shelf)
    .slice(0, 6);

  const urgentShipments = allShipments.filter((s) => s.shipDay <= 14).slice(0, 8);
  const urgentPos = skuPlans.filter((p) => p.poUrgency === '立即下单' || p.poUrgency === '近期排产').slice(0, 8);

  // Distribution bar counts (exact partition of selling MSKUs so bar always sums to 100%)
  const selling = mskuResults.filter((r) => r.next30Avg >= 0.1 || r.raw.sales.vol_30 > 0);
  const distBuckets = [
    { key: 'critical', label: '已断货/高危', count: selling.filter((r) => ['stockout', 'critical'].includes(r.health.key)).length, bar: 'bg-red-500' },
    { key: 'low', label: `偏低(<${g.targetDosMin}天)`, count: selling.filter((r) => r.health.key === 'low').length, bar: 'bg-amber-400' },
    { key: 'healthy', label: `良性(${g.targetDosMin}-${g.targetDosMax}天)`, count: selling.filter((r) => r.health.key === 'healthy').length, bar: 'bg-emerald-500' },
    { key: 'high', label: `略高(${g.targetDosMax}-${g.overstockDos}天)`, count: selling.filter((r) => r.health.key === 'high').length, bar: 'bg-sky-400' },
    { key: 'overstock', label: `积压/极低销(>${g.overstockDos}天)`, count: selling.filter((r) => ['overstock', 'stagnant', 'inactive'].includes(r.health.key)).length, bar: 'bg-purple-500' },
  ];
  const distTotal = Math.max(1, selling.length);

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>30–45天良性达标率</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">{summary.healthyRate}%</span>
            <span className="text-xs text-slate-500">
              ({summary.healthyCount} / {summary.sellingMskus} 在销MSKU)
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            总预期日销 <span className="font-semibold text-slate-700">{summary.totalDailyForecast.toLocaleString()}</span> 件/天
          </div>
        </div>

        <div
          onClick={() => onNavigate('inventory')}
          className="bg-white rounded-xl border border-red-200 p-4 shadow-xs cursor-pointer hover:border-red-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-red-600 font-medium">
            <span>高危断货 / 低于30天</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-red-600">{summary.criticalCount}</span>
            <span className="text-xs text-amber-600 font-medium">+{summary.lowCount} 低于30天</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            另有 <span className="font-semibold text-red-600">{summary.stockoutDistortedCount}</span> 个断货日销失真待纠偏
          </div>
        </div>

        <div
          onClick={() => onNavigate('shipments')}
          className="bg-white rounded-xl border border-indigo-200 p-4 shadow-xs cursor-pointer hover:border-indigo-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-indigo-600 font-medium">
            <span>14天内建议发货批次</span>
            <Ship className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-indigo-700">{summary.urgentShipments14dCount}</span>
            <span className="text-xs text-slate-500">批 (5仓分仓)</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            合计发运 <span className="font-semibold text-slate-700">{summary.urgentShipQty14d.toLocaleString()}</span> 件
          </div>
        </div>

        <div
          onClick={() => onNavigate('purchase')}
          className="bg-white rounded-xl border border-amber-200 p-4 shadow-xs cursor-pointer hover:border-amber-300 transition"
        >
          <div className="flex items-center justify-between text-xs text-amber-700 font-medium">
            <span>工厂急需下单 SKU</span>
            <ShoppingCart className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-700">{summary.urgentPoCount}</span>
            <span className="text-xs text-slate-500">个本地SKU</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            急采预算 <span className="font-semibold text-slate-800">¥{(summary.urgentPoBudgetCny / 10000).toFixed(1)}万</span>
            （全期 ¥{(summary.totalPoBudgetCny / 10000).toFixed(1)}万）
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>全链路总库存水位</span>
            <Layers className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {(summary.totalOnShelfUnits + summary.totalInboundUnits).toLocaleString()}
            </span>
            <span className="text-xs text-slate-500">FBA在库+在途</span>
          </div>
          <div
            className="mt-2 text-xs text-slate-500 flex items-center gap-1.5 flex-wrap"
            title={`全司在制总池 ${summary.totalPoCompanyUnits.toLocaleString()} 件（本人 ${summary.totalPoOwnUnits.toLocaleString()} / 他人 ${summary.totalPoOtherUnits.toLocaleString()} / 公共 ${summary.totalPoUnattributedUnits.toLocaleString()}）`}
          >
            <span>国内仓 {summary.totalLocalUnits.toLocaleString()}</span>
            <span>·</span>
            <span>可用在制 {summary.totalPoInTransitUnits.toLocaleString()}</span>
            {summary.totalPoOtherUnits > 0 && (
              <span className="text-[11px] text-violet-600">
                (他制 {summary.totalPoOtherUnits.toLocaleString()})
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Health Distribution Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">在销 MSKU 架上可售天数 (DOS) 健康分布</h3>
            <p className="text-xs text-slate-500">
              口径：架上库存 = FBA可售 + FC转运/处理中，按未来动态预测日销（含淡旺季与已启用活动）逐日消耗测算
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            {distBuckets.map((b) => (
              <div key={b.key} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${b.bar}`} />
                <span className="text-slate-600">{b.label}</span>
                <span className="font-semibold text-slate-900">{b.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="h-4 w-full rounded-full overflow-hidden flex bg-slate-100">
          {distBuckets.map((b) =>
            b.count > 0 ? (
              <div
                key={b.key}
                style={{ width: `${(b.count / distTotal) * 100}%` }}
                className={`${b.bar} transition-all`}
                title={`${b.label}: ${b.count}个`}
              />
            ) : null
          )}
        </div>
      </div>

      {/* Stockout Velocity Distortion Alert Banner */}
      {stockoutDistorted.length > 0 && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-semibold text-amber-900">
                发现 {summary.stockoutDistortedCount} 个 MSKU 存在「断货/限流导致近期日销失真」
              </h3>
              <span className="text-xs text-amber-700">
                可一键采用历史30/60天纠偏日销，避免低估真实需求导致继续断货
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {stockoutDistorted.map((r) => (
              <div
                key={r.msku}
                className="bg-white rounded-lg border border-amber-200/80 px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onSelectMskuForSim(r.msku)}
                      className="text-xs font-semibold text-indigo-700 hover:underline truncate"
                    >
                      {r.msku}
                    </button>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-50 text-red-600 shrink-0">
                      可售 {r.raw.inventory.fba_fulfillable}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {r.raw.sales.stockout_reason}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    加权日销 {r.rawWeightedDaily} → 建议纠偏{' '}
                    <span className="font-semibold text-amber-700">{r.stockoutSuggestedDaily}/天</span>
                  </div>
                </div>
                <button
                  onClick={() => onApplyStockoutFix(r.msku, r.stockoutSuggestedDaily)}
                  className="shrink-0 px-2.5 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition cursor-pointer"
                >
                  采用纠偏
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Two-Column Action Panels: Urgent Shipments + Urgent Purchase Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Urgent Shipments */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Ship className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-semibold text-slate-800">近期急需海运发货 Top 8（14天内）</h3>
            </div>
            <button
              onClick={() => onNavigate('shipments')}
              className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium cursor-pointer"
            >
              全部发货计划 <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {urgentShipments.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">未来 14 天暂无紧急发货需求</div>
            ) : (
              urgentShipments.map((s) => (
                <div key={s.batchKey} className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onSelectMskuForSim(s.msku)}
                        className="text-xs font-semibold text-slate-900 hover:text-indigo-600 truncate cursor-pointer"
                      >
                        {s.msku}
                      </button>
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {s.storeName}
                      </span>
                      <span
                        className={`text-[11px] px-1.5 py-0.5 rounded font-medium ${
                          s.urgency === '立即发货'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {s.urgency}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>最晚发货 {s.latestShipDate}</span>
                      <span>·</span>
                      <span>国内现货 {s.localReadyNow.toLocaleString()}</span>
                      <span>·</span>
                      <span className={s.supplyShortage > 0 ? 'text-red-600 font-medium' : 'text-emerald-600'}>
                        {s.supplyStatus}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-indigo-700">{s.qty.toLocaleString()} 件</div>
                    <div className="text-[11px] text-slate-500">{s.boxes} 箱 · 5仓错峰</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Urgent Purchase Orders */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-semibold text-slate-800">工厂急需采购下单 Top 8（按本地 SKU 聚合）</h3>
            </div>
            <button
              onClick={() => onNavigate('purchase')}
              className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium cursor-pointer"
            >
              全部采购计划 <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {urgentPos.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">当前暂无急需采购的本地 SKU</div>
            ) : (
              urgentPos.map((p) => (
                <div key={p.localSku} className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">{p.localSku}</span>
                      <span className="text-[11px] text-slate-500 truncate max-w-[140px]">{p.productName}</span>
                      <span
                        className={`text-[11px] px-1.5 py-0.5 rounded font-medium ${
                          p.poUrgency === '立即下单'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {p.isOverdueOrder ? '已超下单点' : p.poUrgency}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>最晚下单 {p.latestOrderDate || '-'}</span>
                      <span>·</span>
                      <span>交期 {p.factoryLeadDays}天</span>
                      <span>·</span>
                      <span>
                        现货 {p.localReady} / 可用制 {p.poInTransit}
                        {p.poOtherQty > 0 ? ` (另他人制 ${p.poOtherQty})` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-amber-700">{p.finalPoQty.toLocaleString()} 件</div>
                    <div className="text-[11px] text-slate-500">
                      约 ¥{(p.estAmountCny / 10000).toFixed(2)}万
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Two Columns: Stockout Risk Watchlist + Overstock Watchlist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-red-500" />
              <h3 className="text-sm font-semibold text-slate-800">断货风险榜（点击直接看 180 天推演曲线）</h3>
            </div>
          </div>
          <div className="overflow-auto max-h-80 relative">
            <table className="w-full text-xs border-separate border-spacing-0">
              <thead className="text-slate-600">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">MSKU</th>
                  <th className="text-right px-2 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">预期日销</th>
                  <th className="text-right px-2 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">架上/在途</th>
                  <th className="text-right px-2 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">架上DOS</th>
                  <th className="text-right px-3 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">不发预计断货日</th>
                </tr>
              </thead>
              <tbody className="[&_td]:border-b [&_td]:border-slate-100">
                {urgentMskus.map((r) => (
                  <tr
                    key={r.msku}
                    onClick={() => onSelectMskuForSim(r.msku)}
                    className="hover:bg-indigo-50/40 cursor-pointer"
                  >
                    <td className="px-3 py-2">
                      <div className="font-medium text-indigo-700">{r.msku}</div>
                      <div className="text-[11px] text-slate-400">{r.raw.local_sku}</div>
                    </td>
                    <td className="px-2 py-2 text-right font-medium">{r.next30Avg}</td>
                    <td className="px-2 py-2 text-right">
                      <span>{r.raw.inventory.on_shelf.toLocaleString()}</span>
                      <span className="text-slate-400"> / {r.raw.inventory.fba_inbound_total.toLocaleString()}</span>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <span className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold ${HEALTH_BADGE[r.health.key]}`}>
                        {r.currentDos}天
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-red-600">
                      {r.firstStockoutDate || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-purple-600" />
              <h3 className="text-sm font-semibold text-slate-800">高库存/积压重点关注（DOS &gt; {g.overstockDos}天）</h3>
            </div>
            <span className="text-xs text-slate-500">建议控制发货节奏或安排秒杀清库</span>
          </div>
          <div className="overflow-auto max-h-80 relative">
            <table className="w-full text-xs border-separate border-spacing-0">
              <thead className="text-slate-600">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">MSKU</th>
                  <th className="text-right px-2 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">预期日销</th>
                  <th className="text-right px-2 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">架上/在途</th>
                  <th className="text-right px-2 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">架上DOS</th>
                  <th className="text-right px-3 py-2 font-semibold sticky top-0 bg-slate-100 z-10 border-b border-slate-200">含在途DOS</th>
                </tr>
              </thead>
              <tbody className="[&_td]:border-b [&_td]:border-slate-100">
                {overstockMskus.map((r) => (
                  <tr
                    key={r.msku}
                    onClick={() => onSelectMskuForSim(r.msku)}
                    className="hover:bg-purple-50/40 cursor-pointer"
                  >
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-800">{r.msku}</div>
                      <div className="text-[11px] text-slate-400">{r.raw.local_sku}</div>
                    </td>
                    <td className="px-2 py-2 text-right">{r.next30Avg}</td>
                    <td className="px-2 py-2 text-right">
                      <span>{r.raw.inventory.on_shelf.toLocaleString()}</span>
                      <span className="text-slate-400"> / {r.raw.inventory.fba_inbound_total.toLocaleString()}</span>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 font-semibold">
                        {r.currentDos}天
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600">{r.totalFbaAndInboundDos}天</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
