import React, { useMemo, useState } from 'react';
import {
  Ship,
  Download,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  LineChart,
  Search,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { downloadCsv } from '../utils/exportCsv';

export default function ShipmentPlanTab({
  engineResult,
  config,
  onUpdateShipmentDraft,
  onSelectMskuForSim,
}) {
  const [windowDays, setWindowDays] = useState(30); // 14 | 30 | 60 | 180
  const [search, setSearch] = useState('');
  const [expandedKeys, setExpandedKeys] = useState({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return engineResult.allShipments.filter((s) => {
      if (s.shipDay > windowDays) return false;
      if (q) {
        const hay = `${s.msku} ${s.localSku} ${s.productName} ${s.storeName} ${s.channelName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [engineResult.allShipments, windowDays, search]);

  const totals = useMemo(() => {
    const qty = filtered.reduce((sum, x) => sum + x.qty, 0);
    const boxes = filtered.reduce((sum, x) => sum + x.boxes, 0);
    const shortageBatches = filtered.filter((x) => x.supplyShortage > 0).length;
    return { count: filtered.length, qty, boxes, shortageBatches };
  }, [filtered]);

  const toggleExpand = (key) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExport = () => {
    const headers = [
      '批次键', '紧急度', '计划发货日', '最晚安全发货日', 'MSKU', 'ASIN', '本地SKU', '品名', '店铺',
      '建议发货量(件)', '箱数', '箱规', '物流渠道',
      '仓1(美西)', '仓1预计上架', '仓2(西南)', '仓2预计上架', '仓3(美中)', '仓3预计上架',
      '仓4(美南)', '仓4预计上架', '仓5(美东)', '仓5预计上架',
      '国内现货', '供给校核', '到仓峰值DOS', '尾仓后DOS', '调优说明',
    ];
    const rows = filtered.map((s) => {
      const ws = s.warehouseSplits || [];
      const wCell = (idx) => [ws[idx] ? `${ws[idx].name}:${ws[idx].qty}` : '', ws[idx]?.etaDate || ''];
      return [
        s.batchKey,
        s.urgency,
        s.shipDate,
        s.latestShipDate,
        s.msku,
        s.asin,
        s.localSku,
        s.productName,
        s.storeName,
        s.qty,
        s.boxes,
        s.boxPcs,
        s.channelName,
        ...wCell(0),
        ...wCell(1),
        ...wCell(2),
        ...wCell(3),
        ...wCell(4),
        s.localReadyNow,
        s.supplyStatus,
        s.peakDosAfter,
        s.postDosAfter,
        s.advisory,
      ];
    });
    downloadCsv(`5仓海运发货计划表_未来${windowDays}天_${engineResult.baseDate}.csv`, headers, rows);
  };

  return (
    <div className="space-y-4">
      {/* Summary & Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
            {[
              { d: 14, label: '近期 14 天' },
              { d: 30, label: '未来 30 天' },
              { d: 60, label: '未来 60 天' },
              { d: 180, label: '全期 180 天' },
            ].map((opt) => (
              <button
                key={opt.d}
                onClick={() => setWindowDays(opt.d)}
                className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                  windowDays === opt.d
                    ? 'bg-white text-indigo-700 shadow-xs'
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
              placeholder="筛选 MSKU / 本地SKU / 店铺..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-56 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-3 text-slate-600">
            <span>
              共 <strong className="text-slate-900">{totals.count}</strong> 批
            </span>
            <span>
              合计 <strong className="text-indigo-700">{totals.qty.toLocaleString()}</strong> 件
            </span>
            <span>
              <strong className="text-slate-900">{totals.boxes.toLocaleString()}</strong> 箱
            </span>
            {totals.shortageBatches > 0 && (
              <span className="text-red-600 font-medium">
                其中 {totals.shortageBatches} 批国内现货不足（需催单/采购）
              </span>
            )}
          </div>
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            导出 5仓发货计划 (Excel CSV)
          </button>
        </div>
      </div>

      {/* Table with Frozen Sticky Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-auto max-h-[calc(100vh-220px)] relative">
          <table className="w-full text-xs border-separate border-spacing-0">
            <thead>
              <tr className="text-slate-600">
                <th className="w-8 px-2 py-2.5 sticky top-0 bg-slate-100 z-20 border-b border-slate-200"></th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">紧急度 / 发货日</th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">MSKU / 本地SKU</th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">建议发货量（可手工改草稿）</th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">海运渠道</th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">5仓错峰到仓跨度</th>
                <th className="text-left px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">国内现货 / 供给校核</th>
                <th className="text-right px-2 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">到仓峰值 / 尾仓DOS</th>
                <th className="text-center px-3 py-2.5 font-semibold sticky top-0 bg-slate-100 z-20 border-b border-slate-200">推演</th>
              </tr>
            </thead>
            <tbody className="[&_td]:border-b [&_td]:border-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="9" className="py-10 text-center text-slate-400">
                    当前筛选范围内暂无建议发货批次
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const isExp = Boolean(expandedKeys[s.batchKey]);
                  const draft = config.shipmentDrafts?.[s.batchKey];
                  const firstWh = s.warehouseSplits?.[0];
                  const lastWh = s.warehouseSplits?.[s.warehouseSplits.length - 1];
                  return (
                    <React.Fragment key={s.batchKey}>
                      <tr className="hover:bg-slate-50/90">
                        <td className="px-2 py-2.5 text-center">
                          <button
                            onClick={() => toggleExpand(s.batchKey)}
                            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                            title="展开查看 5 个分仓明细"
                          >
                            {isExp ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                          </button>
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              s.urgency === '立即发货'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : s.urgency === '近期发货'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {s.urgency}
                          </span>
                          <div className="font-semibold text-slate-900 mt-1">{s.shipDate}</div>
                          <div className="text-[10px] text-slate-400">最晚 {s.latestShipDate}</div>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="font-semibold text-indigo-700">{s.msku}</div>
                          <div className="text-[11px] text-slate-500">
                            {s.localSku} · {s.storeName} · {s.productName}
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              step={s.boxPcs}
                              value={draft?.qty ?? s.qty}
                              onChange={(e) =>
                                onUpdateShipmentDraft(s.batchKey, {
                                  qty: e.target.value === '' ? undefined : Number(e.target.value),
                                  channelId: draft?.channelId || s.channelId,
                                })
                              }
                              className={`w-20 px-2 py-1 rounded border text-xs font-bold tabular-nums ${
                                s.isDraftEdited
                                  ? 'border-indigo-400 bg-indigo-50 text-indigo-800'
                                  : 'border-slate-300 text-slate-900'
                              }`}
                            />
                            <span className="text-[11px] text-slate-500">
                              件 ({s.boxes}箱)
                            </span>
                            {s.isDraftEdited && (
                              <button
                                onClick={() => onUpdateShipmentDraft(s.batchKey, null)}
                                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                title="恢复系统建议发货量"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{s.advisory}</div>
                        </td>
                        <td className="px-2 py-2.5">
                          <select
                            value={draft?.channelId || s.channelId}
                            onChange={(e) =>
                              onUpdateShipmentDraft(s.batchKey, {
                                qty: draft?.qty ?? s.qty,
                                channelId: e.target.value,
                              })
                            }
                            className="text-[11px] border border-slate-200 rounded px-2 py-1 bg-white max-w-[150px]"
                          >
                            {(config.channels || []).map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap">
                          {firstWh && lastWh ? (
                            <div>
                              <div className="text-slate-800 font-medium">
                                {firstWh.etaDate.slice(5)} ~ {lastWh.etaDate.slice(5)}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {s.warehouseSplits.length}仓错峰 ({firstWh.transitDays}~{lastWh.transitDays}天)
                              </div>
                            </div>
                          ) : '-'}
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-1">
                            {s.supplyShortage > 0 ? (
                              <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            )}
                            <span
                              className={`text-[11px] font-medium ${
                                s.supplyShortage > 0 ? 'text-red-600' : 'text-emerald-700'
                              }`}
                            >
                              {s.supplyStatus}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            国内仓 {s.localReadyNow.toLocaleString()} · 可用在制 {s.poPipeline.toLocaleString()}
                            {s.poOtherTotal > 0 && (
                              <span className="text-violet-600 ml-1">
                                (他人在制 {s.poOtherTotal.toLocaleString()}
                                {s.poBorrowedPipeline > 0 ? `·已借${s.poBorrowedPipeline.toLocaleString()}` : ''})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            峰值 {s.peakDosAfter}天
                          </div>
                          <div className="text-[10px] text-emerald-700">
                            尾仓后 {s.postDosAfter}天
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            onClick={() => onSelectMskuForSim(s.msku)}
                            className="px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <LineChart className="w-3.5 h-3.5" />
                            曲线
                          </button>
                        </td>
                      </tr>

                      {/* Expanded 5-Warehouse Staggered Breakdown */}
                      {isExp && (
                        <tr className="bg-indigo-50/30">
                          <td colSpan="9" className="px-6 py-3">
                            <div className="text-[11px] font-semibold text-slate-700 mb-2 flex items-center gap-2">
                              <Ship className="w-3.5 h-3.5 text-indigo-600" />
                              本批入仓明细拆解（发运日 {s.shipDate}，总计 {s.qty.toLocaleString()} 件 / {s.boxes} 箱 · {s.warehouseSplits.length}仓）
                            </div>
                            <div
                              className={`grid gap-2.5 ${
                                s.warehouseSplits.length === 1
                                  ? 'grid-cols-1 max-w-md'
                                  : s.warehouseSplits.length <= 3
                                  ? 'grid-cols-1 sm:grid-cols-3'
                                  : 'grid-cols-2 sm:grid-cols-5'
                              }`}
                            >
                              {s.warehouseSplits.map((w) => (
                                <div
                                  key={w.code}
                                  className="bg-white rounded-lg border border-indigo-100 p-2.5 shadow-2xs"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-semibold text-slate-800">{w.name}</span>
                                    <span className="text-[10px] text-slate-400">
                                      {Math.round(w.ratio * 100)}%
                                    </span>
                                  </div>
                                  <div className="mt-1.5 text-base font-bold text-indigo-700">
                                    {w.qty.toLocaleString()} 件
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    约 {Math.round(w.qty / s.boxPcs)} 箱 · 头程 {w.transitDays} 天
                                  </div>
                                  <div className="text-[11px] font-medium text-emerald-700 mt-1">
                                    预计上架: {w.etaDate}
                                  </div>
                                </div>
                              ))}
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
