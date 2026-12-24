import React, { useMemo, useState } from 'react';
import {
  Search,
  AlertTriangle,
  LineChart,
  Download,
  RotateCcw,
  PauseCircle,
  PlayCircle,
  Flame,
} from 'lucide-react';
import { downloadCsv } from '../utils/exportCsv';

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

export default function InventoryTableTab({
  engineResult,
  config,
  onUpdateMskuOverride,
  onSelectMskuForSim,
}) {
  const [search, setSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState('all');
  const [sortBy, setSortBy] = useState('vol30_desc');
  const [onlyStockoutFlag, setOnlyStockoutFlag] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = engineResult.mskuResults.filter((r) => {
      if (q) {
        const hay = `${r.msku} ${r.raw.asin} ${r.raw.local_sku} ${r.raw.product_name} ${r.raw.store_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (onlyStockoutFlag && !r.raw.sales.stockout_flag) return false;
      if (healthFilter === 'risk') {
        if (!['stockout', 'critical', 'low'].includes(r.health.key)) return false;
      } else if (healthFilter === 'healthy') {
        if (r.health.key !== 'healthy') return false;
      } else if (healthFilter === 'overstock') {
        if (!['high', 'overstock', 'stagnant'].includes(r.health.key)) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      switch (sortBy) {
        case 'dos_asc':
          return a.currentDos - b.currentDos;
        case 'dos_desc':
          return b.currentDos - a.currentDos;
        case 'daily_desc':
          return b.next30Avg - a.next30Avg;
        case 'shelf_desc':
          return b.raw.inventory.on_shelf - a.raw.inventory.on_shelf;
        case 'vol30_desc':
        default:
          return b.raw.sales.vol_30 - a.raw.sales.vol_30;
      }
    });
    return list;
  }, [engineResult.mskuResults, search, healthFilter, sortBy, onlyStockoutFlag]);

  const handleExport = () => {
    const headers = [
      'MSKU', 'ASIN', '本地SKU', '品名', '店铺', '状态',
      '7天日均', '14天日均', '30天日均', '30天总销', '预期日销(未来30天均)', '是否手动覆写', '断货失真标记',
      'FBA可售', 'FC转运/处理中', '架上合计', 'FBA在途', '海外仓/AWD', '国内本地仓',
      '本人在制', '他人在制', '已借用他人在制', '全司在制合计', '有效计入在制',
      '当前架上DOS(天)', '含在途DOS(天)', '健康状态', '不发预计断货日', '下次建议发货日', '下次建议发货量', '箱规', '物流渠道',
    ];
    const rows = filtered.map((r) => [
      r.msku,
      r.raw.asin,
      r.raw.local_sku,
      r.raw.product_name,
      r.raw.store_name,
      r.raw.status_text,
      r.raw.sales.avg_7,
      r.raw.sales.avg_14,
      r.raw.sales.avg_30,
      r.raw.sales.vol_30,
      r.next30Avg,
      r.hasManualDaily ? '是' : '否',
      r.raw.sales.stockout_flag ? r.raw.sales.stockout_reason : '',
      r.raw.inventory.fba_fulfillable,
      r.raw.inventory.on_shelf - r.raw.inventory.fba_fulfillable,
      r.raw.inventory.on_shelf,
      r.raw.inventory.fba_inbound_total,
      r.raw.inventory.oversea_valid + r.raw.inventory.awd_valid,
      r.raw.inventory.local_valid,
      r.poBreakdown ? r.poBreakdown.poOwnQty : r.raw.inventory.purchase_in_transit,
      r.poBreakdown ? r.poBreakdown.poOtherQty : 0,
      r.poBreakdown ? r.poBreakdown.poBorrowedQty : 0,
      r.poBreakdown ? r.poBreakdown.poCompanyTotal : r.raw.inventory.purchase_in_transit,
      r.poBreakdown ? r.poBreakdown.poEffectiveInTransit : r.raw.inventory.purchase_in_transit,
      r.currentDos,
      r.totalFbaAndInboundDos,
      r.health.label,
      r.firstStockoutDate || '',
      r.nextShipment?.shipDate || '',
      r.nextShipment?.qty || 0,
      r.boxPcs,
      r.channel.name,
    ]);
    downloadCsv(`MSKU销量与全链路库存明细_${engineResult.baseDate}.csv`, headers, rows);
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索 MSKU / ASIN / 本地SKU / 品名..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
            {[
              { id: 'all', label: `全部 (${engineResult.mskuResults.length})` },
              { id: 'risk', label: `缺货/低于30天` },
              { id: 'healthy', label: `30-45天良性` },
              { id: 'overstock', label: `偏高/积压` },
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => setHealthFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  healthFilter === opt.id
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyStockoutFlag}
              onChange={(e) => setOnlyStockoutFlag(e.target.checked)}
              className="rounded accent-amber-600"
            />
            <Flame className="w-3.5 h-3.5 text-amber-600" />
            仅看断货失真项
          </label>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
          >
            <option value="vol30_desc">按近30天销量 ↓</option>
            <option value="daily_desc">按预期日销 ↓</option>
            <option value="dos_asc">按架上DOS 升序（最紧缺在前）</option>
            <option value="dos_desc">按架上DOS 降序（最积压在前）</option>
            <option value="shelf_desc">按架上库存 ↓</option>
          </select>

          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出 CSV
          </button>
        </div>
      </div>

      {/* Main Dense Table with Frozen Sticky Header & Left Column */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-auto max-h-[calc(100vh-215px)] relative">
          <table className="w-full text-xs border-separate border-spacing-0">
            <thead>
              <tr className="text-slate-600">
                <th className="text-left px-3 py-2.5 font-semibold sticky top-0 left-0 bg-slate-100 z-30 min-w-[230px] border-b border-r border-slate-200">
                  MSKU / 本地SKU / 店铺
                </th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[105px] border-b border-slate-200">
                  7d / 14d / 30d日均
                </th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[140px] border-b border-slate-200">
                  预期日销（支持覆写）
                </th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[115px] border-b border-slate-200">
                  FBA架上<br />
                  <span className="text-[10px] font-normal text-slate-400">可售 + FC转运</span>
                </th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[85px] border-b border-slate-200">
                  FBA在途
                </th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[110px] border-b border-slate-200">
                  国内仓 / 采购在制
                </th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[95px] border-b border-slate-200">
                  架上DOS / 健康
                </th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[155px] border-b border-slate-200">
                  5仓物流模板 / 箱规
                </th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[115px] border-b border-slate-200">
                  下批发货建议
                </th>
                <th className="text-center px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 min-w-[95px] border-b border-slate-200">
                  操作
                </th>
              </tr>
            </thead>
            <tbody className="[&_td]:border-b [&_td]:border-slate-100">
              {filtered.map((r) => {
                const ov = config.mskuOverrides?.[r.msku] || {};
                const fcReserve = r.raw.inventory.on_shelf - r.raw.inventory.fba_fulfillable;
                return (
                  <tr
                    key={r.msku}
                    className={`hover:bg-slate-50/90 transition ${r.skipReplenish ? 'opacity-55 bg-slate-50/50' : ''}`}
                  >
                    {/* MSKU Info */}
                    <td className="px-3 py-2.5 sticky left-0 bg-white z-10 border-r border-b border-slate-100">
                      <div className="flex items-start gap-2">
                        {r.raw.image_url ? (
                          <img
                            src={r.raw.image_url}
                            alt=""
                            className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0 bg-slate-50"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded bg-slate-100 border border-slate-200 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => onSelectMskuForSim(r.msku)}
                              className="font-semibold text-indigo-700 hover:underline truncate max-w-[165px] cursor-pointer text-left"
                              title={r.msku}
                            >
                              {r.msku}
                            </button>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                              {r.raw.store_name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[195px]">
                            {r.raw.local_sku} · {r.raw.product_name || r.raw.asin}
                          </div>
                          {r.raw.sales.stockout_flag && (
                            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-red-600 font-medium">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[180px]" title={r.raw.sales.stockout_reason}>
                                {r.raw.sales.stockout_reason}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Historical Sales */}
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      <div className="text-slate-800 font-medium">
                        {r.raw.sales.avg_7} / {r.raw.sales.avg_14} / {r.raw.sales.avg_30}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        30d总销 {r.raw.sales.vol_30.toLocaleString()}
                      </div>
                    </td>

                    {/* Editable Forecast Daily Sales */}
                    <td className="px-2 py-2.5">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          placeholder={String(r.rawWeightedDaily)}
                          value={ov.manualDailySales ?? ''}
                          onChange={(e) =>
                            onUpdateMskuOverride(r.msku, {
                              manualDailySales: e.target.value === '' ? undefined : Number(e.target.value),
                            })
                          }
                          className={`w-16 px-1.5 py-1 text-xs rounded border tabular-nums ${
                            r.hasManualDaily
                              ? 'border-indigo-400 bg-indigo-50/50 font-semibold text-indigo-800'
                              : 'border-slate-200 text-slate-700'
                          }`}
                          title="留空则按 7/14/30 天加权自动算；输入数字将覆盖当月基准日销"
                        />
                        {r.hasManualDaily ? (
                          <button
                            onClick={() => onUpdateMskuOverride(r.msku, { manualDailySales: undefined })}
                            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                            title="恢复自动加权日销"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        ) : r.stockoutSuggestedDaily ? (
                          <button
                            onClick={() =>
                              onUpdateMskuOverride(r.msku, { manualDailySales: r.stockoutSuggestedDaily })
                            }
                            className="px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-800 text-[10px] font-medium cursor-pointer"
                            title={`一键采用断货纠偏日销 ${r.stockoutSuggestedDaily}/天`}
                          >
                            纠偏{r.stockoutSuggestedDaily}
                          </button>
                        ) : null}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        未来30d均 <span className="font-semibold text-slate-700">{r.next30Avg}</span>/天
                      </div>
                    </td>

                    {/* FBA On-Shelf */}
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      <div className="font-bold text-slate-900">{r.raw.inventory.on_shelf.toLocaleString()}</div>
                      <div className="text-[10px] text-slate-400">
                        {r.raw.inventory.fba_fulfillable.toLocaleString()} + {fcReserve.toLocaleString()}
                      </div>
                    </td>

                    {/* FBA Inbound */}
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      <div className="font-medium text-indigo-700">
                        {r.raw.inventory.fba_inbound_total.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {r.raw.in_transit_shipments.length} 票在途
                      </div>
                    </td>

                    {/* Local & PO Pipeline (Own vs Other vs Company) */}
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      <div className="text-slate-800">
                        仓 {r.raw.inventory.local_valid.toLocaleString()}
                        {(r.raw.inventory.oversea_valid + r.raw.inventory.awd_valid) > 0 && (
                          <span className="text-sky-600 ml-1">
                            +外{(r.raw.inventory.oversea_valid + r.raw.inventory.awd_valid).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <div
                        className="text-[10px] text-amber-700"
                        title={
                          r.poBreakdown
                            ? `本人 ${r.poBreakdown.poOwnQty} / 他人 ${r.poBreakdown.poOtherQty} / 公共 ${r.poBreakdown.poUnattributedQty} / 全司 ${r.poBreakdown.poCompanyTotal}`
                            : undefined
                        }
                      >
                        可用制 {(r.poBreakdown ? r.poBreakdown.poEffectiveInTransit : r.raw.inventory.purchase_in_transit).toLocaleString()}
                        {r.poBreakdown && r.poBreakdown.poOtherQty > 0 && (
                          <span className="text-violet-600 ml-1">
                            (他{r.poBreakdown.poOtherQty.toLocaleString()})
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Current DOS & Health */}
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                          HEALTH_BADGE[r.health.key]
                        }`}
                      >
                        {r.currentDos}天 · {r.health.label}
                      </span>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        含在途 {r.totalFbaAndInboundDos}天
                      </div>
                    </td>

                    {/* Channel & Box Pcs */}
                    <td className="px-2 py-2.5">
                      <div className="flex items-center gap-1">
                        <select
                          value={ov.channelId || ''}
                          onChange={(e) =>
                            onUpdateMskuOverride(r.msku, {
                              channelId: e.target.value || undefined,
                            })
                          }
                          className="text-[11px] border border-slate-200 rounded px-1.5 py-1 bg-white max-w-[110px] truncate"
                        >
                          <option value="">默认渠道</option>
                          {(config.channels || []).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="1"
                          placeholder={String(r.raw.default_box_pcs)}
                          value={ov.boxPcs ?? ''}
                          onChange={(e) =>
                            onUpdateMskuOverride(r.msku, {
                              boxPcs: e.target.value === '' ? undefined : Math.max(1, Number(e.target.value)),
                            })
                          }
                          className="w-11 px-1 py-1 text-[11px] border border-slate-200 rounded text-center tabular-nums"
                          title="每箱装箱数（箱规）"
                        />
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {r.minTransit}~{r.maxTransit}天到仓 · {r.boxPcs}件/箱
                      </div>
                    </td>

                    {/* Next Recommended Shipment */}
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {r.skipReplenish ? (
                        <span className="text-slate-400">已暂停补货</span>
                      ) : r.nextShipment ? (
                        <div>
                          <div className="font-bold text-indigo-700">
                            {r.nextShipment.qty.toLocaleString()} 件
                          </div>
                          <div
                            className={`text-[10px] ${
                              r.nextShipment.urgency === '立即发货'
                                ? 'text-red-600 font-semibold'
                                : 'text-slate-500'
                            }`}
                          >
                            {r.nextShipment.shipDate} ({r.nextShipment.urgency})
                          </div>
                        </div>
                      ) : (
                        <span className="text-emerald-600 text-[11px]">180天内充足</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="px-2 py-2.5 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => onSelectMskuForSim(r.msku)}
                          className="px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium flex items-center gap-1 cursor-pointer"
                          title="查看 180 天逐日库存推演曲线"
                        >
                          <LineChart className="w-3.5 h-3.5" />
                          推演
                        </button>
                        <button
                          onClick={() =>
                            onUpdateMskuOverride(r.msku, { pauseReplenish: !r.skipReplenish })
                          }
                          className={`p-1 rounded hover:bg-slate-100 cursor-pointer ${
                            r.skipReplenish ? 'text-emerald-600' : 'text-slate-400 hover:text-slate-600'
                          }`}
                          title={r.skipReplenish ? '恢复自动补货计算' : '清仓/暂停补货（不生成发货与采购建议）'}
                        >
                          {r.skipReplenish ? (
                            <PlayCircle className="w-3.5 h-3.5" />
                          ) : (
                            <PauseCircle className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
