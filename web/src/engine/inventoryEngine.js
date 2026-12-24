// Core Supply Chain Forecasting, 5-Warehouse Staggered Arrival Simulation & Replenishment Engine

export function parseDateUTC(dateStr) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatDateUTC(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, days) {
  const dt = parseDateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateUTC(dt);
}

export function diffDays(dateA, dateB) {
  const a = parseDateUTC(dateA).getTime();
  const b = parseDateUTC(dateB).getTime();
  return Math.round((a - b) / 86400000);
}

export function roundUpToBox(qty, boxPcs) {
  if (qty <= 0) return 0;
  const b = Math.max(1, Number(boxPcs) || 1);
  return Math.ceil(qty / b) * b;
}

/**
 * Compute dynamic forward-cover DOS: how many days of future forecasted demand
 * the given `stock` will cover starting at `startIdx`.
 */
export function calcForwardDos(stock, startIdx, dailyDemands, tailAvg) {
  if (stock <= 0) return 0;
  let rem = stock;
  let days = 0;
  const n = dailyDemands.length;

  for (let i = startIdx; i < n; i++) {
    const d = dailyDemands[i];
    if (d <= 0.0001) {
      days += 1;
      if (days >= 365) return 365;
      continue;
    }
    if (rem >= d) {
      rem -= d;
      days += 1;
    } else {
      days += rem / d;
      rem = 0;
      return Math.min(365, Math.round(days * 10) / 10);
    }
  }
  if (rem > 0) {
    const avg = Math.max(0.01, tailAvg);
    days += rem / avg;
  }
  return Math.min(365, Math.round(days * 10) / 10);
}

/**
 * Sum forecasted demand from `startIdx` for `numDays` (fractional supported).
 */
export function sumDemandOverDays(startIdx, numDays, dailyDemands, tailAvg) {
  if (numDays <= 0) return 0;
  let total = 0;
  const full = Math.floor(numDays);
  const frac = numDays - full;
  const n = dailyDemands.length;

  for (let k = 0; k < full; k++) {
    const idx = startIdx + k;
    total += idx < n ? dailyDemands[idx] : tailAvg;
  }
  if (frac > 0) {
    const idx = startIdx + full;
    total += (idx < n ? dailyDemands[idx] : tailAvg) * frac;
  }
  return total;
}

/**
 * Split a shipment quantity across the 5 warehouses according to channel ratios.
 * Ensures exact integer sum == totalQty.
 */
export function splitAcrossWarehouses(totalQty, shipDate, channel) {
  const whs = (channel?.warehouses || []).slice().sort((a, b) => a.transitDays - b.transitDays);
  if (whs.length === 0 || totalQty <= 0) return [];

  const ratioSum = whs.reduce((s, w) => s + (Number(w.ratio) || 0), 0) || 1;
  const splits = whs.map((w) => {
    const normRatio = (Number(w.ratio) || 0) / ratioSum;
    return {
      code: w.code,
      name: w.name,
      ratio: normRatio,
      transitDays: Math.max(1, Math.round(Number(w.transitDays) || 35)),
      qty: Math.round(totalQty * normRatio),
      etaDate: addDays(shipDate, Math.max(1, Math.round(Number(w.transitDays) || 35))),
    };
  });

  // Fix rounding residual on the largest warehouse
  const sumQty = splits.reduce((s, x) => s + x.qty, 0);
  const diff = totalQty - sumQty;
  if (diff !== 0 && splits.length > 0) {
    let maxIdx = 0;
    for (let i = 1; i < splits.length; i++) {
      if (splits[i].qty > splits[maxIdx].qty) maxIdx = i;
    }
    splits[maxIdx].qty = Math.max(0, splits[maxIdx].qty + diff);
  }
  return splits;
}

/**
 * Infer standardized US 5-warehouse region code & display label from FC code, channel, or existing region.
 */
export function inferShipmentRegionInfo(fcCode = '', channelName = '', existingRegion = '') {
  const fcAndChan = `${fcCode || ''} ${channelName || ''}`.toUpperCase();
  const fullText = `${fcAndChan} ${existingRegion || ''}`.toUpperCase();

  if (
    /(ONT|LAX|LGB|SBD|SNA|SMF|SCK|OAK|SJC|POC|FAT|PSP|LAS|PHX|GEU|GYR|TCY|MCE|VGT|RNO|PDX|SEA|BFI|MIT|美西|洛杉矶|加州|奥克兰)/.test(
      fullText
    )
  ) {
    return { code: 'WEST', region: '美西仓' };
  }
  if (/(DFW|FTW|HOU|SAT|AUS|DAL|ELP|DEN|SLC|ABQ|AFW|IAH|OKC|美西南|西南|达拉斯|休斯顿)/.test(fullText)) {
    return { code: 'SOUTHWEST', region: '美西南仓' };
  }
  if (
    /(ORD|MDW|IND|CMH|CVG|DTW|MSP|MKE|STL|MCI|MEM|BNA|SDF|TOL|FOE|INC|IMO|MKC|MQJ|IGQ|CLE|GRR|美中|芝加哥)/.test(
      fullText
    )
  ) {
    return { code: 'MIDWEST', region: '美中仓' };
  }
  if (
    /(ATL|CLT|RDU|MCO|MIA|TPA|JAX|SAV|BHM|CHS|MGE|GSO|IGA|CAE|CHA|PBI|LAL|美南|亚特兰大|佛州|萨瓦纳)/.test(
      fullText
    )
  ) {
    return { code: 'SOUTH', region: '美南仓' };
  }
  if (
    /(JFK|EWR|TEB|ABE|PHL|BWI|BOS|BDL|SWF|ACY|AVP|MDT|PIT|ORF|RIC|XPB|RDG|TTN|ALB|SYR|BUF|纽约|美东|新泽西)/.test(
      fullText
    )
  ) {
    return { code: 'EAST', region: '美东仓' };
  }
  return { code: 'STANDARD', region: existingRegion || '标准海运仓' };
}

function getChannelWeightedTransit(channel, fallback = 40) {
  const whs = channel?.warehouses || [];
  if (whs.length === 0) return fallback;
  const ratioSum = whs.reduce((s, w) => s + (Number(w.ratio) || 0), 0) || whs.length;
  const weighted = whs.reduce((s, w) => {
    const r = Number(w.ratio) > 0 ? Number(w.ratio) : 1 / whs.length;
    return s + (Number(w.transitDays) || fallback) * (r / ratioSum);
  }, 0);
  return Math.max(1, Math.round(weighted));
}

function findWarehouseTransitDays(channel, regionCode) {
  const whs = channel?.warehouses || [];
  if (whs.length === 0) return null;

  // Direct code match (WEST / SOUTHWEST / MIDWEST / SOUTH / EAST)
  const exact = whs.find((w) => String(w.code || '').toUpperCase() === regionCode);
  if (exact && Number(exact.transitDays) > 0) {
    return Math.max(1, Math.round(Number(exact.transitDays)));
  }

  // Fallback name match in case user/custom channel uses non-standard code
  const nameKeywords = {
    WEST: /美西/,
    SOUTHWEST: /美西南|西南/,
    MIDWEST: /美中/,
    SOUTH: /美南/,
    EAST: /美东/,
  };
  const kw = nameKeywords[regionCode];
  if (kw) {
    const byName = whs.find((w) => kw.test(String(w.name || '')));
    if (byName && Number(byName.transitDays) > 0) {
      return Math.max(1, Math.round(Number(byName.transitDays)));
    }
  }

  // For channels with fewer regions (e.g. 3-region air_express: WEST / MIDWEST / EAST)
  if (regionCode === 'SOUTHWEST') {
    const w = whs.find((x) => String(x.code || '').toUpperCase() === 'WEST');
    const m = whs.find((x) => String(x.code || '').toUpperCase() === 'MIDWEST');
    if (w && m) return Math.round((Number(w.transitDays) + Number(m.transitDays)) / 2);
    if (w) return Math.round(Number(w.transitDays));
  }
  if (regionCode === 'SOUTH') {
    const m = whs.find((x) => String(x.code || '').toUpperCase() === 'MIDWEST');
    const e = whs.find((x) => String(x.code || '').toUpperCase() === 'EAST');
    if (m && e) return Math.round((Number(m.transitDays) + Number(e.transitDays)) / 2);
    if (e) return Math.round(Number(e.transitDays));
  }

  return null;
}

/**
 * Dynamically recompute an already-shipped LingXing in-transit shipment's expected arrival date
 * using the user's configured warehouse transitDays in `config.channels`, keeping existing
 * in-transit shipments consistent with the 180-day forecast parameters.
 */
export function resolveInTransitShipment(sh, config, baseDate, activeChannel = null) {
  if (!sh) return sh;
  const origEtaDate = sh.eta_date;
  const origEtaSource = sh.eta_source;

  // 1. Already-arrived FBA receiving placeholder or explicit LingXing carrier ETA: preserve as-is
  if (
    sh.shipment_sn === 'FBA-RECEIVING' ||
    sh.region === '签收上架中' ||
    sh.eta_source === '领星预计到仓'
  ) {
    return {
      ...sh,
      orig_eta_date: origEtaDate,
      orig_eta_source: origEtaSource,
      eta_adjusted_by_config: false,
    };
  }

  const channels = config?.channels || [];
  const standardOceanCh =
    channels.find((c) => c.id === 'ocean_standard_5wh') ||
    channels.find((c) => c.id !== 'air_express' && (c.warehouses?.length || 0) >= 3) ||
    activeChannel ||
    channels[0];
  const fastOceanCh =
    channels.find((c) => c.id === 'ocean_fast_5wh') ||
    channels.find((c) => /(fast|快船|美森)/i.test(`${c.id} ${c.name}`));
  const airCh =
    channels.find((c) => c.id === 'air_express') ||
    channels.find((c) => /(air|空派|空运)/i.test(`${c.id} ${c.name}`));
  const activeOceanCh =
    activeChannel && activeChannel.id !== 'air_express' && !/(air|空派|空运)/i.test(activeChannel.name || '')
      ? activeChannel
      : standardOceanCh;

  const shipMatch = String(sh.ship_date || '').match(/^(\d{4}-\d{2}-\d{2})/);
  const shipDay = shipMatch ? shipMatch[1] : baseDate;
  const statusUpper = String(sh.status || '').toUpperCase();
  const isNearShelfStatus =
    statusUpper === 'RECEIVING' || statusUpper === 'CHECKED_IN' || statusUpper === 'DELIVERED';

  // 2. Unlinked FBA inbound balance placeholder: use active ocean channel weighted transit average
  if (sh.shipment_sn === 'FBA-INBOUND-UNLINKED' || sh.region === '多仓海运在途') {
    const avgDays = getChannelWeightedTransit(activeOceanCh, 40);
    let est = addDays(shipDay, avgDays);
    let overdue = false;
    if (diffDays(est, baseDate) < 1) {
      est = addDays(baseDate, isNearShelfStatus ? 3 : 5);
      overdue = true;
    }
    const sourceLabel = `按参数均时(${avgDays}天)推算${overdue ? '·已超期顺延' : ''}`;
    return {
      ...sh,
      eta_date: est,
      eta_source: sourceLabel,
      orig_eta_date: origEtaDate,
      orig_eta_source: origEtaSource,
      applied_transit_days: avgDays,
      matched_channel_name: activeOceanCh?.name || '',
      eta_adjusted_by_config: est !== origEtaDate || sourceLabel !== origEtaSource,
    };
  }

  // 3. Regular LingXing synced shipments: match shipping mode (air / fast ocean / standard ocean) + warehouse region
  const regInfo = inferShipmentRegionInfo(sh.fc_code, sh.channel, sh.region);
  const mText = `${sh.method || ''} ${sh.channel || ''}`;
  const isAir = /(空|红单|快递|\bAIR\b)/i.test(mText);
  const isFastOcean = !isAir && /(快船|美森|限时达|以星|\bZIM\b|\bEXX\b)/i.test(mText);

  let matchedChannel = standardOceanCh;
  let modePrefix = '参数';
  if (isAir && airCh) {
    matchedChannel = airCh;
    modePrefix = '空派参数';
  } else if (isFastOcean && fastOceanCh) {
    matchedChannel = fastOceanCh;
    modePrefix = '快船参数';
  } else if (regInfo.code === 'STANDARD' && activeOceanCh) {
    // Non-US or unmatched FC (e.g. UK/EU or single-warehouse template): follow active ocean template
    matchedChannel = activeOceanCh;
  }

  let days =
    regInfo.code !== 'STANDARD' ? findWarehouseTransitDays(matchedChannel, regInfo.code) : null;
  if (days === null) {
    days = getChannelWeightedTransit(matchedChannel, isAir ? 12 : isFastOcean ? 26 : 40);
  }

  let est = addDays(shipDay, days);
  let overdue = false;
  if (diffDays(est, baseDate) < 1) {
    est = addDays(baseDate, isNearShelfStatus ? 3 : 5);
    overdue = true;
  }

  const sourceLabel = `按${modePrefix}·${regInfo.region}(${days}天)推算${overdue ? '·已超期顺延' : ''}`;
  return {
    ...sh,
    region: regInfo.region,
    eta_date: est,
    eta_source: sourceLabel,
    orig_eta_date: origEtaDate,
    orig_eta_source: origEtaSource,
    applied_transit_days: days,
    matched_channel_name: matchedChannel?.name || '',
    eta_adjusted_by_config: est !== origEtaDate || sourceLabel !== origEtaSource,
  };
}

export function resolveInTransitShipments(rawShipments = [], config, baseDate, activeChannel = null) {
  return (rawShipments || [])
    .map((sh) => resolveInTransitShipment(sh, config, baseDate, activeChannel))
    .sort((a, b) => String(a.eta_date || '').localeCompare(String(b.eta_date || '')));
}

/**
 * Determine health status badge based on current on-shelf DOS and stockout risks.
 */
export function classifyHealth(currentDos, next30Avg, configGlobal, firstStockoutDays) {
  if (next30Avg < 0.05) {
    return currentDos > 0 ? { key: 'stagnant', label: '无销滞销', color: 'slate' } : { key: 'inactive', label: '无库存无销', color: 'slate' };
  }
  if (currentDos <= 0) {
    return { key: 'stockout', label: '已断货', color: 'red' };
  }
  if (currentDos < configGlobal.criticalDos || (firstStockoutDays !== null && firstStockoutDays <= 25)) {
    return { key: 'critical', label: '高危断货', color: 'red' };
  }
  if (currentDos < configGlobal.targetDosMin) {
    return { key: 'low', label: '低于30天', color: 'amber' };
  }
  if (currentDos <= configGlobal.targetDosMax) {
    return { key: 'healthy', label: '30-45天良性', color: 'emerald' };
  }
  if (currentDos <= configGlobal.overstockDos) {
    return { key: 'high', label: '略偏高(45-60天)', color: 'sky' };
  }
  return { key: 'overstock', label: '积压(>60天)', color: 'purple' };
}

/**
 * Evaluate a single MSKU across 180 days:
 * - Three-layer daily demand forecast (baseline * seasonality * event multipliers + extra units)
 * - Pass A: Do-nothing trajectory (existing on-shelf + reconciled in-transit FBA shipments)
 * - Pass B: Recommended 5-warehouse staggered shipment schedule keeping on-shelf DOS in 30-45d band
 */
export function simulateMsku(mskuObj, config, baseDate, syncedDealEvents = []) {
  const g = config.global;
  const horizon = Math.min(240, Math.max(90, Number(g.simulationHorizonDays) || 180));
  const mOverride = config.mskuOverrides?.[mskuObj.msku] || {};
  const sOverride = config.skuOverrides?.[mskuObj.local_sku] || {};

  const boxPcs = Number(mOverride.boxPcs || sOverride.boxPcs || mskuObj.default_box_pcs || 12);
  const channelId = mOverride.channelId || g.defaultChannelId;
  const channel =
    (config.channels || []).find((c) => c.id === channelId) ||
    (config.channels || [])[0] || {
      id: 'default',
      name: '默认5仓海运',
      warehouses: [
        { code: 'W1', name: '美西仓', ratio: 0.2, transitDays: 28 },
        { code: 'W2', name: '美西南仓', ratio: 0.2, transitDays: 35 },
        { code: 'W3', name: '美中仓', ratio: 0.2, transitDays: 40 },
        { code: 'W4', name: '美南仓', ratio: 0.2, transitDays: 45 },
        { code: 'W5', name: '美东仓', ratio: 0.2, transitDays: 52 },
      ],
    };

  const sortedWhs = [...channel.warehouses].sort((a, b) => a.transitDays - b.transitDays);
  const minTransit = sortedWhs[0]?.transitDays || 28;
  const maxTransit = sortedWhs[sortedWhs.length - 1]?.transitDays || 52;
  const ratioSum = sortedWhs.reduce((s, w) => s + w.ratio, 0) || 1;
  const weightedTransit = Math.round(
    sortedWhs.reduce((s, w) => s + w.transitDays * (w.ratio / ratioSum), 0)
  );

  // Layer 1: Baseline daily sales
  const w7 = Number(g.weights?.d7 ?? 0.4);
  const w14 = Number(g.weights?.d14 ?? 0.35);
  const w30 = Number(g.weights?.d30 ?? 0.25);
  const wSum = w7 + w14 + w30 || 1;
  const rawWeightedDaily =
    (mskuObj.sales.avg_7 * w7 + mskuObj.sales.avg_14 * w14 + mskuObj.sales.avg_30 * w30) / wSum;

  // Smart stockout correction suggestion (does not silently overwrite unless user clicks or overrides)
  const stockoutSuggestedDaily = mskuObj.sales.stockout_flag
    ? Math.round(
        Math.max(
          mskuObj.sales.avg_30,
          mskuObj.sales.avg_60 || 0,
          mskuObj.sales.lx_estimated_daily || 0,
          rawWeightedDaily
        ) * 100
      ) / 100
    : null;

  const hasManualDaily =
    mOverride.manualDailySales !== undefined &&
    mOverride.manualDailySales !== '' &&
    mOverride.manualDailySales !== null &&
    !Number.isNaN(Number(mOverride.manualDailySales));

  const currentMonth = String(parseDateUTC(baseDate).getUTCMonth() + 1);
  const mskuSeasonality = { ...(config.seasonality || {}), ...(mOverride.seasonality || {}) };
  const currentSeasonFactor = Number(mskuSeasonality[currentMonth]) || 1.0;

  let neutralBaseline = 0;
  if (hasManualDaily) {
    // Manual daily sales is treated as neutral-month baseline if deseasonalize is off, or current velocity if on
    const manualVal = Math.max(0, Number(mOverride.manualDailySales));
    neutralBaseline = g.deseasonalizeBaseline ? manualVal / currentSeasonFactor : manualVal;
  } else {
    neutralBaseline = g.deseasonalizeBaseline ? rawWeightedDaily / currentSeasonFactor : rawWeightedDaily;
  }

  // Active events applicable to this MSKU: merge synced Amazon scheduled deals + custom forecast events
  const allCandidateEvents = [...(syncedDealEvents || []), ...(config.events || [])];
  const activeEvents = allCandidateEvents.filter((evt) => {
    if (!evt.enabled) return false;
    if (evt.scopeType === 'all') return true;
    if (evt.scopeType === 'stores') return (evt.scopeValues || []).includes(mskuObj.store_name);
    if (evt.scopeType === 'mskus') return (evt.scopeValues || []).includes(mskuObj.msku);
    return false;
  });

  // Layer 2 & 3: Build daily demand curve for horizon + 60 extra tail days for accurate forward DOS
  const totalCalcDays = horizon + 65;
  const dates = [];
  const dailyDemand = [];
  const dailyMeta = [];

  for (let i = 0; i < totalCalcDays; i++) {
    const dStr = addDays(baseDate, i);
    const mKey = String(parseDateUTC(dStr).getUTCMonth() + 1);
    const seasonMult = Number(mskuSeasonality[mKey]) || 1.0;
    let eventMult = 1.0;
    let extraUnits = 0;
    const matchedEvents = [];

    for (const evt of activeEvents) {
      if (dStr >= evt.startDate && dStr <= evt.endDate) {
        matchedEvents.push({
          id: evt.id,
          name: evt.name,
          type: evt.type,
          source: evt.source || 'custom',
        });
        if (evt.mode === 'extra') {
          extraUnits += Number(evt.extraDailyUnits) || 0;
        } else {
          eventMult *= Number(evt.multiplier) || 1.0;
        }
      }
    }

    const baseVal = neutralBaseline * seasonMult;
    const demand = Math.max(0, baseVal * eventMult + extraUnits);
    dates.push(dStr);
    dailyDemand.push(demand);
    dailyMeta.push({
      date: dStr,
      month: Number(mKey),
      seasonMult,
      eventMult,
      extraUnits,
      events: matchedEvents,
      baselineDemand: baseVal,
      demand,
    });
  }

  const next30Avg =
    dailyDemand.slice(0, 30).reduce((s, v) => s + v, 0) / 30;
  const tailAvg =
    dailyDemand.slice(horizon - 30, horizon).reduce((s, v) => s + v, 0) / 30 || next30Avg;

  // Resolve existing in-transit FBA shipments dynamically against configured warehouse transitDays
  const resolvedInTransitShipments = resolveInTransitShipments(
    mskuObj.in_transit_shipments || [],
    config,
    baseDate,
    channel
  );

  // Map existing in-transit FBA shipments onto day indices
  const existingArrivalsByDay = new Array(totalCalcDays).fill(0);
  const existingArrivalDetails = Array.from({ length: totalCalcDays }, () => []);
  for (const sh of resolvedInTransitShipments) {
    if (!sh.qty || sh.qty <= 0) continue;
    let idx = diffDays(sh.eta_date, baseDate);
    if (idx < 0) idx = 1; // overdue shipment arrives soon
    if (idx < totalCalcDays) {
      existingArrivalsByDay[idx] += sh.qty;
      existingArrivalDetails[idx].push({
        type: 'existing',
        shipmentId: sh.shipment_id || sh.shipment_sn,
        region: sh.region,
        fcCode: sh.fc_code,
        qty: sh.qty,
        etaDate: dates[idx],
        status: sh.status,
      });
    }
  }

  // Pass A: Baseline "Do-Nothing" simulation (on-shelf + existing in-transit only)
  const startShelf = mskuObj.inventory.on_shelf;
  const shelfNoAction = new Array(horizon).fill(0);
  const dosNoAction = new Array(horizon).fill(0);
  let stockA = startShelf;
  let firstStockoutDayNoAction = null;
  let firstBelow30DayNoAction = null;

  for (let i = 0; i < horizon; i++) {
    stockA += existingArrivalsByDay[i];
    const startOfDayStock = stockA;
    const dDos = calcForwardDos(startOfDayStock, i, dailyDemand, tailAvg);
    shelfNoAction[i] = Math.round(startOfDayStock);
    dosNoAction[i] = dDos;

    if (firstBelow30DayNoAction === null && next30Avg >= 0.05 && dDos < g.targetDosMin) {
      firstBelow30DayNoAction = i;
    }
    stockA = Math.max(0, stockA - dailyDemand[i]);
    if (firstStockoutDayNoAction === null && next30Avg >= 0.05 && stockA <= 0.001) {
      firstStockoutDayNoAction = i;
    }
  }

  // Pass B: Recommended 5-Warehouse Staggered Ocean Shipment Plan
  // Closed-loop bisection controller: keeps steady-state DOS strictly inside [targetDosMin, targetDosMax]
  const cadence = Math.max(7, Number(g.shipmentCadenceDays) || 14);
  const targetMin = Math.max(1, Number(g.targetDosMin) || 30);
  const targetMax = Math.max(targetMin + 2, Number(g.targetDosMax) || 45);
  const bandWidth = targetMax - targetMin;
  const targetCeil = targetMax - Math.min(1.0, bandWidth * 0.1);
  const targetFloor = targetMin + Math.min(1.5, bandWidth * 0.15);
  const targetMid = targetMin + bandWidth * 0.5;

  const plannedArrivalsByDay = new Array(totalCalcDays).fill(0);
  const plannedArrivalDetails = Array.from({ length: totalCalcDays }, () => []);
  const plannedShipments = [];
  const skipReplenish = Boolean(mOverride.pauseReplenish);

  // Only plan shipments for active/selling products unless manually overridden
  if (!skipReplenish && next30Avg >= 0.1) {
    // Evaluate exact clamped forward simulation for a candidate shipment on `shipDay`
    const evalCandidate = (shipDay, candSplits) => {
      const tempAdd = new Array(totalCalcDays).fill(0);
      for (const sp of candSplits) {
        const arrIdx = shipDay + sp.transitDays;
        if (arrIdx < totalCalcDays) tempAdd[arrIdx] += sp.qty;
      }

      const winStart = Math.min(horizon - 1, shipDay + minTransit);
      const centerDay = Math.min(horizon - 1, shipDay + weightedTransit);
      const landFullDay = Math.min(horizon - 1, shipDay + maxTransit);
      const nextFirstLandDay = Math.min(horizon - 1, shipDay + cadence + minTransit);
      const handoffDay = Math.min(horizon - 1, Math.max(landFullDay, shipDay + cadence + minTransit));
      const simEnd = Math.min(horizon - 1, Math.max(landFullDay + 5, handoffDay + 3));

      let st = startShelf;
      let peakDos = 0;
      let centerDos = 0;
      let postLandDos = 0;
      let handoffDos = 0;
      let minDosInCycle = Infinity;
      let firstBreachDay = null;

      for (let i = 0; i <= simEnd; i++) {
        st += existingArrivalsByDay[i] + plannedArrivalsByDay[i] + tempAdd[i];
        if (i >= winStart) {
          const cd = calcForwardDos(st, i, dailyDemand, tailAvg);
          if (i <= Math.min(horizon - 1, landFullDay + 3) && cd > peakDos) {
            peakDos = cd;
          }
          if (i === centerDay) centerDos = cd;
          if (i === landFullDay) postLandDos = cd;
          if (i === handoffDay) handoffDos = cd;
          if (i <= nextFirstLandDay) {
            if (cd < minDosInCycle) minDosInCycle = cd;
          }
          if (i <= handoffDay && firstBreachDay === null && cd < targetMin) {
            firstBreachDay = i;
          }
        }
        st = Math.max(0, st - dailyDemand[i]);
      }

      return {
        peakDos,
        centerDos,
        postLandDos,
        handoffDos,
        minDosInCycle: minDosInCycle === Infinity ? postLandDos : minDosInCycle,
        firstBreachDay,
      };
    };

    // Walk candidate ship dates: day 0, cadence, 2*cadence, ...
    const maxShipDay = Math.max(0, horizon - minTransit - 5);
    for (let shipDay = 0; shipDay <= maxShipDay; shipDay += cadence) {
      const shipDate = dates[shipDay];
      const draftKey = `${mskuObj.msku}__${shipDate}`;
      const userDraft = config.shipmentDrafts?.[draftKey];

      // Check if we have a user manual draft override for this batch
      if (userDraft && userDraft.qty !== undefined && userDraft.qty !== null && userDraft.qty !== '') {
        const draftQty = Math.max(0, Math.round(Number(userDraft.qty)));
        if (draftQty === 0) continue;
        const draftChan =
          (config.channels || []).find((c) => c.id === userDraft.channelId) || channel;
        const splits = splitAcrossWarehouses(draftQty, shipDate, draftChan);
        const simAfter = evalCandidate(shipDay, splits);
        for (const sp of splits) {
          const arrIdx = shipDay + sp.transitDays;
          if (arrIdx < totalCalcDays) {
            plannedArrivalsByDay[arrIdx] += sp.qty;
            plannedArrivalDetails[arrIdx].push({
              type: 'planned',
              batchKey: draftKey,
              shipDate,
              region: sp.name,
              qty: sp.qty,
              etaDate: sp.etaDate,
            });
          }
        }
        plannedShipments.push({
          batchKey: draftKey,
          msku: mskuObj.msku,
          asin: mskuObj.asin,
          localSku: mskuObj.local_sku,
          storeName: mskuObj.store_name,
          productName: mskuObj.product_name,
          shipDay,
          shipDate,
          latestShipDate: shipDate,
          qty: draftQty,
          boxes: Math.ceil(draftQty / boxPcs),
          boxPcs,
          channelId: draftChan.id,
          channelName: draftChan.name,
          warehouseSplits: splits,
          peakDosAfter: Math.round(simAfter.peakDos * 10) / 10,
          postDosAfter: Math.round(simAfter.postLandDos * 10) / 10,
          isDraftEdited: true,
          advisory: '已按手工草稿锁定',
          urgency: shipDay <= 3 ? '立即发货' : shipDay <= 14 ? '近期发货' : '滚动排期',
        });
        continue;
      }

      // Evaluate shipping 0 on this cadence slot
      const baseEval = evalCandidate(shipDay, []);
      // Skip this cadence slot if stock stays comfortably above lower floor through full landing & next batch handoff
      if (baseEval.postLandDos >= targetFloor + bandWidth * 0.25 && baseEval.minDosInCycle >= targetMin + 1) {
        continue;
      }

      // Upper search bound in boxes
      const estCycleDemand = sumDemandOverDays(
        Math.min(totalCalcDays - 1, shipDay + minTransit),
        targetMax + cadence + 10,
        dailyDemand,
        tailAvg
      );
      const maxBoxes = Math.max(20, Math.ceil((estCycleDemand * 1.6) / boxPcs));

      // Binary search 1: largest box count whose peak DOS across 5-warehouse landing stays <= targetCeil (strictly below 上限)
      let loC = 0;
      let hiC = maxBoxes;
      while (loC < hiC) {
        const mid = Math.ceil((loC + hiC) / 2);
        const res = evalCandidate(shipDay, splitAcrossWarehouses(mid * boxPcs, shipDate, channel));
        if (res.peakDos <= targetCeil) {
          loC = mid;
        } else {
          hiC = mid - 1;
        }
      }
      const bCeil = loC;

      // Binary search 2: smallest box count that lifts post-landing DOS into the center-upper half of [targetMin, targetMax]
      // Target postLandDos = targetMin + bandWidth * 0.65 (e.g. 36.5d for [30,40], 39.8d for [30,45])
      const targetPostGoal = targetMin + bandWidth * 0.65;
      let loF = 0;
      let hiF = maxBoxes;
      while (loF < hiF) {
        const mid = Math.floor((loF + hiF) / 2);
        const res = evalCandidate(shipDay, splitAcrossWarehouses(mid * boxPcs, shipDate, channel));
        if (res.postLandDos >= targetPostGoal) {
          hiF = mid;
        } else {
          loF = mid + 1;
        }
      }
      const bTarget = loF;

      // Strictly respect ceiling bCeil so curve NEVER floats above 上限!
      let chosenBoxes = Math.min(bTarget, bCeil);
      let advisory = `精准控幅在 ${targetMin}–${targetMax} 天安全带内`;

      if (chosenBoxes === 0 && baseEval.minDosInCycle < Math.max(5, targetMin - 8)) {
        // Only allow 1 minimum box if skipping would cause imminent severe stockout (e.g. low velocity + large carton)
        chosenBoxes = 1;
        advisory = `单箱(${boxPcs}件)覆盖天数较长，已按最小1箱防断货`;
      } else if (bTarget > bCeil && chosenBoxes > 0) {
        advisory = `已按上限 ${targetMax}天 严格控幅，避免5仓叠峰超库容`;
      }

      if (chosenBoxes <= 0) continue;

      const shipQty = chosenBoxes * boxPcs;
      const finalSplits = splitAcrossWarehouses(shipQty, shipDate, channel);
      const finalEval = evalCandidate(shipDay, finalSplits);

      if (firstStockoutDayNoAction !== null && shipDay === 0 && firstStockoutDayNoAction < minTransit) {
        advisory = `海运最快${minTransit}天到仓，此前有断货风险，建议部分走美森快船/空派应急`;
      }

      for (const sp of finalSplits) {
        const arrIdx = shipDay + sp.transitDays;
        if (arrIdx < totalCalcDays) {
          plannedArrivalsByDay[arrIdx] += sp.qty;
          plannedArrivalDetails[arrIdx].push({
            type: 'planned',
            batchKey: draftKey,
            shipDate,
            region: sp.name,
            qty: sp.qty,
            etaDate: sp.etaDate,
          });
        }
      }

      const breachRef = baseEval.firstBreachDay ?? (shipDay + weightedTransit);
      const latestSafeDay = Math.max(0, breachRef - weightedTransit);
      const latestShipDate = dates[Math.min(shipDay, latestSafeDay)];

      plannedShipments.push({
        batchKey: draftKey,
        msku: mskuObj.msku,
        asin: mskuObj.asin,
        localSku: mskuObj.local_sku,
        storeName: mskuObj.store_name,
        productName: mskuObj.product_name,
        shipDay,
        shipDate,
        latestShipDate,
        qty: shipQty,
        boxes: chosenBoxes,
        boxPcs,
        channelId: channel.id,
        channelName: channel.name,
        warehouseSplits: finalSplits,
        peakDosAfter: Math.round(finalEval.peakDos * 10) / 10,
        postDosAfter: Math.round(finalEval.postLandDos * 10) / 10,
        isDraftEdited: false,
        advisory,
        urgency:
          shipDay <= 3 || latestSafeDay <= 3
            ? '立即发货'
            : shipDay <= 14 || latestSafeDay <= 10
            ? '近期发货'
            : '滚动排期',
      });
    }
  }

  // Final daily timeline series with planned shipments included
  const dailySeries = [];
  let stockB = startShelf;
  let inBandDays = 0;
  let evalDays = 0;
  let plannedStockoutDays = 0;

  for (let i = 0; i < horizon; i++) {
    stockB += existingArrivalsByDay[i] + plannedArrivalsByDay[i];
    const startOfDayB = stockB;
    const dosB = calcForwardDos(startOfDayB, i, dailyDemand, tailAvg);

    if (i >= maxTransit && next30Avg >= 0.1) {
      evalDays += 1;
      if (dosB >= targetMin - 0.5 && dosB <= targetMax + 0.5) {
        inBandDays += 1;
      }
      if (startOfDayB <= 0.1) plannedStockoutDays += 1;
    }

    dailySeries.push({
      dayIndex: i,
      date: dailyMeta[i].date,
      month: dailyMeta[i].month,
      demand: Math.round(dailyMeta[i].demand * 100) / 100,
      baselineDemand: Math.round(dailyMeta[i].baselineDemand * 100) / 100,
      seasonMult: dailyMeta[i].seasonMult,
      eventMult: dailyMeta[i].eventMult,
      events: dailyMeta[i].events,
      shelfNoAction: shelfNoAction[i],
      dosNoAction: dosNoAction[i],
      shelfWithPlan: Math.round(startOfDayB),
      dosWithPlan: dosB,
      existingInboundQty: existingArrivalsByDay[i],
      plannedInboundQty: plannedArrivalsByDay[i],
      arrivalDetails: [...existingArrivalDetails[i], ...plannedArrivalDetails[i]],
    });

    stockB = Math.max(0, stockB - dailyDemand[i]);
  }

  const currentDos = dosNoAction[0] ?? 0;
  const totalFbaAndInboundDos = calcForwardDos(
    startShelf + mskuObj.inventory.fba_inbound_total,
    0,
    dailyDemand,
    tailAvg
  );
  const health = classifyHealth(currentDos, next30Avg, g, firstStockoutDayNoAction);
  const nextShipment = plannedShipments[0] || null;
  const demand30dForecast = Math.round(dailyDemand.slice(0, 30).reduce((s, v) => s + v, 0));
  const demand60dForecast = Math.round(dailyDemand.slice(0, 60).reduce((s, v) => s + v, 0));
  const demand90dForecast = Math.round(dailyDemand.slice(0, 90).reduce((s, v) => s + v, 0));

  return {
    msku: mskuObj.msku,
    raw: mskuObj,
    boxPcs,
    channel,
    channelId: channel.id,
    minTransit,
    weightedTransit,
    maxTransit,
    rawWeightedDaily: Math.round(rawWeightedDaily * 100) / 100,
    neutralBaseline: Math.round(neutralBaseline * 100) / 100,
    next30Avg: Math.round(next30Avg * 100) / 100,
    hasManualDaily,
    stockoutSuggestedDaily,
    skipReplenish,
    currentDos,
    totalFbaAndInboundDos,
    health,
    firstStockoutDate: firstStockoutDayNoAction !== null ? dates[firstStockoutDayNoAction] : null,
    firstStockoutDays: firstStockoutDayNoAction,
    firstBelow30Date: firstBelow30DayNoAction !== null ? dates[firstBelow30DayNoAction] : null,
    demand30dForecast,
    demand60dForecast,
    demand90dForecast,
    plannedShipments,
    nextShipment,
    inTransitShipments: resolvedInTransitShipments,
    dosInBandRate: evalDays > 0 ? Math.round((inBandDays / evalDays) * 100) : 100,
    plannedStockoutDays,
    dailySeries,
  };
}

const SITE_CODE_TO_NAME = {
  US: '美国',
  CA: '加拿大',
  UK: '英国',
  DE: '德国',
  FR: '法国',
  IT: '意大利',
  ES: '西班牙',
  NL: '荷兰',
  PL: '波兰',
  SE: '瑞典',
};

export function resolveSiteName(codeOrName = '') {
  const raw = String(codeOrName || '').trim();
  if (!raw) return '';
  const upper = raw.toUpperCase();
  return SITE_CODE_TO_NAME[upper] || raw;
}

export function buildPoKey(po, idx = 0) {
  if (!po) return `po_${idx}`;
  if (po.po_key) return String(po.po_key);
  const sn = po.order_sn || 'PO';
  const pl = po.plan_sn || po.expect_date || String(idx);
  const qty = po.qty_total ?? po.qty_remaining ?? 0;
  return `${sn}__${pl}__${qty}`;
}

export function buildPlanKey(pl, idx = 0) {
  if (!pl) return `plan_${idx}`;
  if (pl.plan_key) return String(pl.plan_key);
  return `PLAN__${pl.plan_sn || pl.expect_date || idx}__${pl.qty || 0}`;
}

/**
 * Classify a Purchase Order or Purchase Plan item relative to the active operator & marketplace.
 * Returns ownerType: 'own' | 'other' | 'unattributed'
 */
export function classifyPoOwnership(item, ctx = {}) {
  const principalName = String(ctx.principalName || '').trim();
  const marketplaceName = resolveSiteName(ctx.marketplaceName || ctx.marketplaceCode || '');
  const storeSet = ctx.storeSet || new Set();
  const mskuSet = ctx.mskuSet || new Set();

  const creators = Array.isArray(item?.creators)
    ? item.creators.map((c) => String(c || '').trim()).filter(Boolean)
    : [];
  const countryName = resolveSiteName(item?.country_name || item?.marketplace || '');
  const sellerName = String(item?.seller_name || '').trim();
  const itemMskus = Array.isArray(item?.mskus) ? item.mskus.map((m) => String(m || '').trim()).filter(Boolean) : [];

  const siteConflict = Boolean(countryName && marketplaceName && countryName !== marketplaceName);

  if (creators.length > 0) {
    const hasSelf = Boolean(principalName && creators.includes(principalName));
    if (hasSelf) {
      if (siteConflict) {
        return {
          ownerType: 'other',
          isSameOwnerOtherSite: true,
          ownerNames: creators,
          siteLabel: countryName,
          ownerLabel: `${principalName}·${countryName}站`,
        };
      }
      return {
        ownerType: 'own',
        isSameOwnerOtherSite: false,
        ownerNames: creators,
        siteLabel: countryName || marketplaceName,
        ownerLabel: principalName,
      };
    }
    const otherNames = creators.join('/');
    return {
      ownerType: 'other',
      isSameOwnerOtherSite: false,
      ownerNames: creators,
      siteLabel: countryName,
      ownerLabel: countryName ? `${otherNames}·${countryName}` : otherNames,
    };
  }

  // No explicit purchase plan creator (direct PO / legacy record)
  if (itemMskus.some((mk) => mskuSet.has(mk))) {
    return {
      ownerType: 'own',
      isSameOwnerOtherSite: false,
      ownerNames: principalName ? [principalName] : [],
      siteLabel: countryName || marketplaceName,
      ownerLabel: principalName || '本人',
    };
  }
  if (siteConflict) {
    return {
      ownerType: 'other',
      isSameOwnerOtherSite: false,
      ownerNames: [],
      siteLabel: countryName,
      ownerLabel: `未标提报人·${countryName}`,
    };
  }
  if (sellerName && storeSet.has(sellerName)) {
    return {
      ownerType: 'own',
      isSameOwnerOtherSite: false,
      ownerNames: principalName ? [principalName] : [],
      siteLabel: countryName || marketplaceName,
      ownerLabel: principalName || sellerName,
    };
  }
  return {
    ownerType: 'unattributed',
    isSameOwnerOtherSite: false,
    ownerNames: [],
    siteLabel: countryName,
    ownerLabel: countryName ? `公共/未标提报人·${countryName}` : '公共/未标提报人',
  };
}

function buildSyncedDealEvents(snapshot, config) {
  const syncedOverrides = config.syncedDealOverrides || {};
  return (snapshot.synced_deals || [])
    .filter((d) => !d.isCanceled)
    .map((d) => {
      const ov = syncedOverrides[d.promotionId] || {};
      return {
        id: `synced_${d.promotionId}`,
        promotionId: d.promotionId,
        name: `[已报名] ${d.name || d.dealType}`,
        type: d.dealType || '已报名秒杀',
        source: 'synced',
        startDate: d.startDate,
        endDate: d.endDate,
        scopeType: 'mskus',
        scopeValues: d.mskus || [],
        mode: ov.mode || 'multiplier',
        multiplier: ov.multiplier !== undefined ? Number(ov.multiplier) : Number(d.defaultMultiplier || 1.5),
        extraDailyUnits: ov.extraDailyUnits !== undefined ? Number(ov.extraDailyUnits) : 0,
        enabled: ov.enabled !== undefined ? Boolean(ov.enabled) : true,
      };
    });
}

function ensureUniqueKeys(items, keyFn) {
  const seen = new Map();
  return items.map((item, idx) => {
    const base = keyFn(item, idx);
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}#${count}`;
  });
}

/**
 * Run full portfolio computation:
 * 1. Simulate all MSKUs in the active snapshot
 * 2. Aggregate by Local SKU with PO ownership separation (own vs other vs unattributed) & optional per-PO borrowing
 * 3. Compute executive dashboard KPIs
 */
export function runInventoryEngine(snapshot, config, crossSitePeerMap = null) {
  if (!snapshot || !config) return null;
  const baseDate = snapshot.meta?.snapshot_date || '2026-11-30';
  const g = config.global;
  const principalName = String(snapshot.meta?.principal_name || '').trim();
  const principalUid = Number(snapshot.meta?.principal_uid || 0);
  const marketplaceCode = String(snapshot.meta?.marketplace || 'US').toUpperCase();
  const marketplaceName = resolveSiteName(snapshot.meta?.marketplace_name || marketplaceCode);
  const storeSet = new Set((snapshot.mskus || []).map((m) => m.store_name).filter(Boolean));
  const mskuSet = new Set((snapshot.mskus || []).map((m) => m.msku).filter(Boolean));

  const globalPoMode = g.poOwnershipMode === 'company' ? 'company' : 'own';
  const includeUnattributedPo = g.includeUnattributedPo !== false;

  // 0. Build active synced Amazon Deal events (automatically excludes canceled deals & respects user multiplier overrides)
  const syncedDealEvents = buildSyncedDealEvents(snapshot, config);

  // 1. Simulate all MSKUs
  const mskuResults = (snapshot.mskus || []).map((m) => simulateMsku(m, config, baseDate, syncedDealEvents));
  const mskuResultMap = {};
  for (const r of mskuResults) {
    mskuResultMap[r.msku] = r;
  }

  // 2. Aggregate by Local SKU for Purchase Planning & Domestic Stock Allocation
  const skuPlans = [];
  const skuPlanMap = {};
  const allShipments = [];

  for (const skuInfo of snapshot.local_skus || []) {
    const sku = skuInfo.local_sku;
    const sOverride = config.skuOverrides?.[sku] || {};
    const factoryLeadDays = Number(sOverride.factoryLeadDays || g.defaultFactoryLeadDays || 30);
    const moq = Number(sOverride.moq || g.defaultMoq || 300);
    const boxPcs = Number(sOverride.boxPcs || skuInfo.default_box_pcs || 12);
    const unitCostCny = Number(sOverride.unitCostCny || skuInfo.unit_cost_cny || 65);
    const purchaseCoverDays = Number(g.purchaseCoverDays || 45);
    const skuPoScope = sOverride.poScope || 'inherit'; // 'inherit' | 'own' | 'company'
    const effectivePoMode = skuPoScope === 'inherit' ? globalPoMode : skuPoScope;
    const borrowedPoKeySet = new Set(Array.isArray(sOverride.borrowedPoKeys) ? sOverride.borrowedPoKeys : []);

    const linkedResults = (skuInfo.mskus || [])
      .map((mk) => mskuResultMap[mk])
      .filter(Boolean);

    // Collect all planned shipments across linked MSKUs sorted by shipDate
    const linkedShipments = linkedResults
      .flatMap((r) => r.plannedShipments)
      .sort((a, b) => a.shipDay - b.shipDay);

    // Available ready-to-ship inventory
    const localReady = (skuInfo.local_valid || 0) + (skuInfo.local_qc || 0);
    const overseaReady = g.includeOverseaInShippable ? (skuInfo.oversea_valid || 0) : 0;
    const awdReady = g.includeAwdInShippable ? (skuInfo.awd_valid || 0) : 0;
    const totalReadyPool = localReady + overseaReady + awdReady;

    // Classify & map open factory POs + pending purchase plans by ownership (own / other / unattributed)
    const horizon = Math.min(240, Math.max(90, Number(g.simulationHorizonDays) || 180));
    const ownPoArrivalByDay = new Array(horizon + 10).fill(0);
    const borrowedPoArrivalByDay = new Array(horizon + 10).fill(0);

    const rawOpenPos = (skuInfo.open_purchase_orders || []).filter((po) => (po.qty_remaining || 0) > 0);
    const poKeys = ensureUniqueKeys(rawOpenPos, buildPoKey);
    const ownCtx = { principalName, marketplaceName, marketplaceCode, storeSet, mskuSet };

    let poOpenMatched = 0;
    let poOwnQty = 0;
    let poOtherQty = 0;
    let poUnattributedOpenQty = 0;
    let poBorrowedFromPos = 0;
    let poExcludedOtherFromPos = 0;
    const otherOwnersMap = {};

    const addOtherOwnerStat = (label, site, qty, isPlan = false) => {
      const k = `${label}__${site || ''}`;
      if (!otherOwnersMap[k]) {
        otherOwnersMap[k] = { label, site: site || '', poQty: 0, planQty: 0, totalQty: 0 };
      }
      if (isPlan) otherOwnersMap[k].planQty += qty;
      else otherOwnersMap[k].poQty += qty;
      otherOwnersMap[k].totalQty += qty;
    };

    const annotatedOpenPos = rawOpenPos.map((po, idx) => {
      const poKey = poKeys[idx];
      const q = po.qty_remaining || 0;
      poOpenMatched += q;
      const cls = classifyPoOwnership(po, ownCtx);
      let arriveIdx = po.expect_date ? diffDays(po.expect_date, baseDate) : Math.round(factoryLeadDays * 0.6);
      if (arriveIdx < 0) arriveIdx = 3;

      let isIncluded = false;
      let isBorrowed = false;
      let supplyRole = 'excluded_other';

      if (cls.ownerType === 'own') {
        poOwnQty += q;
        isIncluded = true;
        supplyRole = 'own';
        if (arriveIdx < ownPoArrivalByDay.length) ownPoArrivalByDay[arriveIdx] += q;
      } else if (cls.ownerType === 'unattributed') {
        poUnattributedOpenQty += q;
        isIncluded = includeUnattributedPo;
        supplyRole = isIncluded ? 'unattributed' : 'excluded_unattributed';
        if (isIncluded && arriveIdx < ownPoArrivalByDay.length) ownPoArrivalByDay[arriveIdx] += q;
      } else {
        poOtherQty += q;
        const primaryOwner = cls.ownerNames.length > 0 ? cls.ownerNames.join('/') : cls.ownerLabel;
        addOtherOwnerStat(primaryOwner, cls.siteLabel, q, false);
        const explicitlyBorrowed = borrowedPoKeySet.has(poKey);
        isBorrowed = effectivePoMode === 'company' || explicitlyBorrowed;
        isIncluded = isBorrowed;
        supplyRole = isBorrowed ? 'borrowed' : 'excluded_other';
        if (isBorrowed) {
          poBorrowedFromPos += q;
          if (arriveIdx < borrowedPoArrivalByDay.length) borrowedPoArrivalByDay[arriveIdx] += q;
        } else {
          poExcludedOtherFromPos += q;
        }
      }

      return {
        ...po,
        poKey,
        ownerType: cls.ownerType,
        ownerLabel: cls.ownerLabel,
        ownerNames: cls.ownerNames,
        siteLabel: cls.siteLabel,
        isSameOwnerOtherSite: cls.isSameOwnerOtherSite,
        isIncluded,
        isBorrowed,
        isExplicitlyBorrowed: borrowedPoKeySet.has(poKey),
        supplyRole,
      };
    });

    // Reconcile any extra purchase_in_transit from LingXing SCM not matched in open POs
    const poUnlinkedDiff = Math.max(0, (skuInfo.purchase_in_transit || 0) - poOpenMatched);
    const poUnattributedQty = poUnattributedOpenQty + poUnlinkedDiff;
    if (poUnlinkedDiff > 0 && includeUnattributedPo) {
      const idx = Math.min(ownPoArrivalByDay.length - 1, Math.round(factoryLeadDays * 0.7));
      ownPoArrivalByDay[idx] += poUnlinkedDiff;
    }

    // Classify & map open purchase plans (pending approval / waiting to order)
    const rawOpenPlans = (skuInfo.open_purchase_plans || []).filter((pl) => (pl.qty || 0) > 0);
    const planKeys = ensureUniqueKeys(rawOpenPlans, buildPlanKey);

    let planOpenMatched = 0;
    let planOwnQty = 0;
    let planOtherQty = 0;
    let planUnattributedOpenQty = 0;
    let planBorrowedQty = 0;
    let planExcludedOtherQty = 0;

    const annotatedOpenPlans = rawOpenPlans.map((pl, idx) => {
      const planKey = planKeys[idx];
      const q = pl.qty || 0;
      planOpenMatched += q;
      const cls = classifyPoOwnership(pl, ownCtx);
      let arriveIdx = pl.expect_date ? diffDays(pl.expect_date, baseDate) : factoryLeadDays;
      if (arriveIdx < 0) arriveIdx = Math.min(factoryLeadDays, 14);

      let isIncluded = false;
      let isBorrowed = false;
      let supplyRole = 'excluded_other';

      if (cls.ownerType === 'own') {
        planOwnQty += q;
        isIncluded = true;
        supplyRole = 'own';
        if (arriveIdx < ownPoArrivalByDay.length) ownPoArrivalByDay[arriveIdx] += q;
      } else if (cls.ownerType === 'unattributed') {
        planUnattributedOpenQty += q;
        isIncluded = includeUnattributedPo;
        supplyRole = isIncluded ? 'unattributed' : 'excluded_unattributed';
        if (isIncluded && arriveIdx < ownPoArrivalByDay.length) ownPoArrivalByDay[arriveIdx] += q;
      } else {
        planOtherQty += q;
        const primaryOwner = cls.ownerNames.length > 0 ? cls.ownerNames.join('/') : cls.ownerLabel;
        addOtherOwnerStat(primaryOwner, cls.siteLabel, q, true);
        const explicitlyBorrowed = borrowedPoKeySet.has(planKey);
        isBorrowed = effectivePoMode === 'company' || explicitlyBorrowed;
        isIncluded = isBorrowed;
        supplyRole = isBorrowed ? 'borrowed' : 'excluded_other';
        if (isBorrowed) {
          planBorrowedQty += q;
          if (arriveIdx < borrowedPoArrivalByDay.length) borrowedPoArrivalByDay[arriveIdx] += q;
        } else {
          planExcludedOtherQty += q;
        }
      }

      return {
        ...pl,
        planKey,
        ownerType: cls.ownerType,
        ownerLabel: cls.ownerLabel,
        ownerNames: cls.ownerNames,
        siteLabel: cls.siteLabel,
        isSameOwnerOtherSite: cls.isSameOwnerOtherSite,
        isIncluded,
        isBorrowed,
        isExplicitlyBorrowed: borrowedPoKeySet.has(planKey),
        supplyRole,
      };
    });

    const planUnlinkedDiff = Math.max(0, (skuInfo.purchase_plan || 0) - planOpenMatched);
    const planUnattributedQty = planUnattributedOpenQty + planUnlinkedDiff;
    if (planUnlinkedDiff > 0 && includeUnattributedPo) {
      const idx = Math.min(ownPoArrivalByDay.length - 1, factoryLeadDays);
      ownPoArrivalByDay[idx] += planUnlinkedDiff;
    }

    const poCompanyTotal = poOpenMatched + poUnlinkedDiff;
    const planCompanyTotal = planOpenMatched + planUnlinkedDiff;
    const poIncludedUnattributed = includeUnattributedPo ? poUnattributedQty : 0;
    const planIncludedUnattributed = includeUnattributedPo ? planUnattributedQty : 0;

    const poEffectiveInTransit = poOwnQty + poIncludedUnattributed + poBorrowedFromPos;
    const poEffectivePlan = planOwnQty + planIncludedUnattributed + planBorrowedQty;
    const poBorrowedQty = poBorrowedFromPos + planBorrowedQty;
    const poExcludedOtherQty = poExcludedOtherFromPos + planExcludedOtherQty;
    const totalOwnPoPipeline = poOwnQty + poIncludedUnattributed + planOwnQty + planIncludedUnattributed;
    const totalBorrowedPoPipeline = poBorrowedQty;
    const totalPoPipeline = totalOwnPoPipeline + totalBorrowedPoPipeline;
    const otherOwnersBreakdown = Object.values(otherOwnersMap).sort((a, b) => b.totalQty - a.totalQty);

    // Annotate each planned shipment with exact FIFO supply-source allocation:
    // Priority 1: 本地仓现货 -> Priority 2: 海外仓/AWD -> Priority 3: 本人/公共在制PO -> Priority 4: 借用他人在制PO -> Priority 5: 需新下采购计划
    let remLocal = localReady;
    let remOversea = overseaReady + awdReady;
    let remOwnPoArrived = 0;
    let remOwnPoTotal = totalOwnPoPipeline;
    let remBorrowedPoArrived = 0;
    let remBorrowedPoTotal = totalBorrowedPoPipeline;
    let lastPoDayApplied = -1;
    let runningSupply = totalReadyPool;
    let firstShortageDay = null;
    let totalShipDemandInPoHorizon = 0;
    const poHorizonEndDay = factoryLeadDays + purchaseCoverDays;

    for (const sh of linkedShipments) {
      // Add effective PO deliveries expected to arrive on or before sh.shipDay
      for (let d = lastPoDayApplied + 1; d <= Math.min(sh.shipDay, ownPoArrivalByDay.length - 1); d++) {
        const ownArr = ownPoArrivalByDay[d];
        const borArr = borrowedPoArrivalByDay[d];
        if (ownArr > 0) {
          runningSupply += ownArr;
          remOwnPoArrived += ownArr;
        }
        if (borArr > 0) {
          runningSupply += borArr;
          remBorrowedPoArrived += borArr;
        }
      }
      lastPoDayApplied = Math.max(lastPoDayApplied, sh.shipDay);

      const stockBeforeShip = runningSupply;
      const canCover = stockBeforeShip >= sh.qty;
      const shortageQty = Math.max(0, sh.qty - Math.max(0, stockBeforeShip));
      runningSupply -= sh.qty;

      if (firstShortageDay === null && runningSupply < 0) {
        firstShortageDay = sh.shipDay;
      }
      if (sh.shipDay <= poHorizonEndDay) {
        totalShipDemandInPoHorizon += sh.qty;
      }

      // FIFO allocation breakdown (exact sum === sh.qty)
      let need = sh.qty;
      const fromLocal = Math.min(need, Math.max(0, remLocal));
      remLocal -= fromLocal;
      need -= fromLocal;

      const fromOversea = Math.min(need, Math.max(0, remOversea));
      remOversea -= fromOversea;
      need -= fromOversea;

      // Consume own (+ included unattributed) in-production POs first
      const fromOwnPoArrived = Math.min(need, Math.max(0, remOwnPoArrived));
      remOwnPoArrived -= fromOwnPoArrived;
      remOwnPoTotal = Math.max(0, remOwnPoTotal - fromOwnPoArrived);
      need -= fromOwnPoArrived;

      const fromOwnPoNotYetArrived = Math.min(need, Math.max(0, remOwnPoTotal));
      remOwnPoTotal -= fromOwnPoNotYetArrived;
      need -= fromOwnPoNotYetArrived;

      const fromOwnPo = fromOwnPoArrived + fromOwnPoNotYetArrived;

      // Consume borrowed other-operator POs if enabled/checked
      const fromBorrowedPoArrived = Math.min(need, Math.max(0, remBorrowedPoArrived));
      remBorrowedPoArrived -= fromBorrowedPoArrived;
      remBorrowedPoTotal = Math.max(0, remBorrowedPoTotal - fromBorrowedPoArrived);
      need -= fromBorrowedPoArrived;

      const fromBorrowedPoNotYetArrived = Math.min(need, Math.max(0, remBorrowedPoTotal));
      remBorrowedPoTotal -= fromBorrowedPoNotYetArrived;
      need -= fromBorrowedPoNotYetArrived;

      const fromBorrowedPo = fromBorrowedPoArrived + fromBorrowedPoNotYetArrived;

      const fromPoArrived = fromOwnPoArrived + fromBorrowedPoArrived;
      const fromPoNotYetArrived = fromOwnPoNotYetArrived + fromBorrowedPoNotYetArrived;
      const fromPo = fromOwnPo + fromBorrowedPo;
      const fromNewOrder = Math.max(0, need);

      // Attach coverage & FIFO source split directly to shipment record
      sh.localReadyNow = localReady;
      sh.overseaAndAwdNow = overseaReady + awdReady;
      sh.poPipeline = totalPoPipeline;
      sh.poOwnPipeline = totalOwnPoPipeline;
      sh.poOtherTotal = poOtherQty + planOtherQty;
      sh.poBorrowedPipeline = totalBorrowedPoPipeline;
      sh.poCompanyPipeline = poCompanyTotal + planCompanyTotal;
      sh.supplyBeforeShip = Math.round(stockBeforeShip);
      sh.sourceSplit = {
        fromLocal,
        fromOversea,
        fromPo,
        fromOwnPo,
        fromBorrowedPo,
        fromPoArrived,
        fromPoNotYetArrived,
        fromNewOrder,
      };
      sh.supplyStatus = canCover
        ? stockBeforeShip >= localReady && localReady >= sh.qty
          ? '国内现货充足'
          : fromBorrowedPo > 0
          ? `含借用他人在制(${fromBorrowedPo}件)可满足`
          : '含本人在途PO/海外仓可满足'
        : poExcludedOtherQty > 0
        ? `缺口 ${shortageQty} 件（另有他人在制 ${poExcludedOtherQty} 件可协商借用）`
        : `缺口 ${shortageQty} 件（需先采购/调拨）`;
      sh.supplyShortage = shortageQty;
      allShipments.push(sh);
    }

    // Compute total effective supply available within `poHorizonEndDay`
    let poSupplyInHorizon = 0;
    for (let d = 0; d <= Math.min(poHorizonEndDay, ownPoArrivalByDay.length - 1); d++) {
      poSupplyInHorizon += ownPoArrivalByDay[d] + borrowedPoArrivalByDay[d];
    }
    const availableInPoHorizon = totalReadyPool + poSupplyInHorizon;
    const rawPoShortfall = Math.max(0, totalShipDemandInPoHorizon - availableInPoHorizon);

    let suggestedPoQty = 0;
    if (rawPoShortfall > 0) {
      suggestedPoQty = roundUpToBox(Math.max(rawPoShortfall, moq), boxPcs);
    }

    // Apply manual PO draft if present
    const userPoDraft = config.purchaseDrafts?.[sku];
    const isPoDraftEdited =
      userPoDraft !== undefined &&
      userPoDraft !== null &&
      userPoDraft.qty !== undefined &&
      userPoDraft.qty !== '';
    const finalPoQty = isPoDraftEdited ? Math.max(0, Math.round(Number(userPoDraft.qty))) : suggestedPoQty;

    const latestOrderDay = firstShortageDay !== null ? firstShortageDay - factoryLeadDays : null;
    const latestOrderDate =
      latestOrderDay !== null ? addDays(baseDate, Math.max(0, latestOrderDay)) : null;
    const isOverdueOrder = latestOrderDay !== null && latestOrderDay < 0;

    let poUrgency = '暂无需下单';
    if (finalPoQty > 0) {
      if (isOverdueOrder || (latestOrderDay !== null && latestOrderDay <= 7)) {
        poUrgency = '立即下单';
      } else if (latestOrderDay !== null && latestOrderDay <= 21) {
        poUrgency = '近期排产';
      } else {
        poUrgency = '远期备货';
      }
    }

    const totalNext30Daily = linkedResults.reduce((s, r) => s + r.next30Avg, 0);
    const totalFbaOnShelf = linkedResults.reduce((s, r) => s + r.raw.inventory.on_shelf, 0);
    const totalFbaInbound = linkedResults.reduce((s, r) => s + r.raw.inventory.fba_inbound_total, 0);
    const estAmountCny = Math.round(finalPoQty * unitCostCny);
    const estAmountUsd = Math.round((estAmountCny / (g.usdCnyRate || 7.25)) * 100) / 100;

    // Cross-site peers from other cached snapshots sharing this local_sku
    const rawPeers = crossSitePeerMap?.[sku] || [];
    const otherPeers = rawPeers.filter(
      (peer) => !(peer.principalUid === principalUid && peer.site === marketplaceCode)
    );
    const otherPeersDemandInHorizon = otherPeers.reduce((s, peer) => s + (peer.demandInPoHorizon || 0), 0);

    const planRecord = {
      localSku: sku,
      productName: skuInfo.product_name,
      spu: skuInfo.spu,
      brand: skuInfo.brand,
      supplier: skuInfo.supplier || '未维护供应商',
      buyer: skuInfo.buyer || '-',
      imageUrl: skuInfo.image_url,
      linkedMskus: linkedResults.map((r) => ({
        msku: r.msku,
        storeName: r.raw.store_name,
        next30Avg: r.next30Avg,
        currentDos: r.currentDos,
        onShelf: r.raw.inventory.on_shelf,
        fbaInbound: r.raw.inventory.fba_inbound_total,
        health: r.health,
      })),
      factoryLeadDays,
      moq,
      boxPcs,
      unitCostCny,
      totalNext30Daily: Math.round(totalNext30Daily * 100) / 100,
      totalFbaOnShelf,
      totalFbaInbound,
      localReady,
      overseaValid: skuInfo.oversea_valid || 0,
      awdValid: skuInfo.awd_valid || 0,
      // Effective PO quantities counted in this plan (respects poOwnershipMode + borrowedPoKeys)
      poInTransit: poEffectiveInTransit,
      poPlan: poEffectivePlan,
      // Full ownership split (Own vs Other vs Unattributed vs Company Total)
      effectivePoMode,
      skuPoScope,
      poOwnQty,
      poOtherQty,
      poUnattributedQty,
      poUnlinkedDiff,
      poCompanyTotal,
      planOwnQty,
      planOtherQty,
      planUnattributedQty,
      planUnlinkedDiff,
      planCompanyTotal,
      poBorrowedQty,
      poExcludedOtherQty,
      otherOwnersBreakdown,
      hasCrossOwnerPo: poOtherQty > 0 || planOtherQty > 0 || otherPeers.length > 0,
      otherPeers,
      otherPeersDemandInHorizon,
      openPurchaseOrders: annotatedOpenPos,
      openPurchasePlans: annotatedOpenPlans,
      warehouses: skuInfo.warehouses || [],
      demandInPoHorizon: totalShipDemandInPoHorizon,
      availableInPoHorizon,
      rawPoShortfall,
      suggestedPoQty,
      finalPoQty,
      finalBoxes: Math.ceil(finalPoQty / boxPcs),
      isPoDraftEdited,
      estAmountCny,
      estAmountUsd,
      firstShortageDate: firstShortageDay !== null ? addDays(baseDate, firstShortageDay) : null,
      latestOrderDate,
      latestOrderDay,
      isOverdueOrder,
      poUrgency,
      expectedReadyDate: addDays(baseDate, factoryLeadDays),
    };

    skuPlans.push(planRecord);
    skuPlanMap[sku] = planRecord;

    // Attach PO ownership summary onto each linked MSKU result so all tabs stay consistent
    for (const r of linkedResults) {
      r.poBreakdown = {
        effectivePoMode,
        poOwnQty,
        poOtherQty,
        poUnattributedQty,
        poCompanyTotal,
        poEffectiveInTransit,
        planOwnQty,
        planOtherQty,
        planCompanyTotal,
        poEffectivePlan,
        poBorrowedQty,
        poExcludedOtherQty,
        otherOwnersBreakdown,
        otherPeers,
        otherPeersDemandInHorizon,
      };
    }
  }

  // Sort shipment plans by urgency / shipDay / qty desc
  allShipments.sort((a, b) => a.shipDay - b.shipDay || b.qty - a.qty);

  // Sort PO plans by urgency rank, then estAmountCny desc
  const poRank = { '立即下单': 0, '近期排产': 1, '远期备货': 2, '暂无需下单': 3 };
  skuPlans.sort(
    (a, b) =>
      (poRank[a.poUrgency] ?? 9) - (poRank[b.poUrgency] ?? 9) ||
      (a.latestOrderDay ?? 999) - (b.latestOrderDay ?? 999) ||
      b.estAmountCny - a.estAmountCny
  );

  // 3. Executive Summary KPIs
  const sellingMskus = mskuResults.filter((r) => r.next30Avg >= 0.1 || r.raw.sales.vol_30 > 0);
  const healthyCount = sellingMskus.filter((r) => r.health.key === 'healthy').length;
  const stockoutOrCritical = sellingMskus.filter((r) => r.health.key === 'stockout' || r.health.key === 'critical');
  const lowCount = sellingMskus.filter((r) => r.health.key === 'low').length;
  const overstockList = mskuResults.filter((r) => r.health.key === 'overstock' || r.health.key === 'stagnant');
  const stockoutDistortedList = mskuResults.filter((r) => r.raw.sales.stockout_flag && !r.hasManualDaily);

  const urgentShipments14d = allShipments.filter((s) => s.shipDay <= 14);
  const urgentShipQty14d = urgentShipments14d.reduce((s, x) => s + x.qty, 0);

  const urgentPos = skuPlans.filter((p) => p.poUrgency === '立即下单' || p.poUrgency === '近期排产');
  const totalPoBudgetCny = skuPlans.reduce((s, p) => s + p.estAmountCny, 0);
  const urgentPoBudgetCny = urgentPos.reduce((s, p) => s + p.estAmountCny, 0);
  const totalPoQty = skuPlans.reduce((s, p) => s + p.finalPoQty, 0);

  const totalOnShelfUnits = mskuResults.reduce((s, r) => s + r.raw.inventory.on_shelf, 0);
  const totalInboundUnits = mskuResults.reduce((s, r) => s + r.raw.inventory.fba_inbound_total, 0);
  const totalLocalUnits = skuPlans.reduce((s, p) => s + p.localReady, 0);
  const totalPoInTransitUnits = skuPlans.reduce((s, p) => s + p.poInTransit, 0);
  const totalPoOwnUnits = skuPlans.reduce((s, p) => s + p.poOwnQty, 0);
  const totalPoOtherUnits = skuPlans.reduce((s, p) => s + p.poOtherQty, 0);
  const totalPoUnattributedUnits = skuPlans.reduce((s, p) => s + p.poUnattributedQty, 0);
  const totalPoCompanyUnits = skuPlans.reduce((s, p) => s + p.poCompanyTotal, 0);
  const totalPoBorrowedUnits = skuPlans.reduce((s, p) => s + p.poBorrowedQty, 0);
  const crossOwnerSkuCount = skuPlans.filter((p) => p.hasCrossOwnerPo).length;
  const totalDailyForecast = Math.round(mskuResults.reduce((s, r) => s + r.next30Avg, 0) * 10) / 10;

  return {
    baseDate,
    principalName,
    principalUid,
    marketplaceCode,
    marketplaceName,
    globalPoMode,
    includeUnattributedPo,
    mskuResults,
    mskuResultMap,
    allShipments,
    skuPlans,
    skuPlanMap,
    summary: {
      totalMskus: mskuResults.length,
      sellingMskus: sellingMskus.length,
      healthyCount,
      healthyRate: sellingMskus.length > 0 ? Math.round((healthyCount / sellingMskus.length) * 100) : 0,
      criticalCount: stockoutOrCritical.length,
      lowCount,
      overstockCount: overstockList.length,
      stockoutDistortedCount: stockoutDistortedList.length,
      urgentShipments14dCount: urgentShipments14d.length,
      urgentShipQty14d,
      urgentPoCount: urgentPos.length,
      totalPoQty,
      totalPoBudgetCny,
      urgentPoBudgetCny,
      totalOnShelfUnits,
      totalInboundUnits,
      totalLocalUnits,
      totalPoInTransitUnits,
      totalPoOwnUnits,
      totalPoOtherUnits,
      totalPoUnattributedUnits,
      totalPoCompanyUnits,
      totalPoBorrowedUnits,
      crossOwnerSkuCount,
      totalDailyForecast,
    },
  };
}

/**
 * Cross-Site & Cross-Operator Company-Wide Portfolio Engine (方案1 联合汇总模式).
 * Aggregates ALL cached principal × marketplace snapshots by Local SKU:
 * - Merges demand across all operators & sites sharing the same Local SKU
 * - Deduplicates company-wide domestic stock & in-production POs / pending plans
 * - Clearly splits Own (current operator) vs Other operators' POs & per-operator surplus/gap
 */
export function runCrossSiteCompanyEngine(
  allSnapshots = [],
  config,
  activePrincipalUid = 0,
  activePrincipalName = '',
  activeSite = 'US'
) {
  if (!config || !Array.isArray(allSnapshots) || allSnapshots.length === 0) {
    return {
      baseDate: '',
      snapshotsMeta: [],
      companySkuPlans: [],
      peerMapBySku: {},
      summary: {
        snapshotCount: 0,
        totalSkus: 0,
        sharedSkuCount: 0,
        needPoCount: 0,
        transferOpportunityCount: 0,
        totalCompanyPoUnits: 0,
        totalOwnPoUnits: 0,
        totalOtherPoUnits: 0,
        totalCompanySuggestedQty: 0,
        totalCompanyBudgetCny: 0,
      },
    };
  }

  const g = config.global;
  const activeSiteUpper = String(activeSite || 'US').toUpperCase();
  const activeSiteName = resolveSiteName(activeSiteUpper);
  const purchaseCoverDays = Number(g.purchaseCoverDays || 45);
  const horizon = Math.min(240, Math.max(90, Number(g.simulationHorizonDays) || 180));

  // Determine unified reference baseDate (latest snapshot_date across cached snapshots)
  const validSnaps = allSnapshots.filter((s) => s && s.meta && Array.isArray(s.mskus) && s.mskus.length > 0);
  if (validSnaps.length === 0) {
    return {
      baseDate: '',
      snapshotsMeta: [],
      companySkuPlans: [],
      peerMapBySku: {},
      summary: {
        snapshotCount: 0,
        totalSkus: 0,
        sharedSkuCount: 0,
        needPoCount: 0,
        transferOpportunityCount: 0,
        totalCompanyPoUnits: 0,
        totalOwnPoUnits: 0,
        totalOtherPoUnits: 0,
        totalCompanySuggestedQty: 0,
        totalCompanyBudgetCny: 0,
      },
    };
  }

  const baseDate = validSnaps
    .map((s) => s.meta.snapshot_date || '2026-11-30')
    .sort()
    .slice(-1)[0];

  const snapshotsMeta = validSnaps.map((s) => {
    const code = String(s.meta.marketplace || 'US').toUpperCase();
    return {
      key: `${s.meta.principal_uid}_${code}`,
      principalUid: Number(s.meta.principal_uid || 0),
      principalName: String(s.meta.principal_name || ''),
      site: code,
      siteName: resolveSiteName(s.meta.marketplace_name || code),
      snapshotDate: s.meta.snapshot_date || '',
      syncedAt: s.meta.synced_at || '',
      mskuCount: s.mskus.length,
      localSkuCount: (s.local_skus || []).length,
    };
  });

  // Step 1: Simulate each snapshot's MSKUs & collect per-SKU operator slices + deduplicated supply pool
  const skuBuckets = new Map();
  const peerMapBySku = {};

  for (const snap of validSnaps) {
    const snapDate = snap.meta.snapshot_date || baseDate;
    const pUid = Number(snap.meta.principal_uid || 0);
    const pName = String(snap.meta.principal_name || '').trim();
    const siteCode = String(snap.meta.marketplace || 'US').toUpperCase();
    const siteName = resolveSiteName(snap.meta.marketplace_name || siteCode);
    const deals = buildSyncedDealEvents(snap, config);

    const mResMap = {};
    for (const m of snap.mskus || []) {
      mResMap[m.msku] = simulateMsku(m, config, snapDate, deals);
    }

    for (const skuInfo of snap.local_skus || []) {
      const sku = skuInfo.local_sku;
      if (!sku) continue;
      const sOverride = config.skuOverrides?.[sku] || {};
      const factoryLeadDays = Number(sOverride.factoryLeadDays || g.defaultFactoryLeadDays || 30);
      const poHorizonEndDay = factoryLeadDays + purchaseCoverDays;

      const linkedResults = (skuInfo.mskus || []).map((mk) => mResMap[mk]).filter(Boolean);
      const linkedShipments = linkedResults
        .flatMap((r) => r.plannedShipments)
        .map((sh) => ({
          ...sh,
          principalUid: pUid,
          principalName: pName,
          site: siteCode,
          siteName,
          alignedShipDay: Math.max(0, diffDays(sh.shipDate, baseDate)),
        }));

      const opDemandInHorizon = linkedShipments
        .filter((sh) => sh.alignedShipDay <= poHorizonEndDay)
        .reduce((s, sh) => s + sh.qty, 0);
      const opDaily = Math.round(linkedResults.reduce((s, r) => s + r.next30Avg, 0) * 100) / 100;
      const opOnShelf = linkedResults.reduce((s, r) => s + r.raw.inventory.on_shelf, 0);
      const opInbound = linkedResults.reduce((s, r) => s + r.raw.inventory.fba_inbound_total, 0);

      const operatorEntry = {
        key: `${pUid}_${siteCode}`,
        principalUid: pUid,
        principalName: pName,
        site: siteCode,
        siteName,
        snapshotDate: snapDate,
        isCurrentOperator: pUid === Number(activePrincipalUid) && siteCode === activeSiteUpper,
        mskuCount: linkedResults.length,
        totalNext30Daily: opDaily,
        totalFbaOnShelf: opOnShelf,
        totalFbaInbound: opInbound,
        demandInPoHorizon: opDemandInHorizon,
        linkedMskus: linkedResults.map((r) => ({
          msku: r.msku,
          storeName: r.raw.store_name,
          next30Avg: r.next30Avg,
          currentDos: r.currentDos,
          onShelf: r.raw.inventory.on_shelf,
          fbaInbound: r.raw.inventory.fba_inbound_total,
          health: r.health,
        })),
      };

      if (!peerMapBySku[sku]) peerMapBySku[sku] = [];
      peerMapBySku[sku].push(operatorEntry);

      if (!skuBuckets.has(sku)) {
        skuBuckets.set(sku, {
          localSku: sku,
          productName: skuInfo.product_name || '',
          spu: skuInfo.spu || '',
          brand: skuInfo.brand || '',
          supplier: skuInfo.supplier || '',
          buyer: skuInfo.buyer || '',
          unitCostCny: skuInfo.unit_cost_cny || 0,
          defaultBoxPcs: skuInfo.default_box_pcs || 12,
          imageUrl: skuInfo.image_url || '',
          latestSnapDate: snapDate,
          localValid: (skuInfo.local_valid || 0) + (skuInfo.local_qc || 0),
          overseaValid: skuInfo.oversea_valid || 0,
          awdValid: skuInfo.awd_valid || 0,
          maxScmPoInTransit: skuInfo.purchase_in_transit || 0,
          maxScmPoPlan: skuInfo.purchase_plan || 0,
          whMap: new Map(),
          poMap: new Map(),
          planMap: new Map(),
          operators: [],
          allShipments: [],
        });
      }

      const b = skuBuckets.get(sku);
      if (!b.productName && skuInfo.product_name) b.productName = skuInfo.product_name;
      if (!b.supplier && skuInfo.supplier) b.supplier = skuInfo.supplier;
      if (!b.imageUrl && skuInfo.image_url) b.imageUrl = skuInfo.image_url;
      if (b.unitCostCny <= 0 && skuInfo.unit_cost_cny > 0) b.unitCostCny = skuInfo.unit_cost_cny;

      // Prefer fresher snapshot values when deduplicating shared warehouse & PO stock
      const isFresher = snapDate >= b.latestSnapDate;
      if (isFresher) {
        b.latestSnapDate = snapDate;
        b.localValid = Math.max(b.localValid, (skuInfo.local_valid || 0) + (skuInfo.local_qc || 0));
      } else {
        b.localValid = Math.max(b.localValid, (skuInfo.local_valid || 0) + (skuInfo.local_qc || 0));
      }
      b.overseaValid = Math.max(b.overseaValid, skuInfo.oversea_valid || 0);
      b.awdValid = Math.max(b.awdValid, skuInfo.awd_valid || 0);
      b.maxScmPoInTransit = Math.max(b.maxScmPoInTransit, skuInfo.purchase_in_transit || 0);
      b.maxScmPoPlan = Math.max(b.maxScmPoPlan, skuInfo.purchase_plan || 0);

      for (const w of skuInfo.warehouses || []) {
        const wk = `${w.wh_id || w.wh_name}`;
        if (!b.whMap.has(wk) || isFresher) {
          b.whMap.set(wk, w);
        }
      }

      const poList = (skuInfo.open_purchase_orders || []).filter((po) => (po.qty_remaining || 0) > 0);
      const pKeys = ensureUniqueKeys(poList, buildPoKey);
      poList.forEach((po, idx) => {
        const pk = pKeys[idx];
        const prev = b.poMap.get(pk);
        const richer = !prev || isFresher || (!prev.country_name && po.country_name);
        if (richer) {
          b.poMap.set(pk, { ...po, poKey: pk });
        }
      });

      const planList = (skuInfo.open_purchase_plans || []).filter((pl) => (pl.qty || 0) > 0);
      const plKeys = ensureUniqueKeys(planList, buildPlanKey);
      planList.forEach((pl, idx) => {
        const plk = plKeys[idx];
        const prev = b.planMap.get(plk);
        if (!prev || isFresher) {
          b.planMap.set(plk, { ...pl, planKey: plk });
        }
      });

      b.operators.push(operatorEntry);
      b.allShipments.push(...linkedShipments);
    }
  }

  // Step 2: Evaluate merged company-wide timeline + per-operator attribution & surplus/gap
  const companySkuPlans = [];
  const activeOwnCtx = {
    principalName: activePrincipalName,
    marketplaceName: activeSiteName,
    marketplaceCode: activeSiteUpper,
    storeSet: new Set(),
    mskuSet: new Set(),
  };

  for (const b of skuBuckets.values()) {
    const sku = b.localSku;
    const sOverride = config.skuOverrides?.[sku] || {};
    const factoryLeadDays = Number(sOverride.factoryLeadDays || g.defaultFactoryLeadDays || 30);
    const moq = Number(sOverride.moq || g.defaultMoq || 300);
    const boxPcs = Number(sOverride.boxPcs || b.defaultBoxPcs || 12);
    const unitCostCny = Number(sOverride.unitCostCny || b.unitCostCny || 65);
    const poHorizonEndDay = factoryLeadDays + purchaseCoverDays;

    const dedupWhs = Array.from(b.whMap.values());
    const localReady = b.localValid;
    const overseaReady = g.includeOverseaInShippable ? b.overseaValid : 0;
    const awdReady = g.includeAwdInShippable ? b.awdValid : 0;
    const companyReadyPool = localReady + overseaReady + awdReady;

    const poArrivalByDay = new Array(horizon + 10).fill(0);
    const dedupPos = Array.from(b.poMap.values());
    const dedupPlans = Array.from(b.planMap.values());

    let poOpenMatched = 0;
    let poOwnQty = 0;
    let poOtherQty = 0;
    let poUnattributedOpenQty = 0;
    const ownerPoolMap = {};

    const addOwnerPool = (ownerName, siteLabel, qty, isPlan, isCurrentUser) => {
      const k = `${ownerName}__${siteLabel || ''}`;
      if (!ownerPoolMap[k]) {
        ownerPoolMap[k] = {
          name: ownerName,
          site: siteLabel || '',
          poQty: 0,
          planQty: 0,
          totalQty: 0,
          isCurrentUser: Boolean(isCurrentUser),
        };
      }
      if (isPlan) ownerPoolMap[k].planQty += qty;
      else ownerPoolMap[k].poQty += qty;
      ownerPoolMap[k].totalQty += qty;
      if (isCurrentUser) ownerPoolMap[k].isCurrentUser = true;
    };

    const annotatedPos = dedupPos.map((po) => {
      const q = po.qty_remaining || 0;
      poOpenMatched += q;
      const cls = classifyPoOwnership(po, activeOwnCtx);
      let idx = po.expect_date ? diffDays(po.expect_date, baseDate) : Math.round(factoryLeadDays * 0.6);
      if (idx < 0) idx = 3;
      if (idx < poArrivalByDay.length) poArrivalByDay[idx] += q;

      const ownerName = cls.ownerNames.length > 0 ? cls.ownerNames.join('/') : '公共/未标提报人';
      if (cls.ownerType === 'own') {
        poOwnQty += q;
        addOwnerPool(ownerName, cls.siteLabel, q, false, true);
      } else if (cls.ownerType === 'unattributed') {
        poUnattributedOpenQty += q;
        addOwnerPool('公共/未标提报人', cls.siteLabel, q, false, false);
      } else {
        poOtherQty += q;
        addOwnerPool(ownerName, cls.siteLabel, q, false, false);
      }
      return {
        ...po,
        ownerType: cls.ownerType,
        ownerLabel: cls.ownerLabel,
        ownerNames: cls.ownerNames,
        siteLabel: cls.siteLabel,
        isSameOwnerOtherSite: cls.isSameOwnerOtherSite,
      };
    });

    const poUnlinkedDiff = Math.max(0, b.maxScmPoInTransit - poOpenMatched);
    const poUnattributedQty = poUnattributedOpenQty + poUnlinkedDiff;
    if (poUnlinkedDiff > 0) {
      const idx = Math.min(poArrivalByDay.length - 1, Math.round(factoryLeadDays * 0.7));
      poArrivalByDay[idx] += poUnlinkedDiff;
    }

    let planOpenMatched = 0;
    let planOwnQty = 0;
    let planOtherQty = 0;
    let planUnattributedOpenQty = 0;

    const annotatedPlans = dedupPlans.map((pl) => {
      const q = pl.qty || 0;
      planOpenMatched += q;
      const cls = classifyPoOwnership(pl, activeOwnCtx);
      let idx = pl.expect_date ? diffDays(pl.expect_date, baseDate) : factoryLeadDays;
      if (idx < 0) idx = Math.min(factoryLeadDays, 14);
      if (idx < poArrivalByDay.length) poArrivalByDay[idx] += q;

      const ownerName = cls.ownerNames.length > 0 ? cls.ownerNames.join('/') : '公共/未标提报人';
      if (cls.ownerType === 'own') {
        planOwnQty += q;
        addOwnerPool(ownerName, cls.siteLabel, q, true, true);
      } else if (cls.ownerType === 'unattributed') {
        planUnattributedOpenQty += q;
        addOwnerPool('公共/未标提报人', cls.siteLabel, q, true, false);
      } else {
        planOtherQty += q;
        addOwnerPool(ownerName, cls.siteLabel, q, true, false);
      }
      return {
        ...pl,
        ownerType: cls.ownerType,
        ownerLabel: cls.ownerLabel,
        ownerNames: cls.ownerNames,
        siteLabel: cls.siteLabel,
        isSameOwnerOtherSite: cls.isSameOwnerOtherSite,
      };
    });

    const planUnlinkedDiff = Math.max(0, b.maxScmPoPlan - planOpenMatched);
    const planUnattributedQty = planUnattributedOpenQty + planUnlinkedDiff;
    if (planUnlinkedDiff > 0) {
      const idx = Math.min(poArrivalByDay.length - 1, factoryLeadDays);
      poArrivalByDay[idx] += planUnlinkedDiff;
    }

    const poCompanyTotal = poOpenMatched + poUnlinkedDiff;
    const planCompanyTotal = planOpenMatched + planUnlinkedDiff;

    // Enrich each operator slice with that operator's own PO + Plan qty and own gap/surplus
    const operatorsEnriched = b.operators.map((op) => {
      const opCtx = {
        principalName: op.principalName,
        marketplaceName: op.siteName,
        marketplaceCode: op.site,
        storeSet: new Set(op.linkedMskus.map((m) => m.storeName).filter(Boolean)),
        mskuSet: new Set(op.linkedMskus.map((m) => m.msku).filter(Boolean)),
      };
      let opOwnPo = 0;
      let opOwnPlan = 0;
      for (const po of dedupPos) {
        if (classifyPoOwnership(po, opCtx).ownerType === 'own') {
          opOwnPo += po.qty_remaining || 0;
        }
      }
      for (const pl of dedupPlans) {
        if (classifyPoOwnership(pl, opCtx).ownerType === 'own') {
          opOwnPlan += pl.qty || 0;
        }
      }
      const opOwnPipeline = opOwnPo + opOwnPlan;
      const opOwnGap = Math.max(0, op.demandInPoHorizon - opOwnPipeline);
      const opOwnSurplus = Math.max(0, opOwnPipeline - op.demandInPoHorizon);
      return {
        ...op,
        ownPoQty: opOwnPo,
        ownPlanQty: opOwnPlan,
        ownPipeline: opOwnPipeline,
        ownGap: opOwnGap,
        ownSurplus: opOwnSurplus,
      };
    });

    // Also detect external PO owners who are NOT yet in cached operators (e.g. CA operator not synced yet!)
    const cachedPrincipalNames = new Set(operatorsEnriched.map((o) => o.principalName));
    const cachedSiteNames = new Set(operatorsEnriched.map((o) => o.siteName).filter(Boolean));
    const externalPoOwners = Object.values(ownerPoolMap).filter(
      (x) => x.name !== '公共/未标提报人' && !cachedPrincipalNames.has(x.name)
    );
    const hasCrossSitePoTag = Object.values(ownerPoolMap).some(
      (x) => x.site && cachedSiteNames.size > 0 && !cachedSiteNames.has(x.site)
    );
    const distinctNamedCreators = Array.from(
      new Set(
        Object.values(ownerPoolMap)
          .map((x) => x.name)
          .filter((n) => n && n !== '公共/未标提报人')
      )
    );

    const isSharedSku =
      operatorsEnriched.length > 1 ||
      distinctNamedCreators.length > 1 ||
      externalPoOwners.length > 0 ||
      hasCrossSitePoTag;

    // Merged company-wide timeline simulation
    const mergedShipments = b.allShipments.slice().sort((a, bSh) => a.alignedShipDay - bSh.alignedShipDay);
    let lastDay = -1;
    let runningSupply = companyReadyPool;
    let firstShortageDay = null;
    let companyDemandInPoHorizon = 0;

    for (const sh of mergedShipments) {
      const sDay = sh.alignedShipDay;
      for (let d = lastDay + 1; d <= Math.min(sDay, poArrivalByDay.length - 1); d++) {
        runningSupply += poArrivalByDay[d];
      }
      lastDay = Math.max(lastDay, sDay);
      runningSupply -= sh.qty;
      if (firstShortageDay === null && runningSupply < 0) {
        firstShortageDay = sDay;
      }
      if (sDay <= poHorizonEndDay) {
        companyDemandInPoHorizon += sh.qty;
      }
    }

    let companyPoInHorizon = 0;
    for (let d = 0; d <= Math.min(poHorizonEndDay, poArrivalByDay.length - 1); d++) {
      companyPoInHorizon += poArrivalByDay[d];
    }
    const companyAvailableInPoHorizon = companyReadyPool + companyPoInHorizon;
    const companyRawShortfall = Math.max(0, companyDemandInPoHorizon - companyAvailableInPoHorizon);
    const companySuggestedPoQty =
      companyRawShortfall > 0 ? roundUpToBox(Math.max(companyRawShortfall, moq), boxPcs) : 0;

    const latestOrderDay = firstShortageDay !== null ? firstShortageDay - factoryLeadDays : null;
    const latestOrderDate = latestOrderDay !== null ? addDays(baseDate, Math.max(0, latestOrderDay)) : null;
    const isOverdueOrder = latestOrderDay !== null && latestOrderDay < 0;

    let poUrgency = '暂无需下单';
    if (companySuggestedPoQty > 0) {
      if (isOverdueOrder || (latestOrderDay !== null && latestOrderDay <= 7)) {
        poUrgency = '立即下单';
      } else if (latestOrderDay !== null && latestOrderDay <= 21) {
        poUrgency = '近期排产';
      } else {
        poUrgency = '远期备货';
      }
    }

    const totalNext30Daily =
      Math.round(operatorsEnriched.reduce((s, op) => s + op.totalNext30Daily, 0) * 100) / 100;
    const totalFbaOnShelf = operatorsEnriched.reduce((s, op) => s + op.totalFbaOnShelf, 0);
    const totalFbaInbound = operatorsEnriched.reduce((s, op) => s + op.totalFbaInbound, 0);
    const estAmountCny = Math.round(companySuggestedPoQty * unitCostCny);
    const estAmountUsd = Math.round((estAmountCny / (g.usdCnyRate || 7.25)) * 100) / 100;

    // Can internal transfer / borrowing help?
    const hasSurplusOp = operatorsEnriched.some((op) => op.ownSurplus > 0) || externalPoOwners.length > 0;
    const hasGapOp = operatorsEnriched.some((op) => op.ownGap > 0);
    const canInternalTransfer = isSharedSku && hasSurplusOp && hasGapOp;

    const ownersPool = Object.values(ownerPoolMap).sort(
      (a, b2) => Number(b2.isCurrentUser) - Number(a.isCurrentUser) || b2.totalQty - a.totalQty
    );

    const involvesCurrentOperator =
      operatorsEnriched.some((o) => o.principalName === activePrincipalName) ||
      poOwnQty > 0 ||
      planOwnQty > 0;

    companySkuPlans.push({
      localSku: sku,
      productName: b.productName,
      spu: b.spu,
      brand: b.brand,
      supplier: b.supplier || '未维护供应商',
      buyer: b.buyer || '-',
      imageUrl: b.imageUrl,
      factoryLeadDays,
      moq,
      boxPcs,
      unitCostCny,
      isSharedSku,
      involvesCurrentOperator,
      canInternalTransfer,
      operators: operatorsEnriched,
      externalPoOwners,
      ownersPool,
      totalNext30Daily,
      totalFbaOnShelf,
      totalFbaInbound,
      localReady,
      overseaValid: b.overseaValid,
      awdValid: b.awdValid,
      poOwnQty,
      poOtherQty,
      poUnattributedQty,
      poUnlinkedDiff,
      poCompanyTotal,
      planOwnQty,
      planOtherQty,
      planUnattributedQty,
      planCompanyTotal,
      openPurchaseOrders: annotatedPos,
      openPurchasePlans: annotatedPlans,
      warehouses: dedupWhs,
      demandInPoHorizon: companyDemandInPoHorizon,
      availableInPoHorizon: companyAvailableInPoHorizon,
      rawPoShortfall: companyRawShortfall,
      suggestedPoQty: companySuggestedPoQty,
      suggestedBoxes: Math.ceil(companySuggestedPoQty / boxPcs),
      estAmountCny,
      estAmountUsd,
      firstShortageDate: firstShortageDay !== null ? addDays(baseDate, firstShortageDay) : null,
      latestOrderDate,
      latestOrderDay,
      isOverdueOrder,
      poUrgency,
      expectedReadyDate: addDays(baseDate, factoryLeadDays),
    });
  }

  const poRank = { '立即下单': 0, '近期排产': 1, '远期备货': 2, '暂无需下单': 3 };
  companySkuPlans.sort(
    (a, b) =>
      Number(b.isSharedSku) - Number(a.isSharedSku) ||
      (poRank[a.poUrgency] ?? 9) - (poRank[b.poUrgency] ?? 9) ||
      (a.latestOrderDay ?? 999) - (b.latestOrderDay ?? 999) ||
      b.estAmountCny - a.estAmountCny
  );

  return {
    baseDate,
    snapshotsMeta,
    companySkuPlans,
    peerMapBySku,
    summary: {
      snapshotCount: snapshotsMeta.length,
      totalSkus: companySkuPlans.length,
      sharedSkuCount: companySkuPlans.filter((p) => p.isSharedSku).length,
      needPoCount: companySkuPlans.filter((p) => p.suggestedPoQty > 0).length,
      transferOpportunityCount: companySkuPlans.filter((p) => p.canInternalTransfer).length,
      totalCompanyPoUnits: companySkuPlans.reduce((s, p) => s + p.poCompanyTotal, 0),
      totalOwnPoUnits: companySkuPlans.reduce((s, p) => s + p.poOwnQty, 0),
      totalOtherPoUnits: companySkuPlans.reduce((s, p) => s + p.poOtherQty, 0),
      totalCompanySuggestedQty: companySkuPlans.reduce((s, p) => s + p.suggestedPoQty, 0),
      totalCompanyBudgetCny: companySkuPlans.reduce((s, p) => s + p.estAmountCny, 0),
    },
  };
}

/**
 * Standalone Listing Replacement (换新链接) Handover Simulation.
 * Old listing stops receiving new shipments and sells through existing on-shelf + in-transit stock.
 * Calculates exact new listing first shipment date, factory PO date, 5-warehouse split, and
 * subsequent steady-state replenishment so the new listing seamlessly takes over right as the old listing sells out.
 */
export function simulateListingReplacement(mskuResult, config, options = {}) {
  if (!mskuResult || !config) return null;

  const g = config.global;
  const mskuObj = mskuResult.raw;
  const baseDate = mskuResult.dailySeries?.[0]?.date || '2026-11-30';
  const horizon = mskuResult.dailySeries.length;
  const sOverride = config.skuOverrides?.[mskuObj.local_sku] || {};

  const overlapBufferDays = Math.max(0, Math.min(30, Number(options.overlapBufferDays ?? 5)));
  const alignMode = options.alignMode || 'first'; // 'first' (首仓美西) | 'weighted' (加权均时) | 'full' (全5仓到齐)
  const newVelocityRatio = Math.max(0.2, Math.min(3.0, Number(options.newVelocityRatio ?? 1.0)));
  const factoryLeadDays = Math.max(
    1,
    Number(options.factoryLeadDays ?? sOverride.factoryLeadDays ?? g.defaultFactoryLeadDays ?? 30)
  );
  const channel =
    (config.channels || []).find((c) => c.id === options.channelId) || mskuResult.channel;
  const boxPcs = mskuResult.boxPcs || 12;

  const sortedWhs = [...(channel?.warehouses || [])].sort((a, b) => a.transitDays - b.transitDays);
  const minTransit = sortedWhs[0]?.transitDays || 28;
  const maxTransit = sortedWhs[sortedWhs.length - 1]?.transitDays || 52;
  const ratioSum = sortedWhs.reduce((s, w) => s + w.ratio, 0) || 1;
  const weightedTransit = Math.round(
    sortedWhs.reduce((s, w) => s + w.transitDays * (w.ratio / ratioSum), 0)
  );
  const alignTransitDays =
    alignMode === 'full' ? maxTransit : alignMode === 'weighted' ? weightedTransit : minTransit;

  // Build extended daily demand array (up to 365 days) so we can find old listing sellout date even beyond 180d
  const baseDemands = mskuResult.dailySeries.map((pt) => pt.demand);
  const tailAvg =
    baseDemands.slice(Math.max(0, baseDemands.length - 30)).reduce((s, v) => s + v, 0) /
    Math.max(1, Math.min(30, baseDemands.length));
  const extLen = Math.max(horizon + 90, 365);
  const extOldDemand = [];
  const extNewDemand = [];
  const extDates = [];
  for (let i = 0; i < extLen; i++) {
    const dStr = i < horizon ? mskuResult.dailySeries[i].date : addDays(baseDate, i);
    const oldD = i < horizon ? baseDemands[i] : tailAvg;
    extDates.push(dStr);
    extOldDemand.push(oldD);
    extNewDemand.push(oldD * newVelocityRatio);
  }

  // Map existing old-listing in-transit shipments (using config-aligned arrival dates)
  const resolvedOldInTransit =
    mskuResult.inTransitShipments ||
    resolveInTransitShipments(mskuObj.in_transit_shipments || [], config, baseDate, mskuResult.channel);
  const existingArrivals = new Array(extLen).fill(0);
  for (const sh of resolvedOldInTransit) {
    if (!sh.qty || sh.qty <= 0) continue;
    let idx = diffDays(sh.eta_date, baseDate);
    if (idx < 0) idx = 1;
    if (idx < extLen) existingArrivals[idx] += sh.qty;
  }

  // Step 1: Simulate old listing pure depletion (zero new shipments to old listing)
  const oldShelfExt = new Array(extLen).fill(0);
  let oldStock = mskuObj.inventory.on_shelf;
  let oldSelloutDay = null;
  const hasDemand = mskuResult.next30Avg >= 0.05 || tailAvg >= 0.05;

  for (let i = 0; i < extLen; i++) {
    oldStock += existingArrivals[i];
    oldShelfExt[i] = Math.round(oldStock);
    oldStock = Math.max(0, oldStock - extOldDemand[i]);
    if (oldSelloutDay === null && hasDemand && oldStock <= 0.001) {
      oldSelloutDay = i;
    }
  }

  const oldSelloutDate = oldSelloutDay !== null ? extDates[oldSelloutDay] : null;
  const oldSelloutBeyondHorizon = oldSelloutDay !== null && oldSelloutDay >= horizon;

  // Step 2: Calculate ideal handover target date, new listing first shipment date & factory order date
  const targetArriveDayRaw = oldSelloutDay !== null ? oldSelloutDay - overlapBufferDays : null;
  const idealShipDayRaw = targetArriveDayRaw !== null ? targetArriveDayRaw - alignTransitDays : null;
  const actualShipDay = idealShipDayRaw !== null ? Math.max(0, idealShipDayRaw) : null;
  const shipOverdueDays = idealShipDayRaw !== null && idealShipDayRaw < 0 ? Math.abs(idealShipDayRaw) : 0;

  const idealOrderDayRaw = idealShipDayRaw !== null ? idealShipDayRaw - factoryLeadDays : null;
  const orderOverdueDays = idealOrderDayRaw !== null && idealOrderDayRaw < 0 ? Math.abs(idealOrderDayRaw) : 0;

  // Earliest date new listing actually becomes sellable if shipped on actualShipDay
  const actualFirstArriveDay = actualShipDay !== null ? actualShipDay + minTransit : null;
  const gapDays =
    oldSelloutDay !== null && actualFirstArriveDay !== null && actualFirstArriveDay > oldSelloutDay
      ? actualFirstArriveDay - oldSelloutDay
      : 0;

  // Step 3: Plan new listing first batch + rolling replenishment batches inside [targetMin, targetMax]
  const targetMin = Math.max(1, Number(g.targetDosMin) || 30);
  const targetMax = Math.max(targetMin + 2, Number(g.targetDosMax) || 45);
  const bandWidth = targetMax - targetMin;
  const targetCeil = targetMax - Math.min(1.0, bandWidth * 0.1);
  const targetFloor = targetMin + Math.min(1.5, bandWidth * 0.15);
  const targetPostGoal = targetMin + bandWidth * 0.65;
  const cadence = Math.max(7, Number(g.shipmentCadenceDays) || 14);

  const newArrivals = new Array(extLen).fill(0);
  const newArrivalDetails = Array.from({ length: extLen }, () => []);
  const newBatches = [];

  // Handover day when demand shifts from old listing to new listing (at oldSelloutDay + 1)
  const handoverStartDay = oldSelloutDay !== null ? oldSelloutDay + 1 : extLen;

  // Helper: simulate new listing inventory with candidate batch on `shipDay`
  const evalNewCandidate = (shipDay, candSplits, isFirstBatch) => {
    const tempAdd = new Array(extLen).fill(0);
    for (const sp of candSplits) {
      const arrIdx = shipDay + sp.transitDays;
      if (arrIdx < extLen) tempAdd[arrIdx] += sp.qty;
    }

    const winStart = Math.min(extLen - 1, shipDay + minTransit);
    const landFullDay = Math.min(extLen - 1, shipDay + maxTransit);
    const nextFirstLandDay = Math.min(extLen - 1, shipDay + cadence + minTransit);
    const simEnd = Math.min(extLen - 1, Math.max(landFullDay + 5, nextFirstLandDay + 5));

    let stNew = 0;
    let peakDos = 0;
    let postLandDos = 0;
    let minDosInCycle = Infinity;

    for (let i = 0; i <= simEnd; i++) {
      stNew += newArrivals[i] + tempAdd[i];
      // Demand on new listing starts once old listing sells out (or tiny warm-up during overlap)
      const activeNewDemand = i >= handoverStartDay ? extNewDemand[i] : 0;
      if (i >= winStart) {
        // Compute DOS using new listing demand curve starting from max(i, handoverStartDay)
        const refIdx = Math.max(i, handoverStartDay);
        const cd = calcForwardDos(stNew, refIdx, extNewDemand, tailAvg * newVelocityRatio);
        if (i <= Math.min(extLen - 1, landFullDay + 3) && cd > peakDos) peakDos = cd;
        if (i === landFullDay) postLandDos = cd;
        if (i <= nextFirstLandDay && cd < minDosInCycle) minDosInCycle = cd;
      }
      stNew = Math.max(0, stNew - activeNewDemand);
    }

    return {
      peakDos,
      postLandDos,
      minDosInCycle: minDosInCycle === Infinity ? postLandDos : minDosInCycle,
    };
  };

  if (actualShipDay !== null && actualShipDay < horizon && hasDemand) {
    // First handover batch on actualShipDay + subsequent cadence batches
    const maxShipDay = Math.max(actualShipDay, horizon - minTransit - 3);
    for (let shipDay = actualShipDay; shipDay <= maxShipDay; shipDay += cadence) {
      const isFirst = shipDay === actualShipDay;
      const shipDate = extDates[shipDay];
      const baseEval = evalNewCandidate(shipDay, [], isFirst);

      if (
        !isFirst &&
        baseEval.postLandDos >= targetFloor + bandWidth * 0.25 &&
        baseEval.minDosInCycle >= targetMin + 1
      ) {
        continue;
      }

      const refDemandDay = Math.max(shipDay + minTransit, handoverStartDay);
      const estCycleDemand = sumDemandOverDays(
        Math.min(extLen - 1, refDemandDay),
        targetMax + cadence + 10,
        extNewDemand,
        tailAvg * newVelocityRatio
      );
      const maxBoxes = Math.max(20, Math.ceil((estCycleDemand * 1.6) / boxPcs));

      let loC = 0;
      let hiC = maxBoxes;
      while (loC < hiC) {
        const mid = Math.ceil((loC + hiC) / 2);
        const res = evalNewCandidate(shipDay, splitAcrossWarehouses(mid * boxPcs, shipDate, channel), isFirst);
        if (res.peakDos <= targetCeil) loC = mid;
        else hiC = mid - 1;
      }
      const bCeil = loC;

      let loF = 0;
      let hiF = maxBoxes;
      while (loF < hiF) {
        const mid = Math.floor((loF + hiF) / 2);
        const res = evalNewCandidate(shipDay, splitAcrossWarehouses(mid * boxPcs, shipDate, channel), isFirst);
        if (res.postLandDos >= targetPostGoal) hiF = mid;
        else loF = mid + 1;
      }
      const bTarget = loF;

      let chosenBoxes = Math.min(bTarget, bCeil);
      if (isFirst && chosenBoxes <= 0) {
        chosenBoxes = Math.max(1, bTarget);
      } else if (!isFirst && chosenBoxes === 0 && baseEval.minDosInCycle < Math.max(5, targetMin - 8)) {
        chosenBoxes = 1;
      }
      if (chosenBoxes <= 0) continue;

      const qty = chosenBoxes * boxPcs;
      const splits = splitAcrossWarehouses(qty, shipDate, channel);
      const finalEval = evalNewCandidate(shipDay, splits, isFirst);

      for (const sp of splits) {
        const arrIdx = shipDay + sp.transitDays;
        if (arrIdx < extLen) {
          newArrivals[arrIdx] += sp.qty;
          newArrivalDetails[arrIdx].push({
            type: isFirst ? 'new_first' : 'new_rolling',
            shipDate,
            region: sp.name,
            qty: sp.qty,
            etaDate: sp.etaDate,
          });
        }
      }

      newBatches.push({
        isFirst,
        label: isFirst ? '新链接首批衔接发货' : '新链接滚动补货',
        shipDay,
        shipDate,
        qty,
        boxes: chosenBoxes,
        boxPcs,
        channelName: channel.name,
        warehouseSplits: splits,
        peakDosAfter: Math.round(finalEval.peakDos * 10) / 10,
        postDosAfter: Math.round(finalEval.postLandDos * 10) / 10,
      });
    }
  }

  // Step 4: Build 180-day dual-track daily series (Old Listing + New Listing + Combined)
  const series = [];
  let runOld = mskuObj.inventory.on_shelf;
  let runNew = 0;
  for (let i = 0; i < horizon; i++) {
    runOld += existingArrivals[i];
    runNew += newArrivals[i];

    const oldStart = Math.round(runOld);
    const newStart = Math.round(runNew);
    const combinedStart = oldStart + newStart;

    const oldDemandToday = extOldDemand[i];
    const newDemandToday = i >= handoverStartDay ? extNewDemand[i] : 0;

    // Combined forward DOS uses oldDemand up to oldSelloutDay, then newDemand afterwards
    const activeCurveRef = i < handoverStartDay ? extOldDemand : extNewDemand;
    const activeTail = i < handoverStartDay ? tailAvg : tailAvg * newVelocityRatio;

    const oldDos = calcForwardDos(oldStart, i, extOldDemand, tailAvg);
    const newDos =
      newStart > 0
        ? calcForwardDos(newStart, Math.max(i, handoverStartDay), extNewDemand, tailAvg * newVelocityRatio)
        : 0;
    const combinedDos = calcForwardDos(combinedStart, i, activeCurveRef, activeTail);

    series.push({
      dayIndex: i,
      date: extDates[i],
      month: mskuResult.dailySeries[i].month,
      events: mskuResult.dailySeries[i].events,
      oldDemand: Math.round(oldDemandToday * 100) / 100,
      newDemand: Math.round(newDemandToday * 100) / 100,
      oldShelf: oldStart,
      oldDos,
      newShelf: newStart,
      newDos,
      combinedShelf: combinedStart,
      combinedDos,
      oldInboundQty: existingArrivals[i],
      newInboundQty: newArrivals[i],
      newArrivalDetails: newArrivalDetails[i],
      isOldSelloutDay: oldSelloutDay === i,
    });

    runOld = Math.max(0, runOld - oldDemandToday);
    runNew = Math.max(0, runNew - newDemandToday);
  }

  // Step 5: Check domestic / PO supply coverage & FIFO source split across newBatches (can re-label FNSKU!)
  const firstBatch = newBatches[0] || null;
  const firstBatchQty = firstBatch?.qty || 0;
  const localReady = (mskuObj.inventory.local_valid || 0) + (mskuObj.inventory.local_qc || 0);
  const overseaReady =
    (g.includeOverseaInShippable ? mskuObj.inventory.oversea_valid || 0 : 0) +
    (g.includeAwdInShippable ? mskuObj.inventory.awd_valid || 0 : 0);
  const pb = mskuResult.poBreakdown;
  const poInTransit = pb ? pb.poEffectiveInTransit : (mskuObj.inventory.purchase_in_transit || 0);
  const poPlanQty = pb ? pb.poEffectivePlan : (mskuObj.inventory.purchase_plan || 0);
  const ownPoPool = pb
    ? Math.max(0, pb.poEffectiveInTransit + pb.poEffectivePlan - (pb.poBorrowedQty || 0))
    : poInTransit + poPlanQty;
  const borrowedPoPool = pb ? (pb.poBorrowedQty || 0) : 0;
  const totalPoPool = ownPoPool + borrowedPoPool;

  let repRemLocal = localReady;
  let repRemOversea = overseaReady;
  let repRemOwnPo = ownPoPool;
  let repRemBorrowedPo = borrowedPoPool;
  for (const nb of newBatches) {
    let need = nb.qty;
    const fromLocal = Math.min(need, Math.max(0, repRemLocal));
    repRemLocal -= fromLocal;
    need -= fromLocal;
    const fromOversea = Math.min(need, Math.max(0, repRemOversea));
    repRemOversea -= fromOversea;
    need -= fromOversea;
    const fromOwnPo = Math.min(need, Math.max(0, repRemOwnPo));
    repRemOwnPo -= fromOwnPo;
    need -= fromOwnPo;
    const fromBorrowedPo = Math.min(need, Math.max(0, repRemBorrowedPo));
    repRemBorrowedPo -= fromBorrowedPo;
    need -= fromBorrowedPo;
    const fromPo = fromOwnPo + fromBorrowedPo;
    const fromNewOrder = Math.max(0, need);
    nb.sourceSplit = { fromLocal, fromOversea, fromPo, fromOwnPo, fromBorrowedPo, fromNewOrder };
  }

  const canUseLocalRelabel = firstBatchQty > 0 && localReady >= firstBatchQty;
  const canUseLocalPlusPo = firstBatchQty > 0 && localReady + totalPoPool >= firstBatchQty;
  const needNewPoQty =
    firstBatchQty > 0 ? roundUpToBox(Math.max(0, firstBatchQty - localReady - totalPoPool), boxPcs) : 0;

  let statusLevel = 'ready'; // 'ready' | 'urgent' | 'gap' | 'no_sellout'
  let statusSummary = '';
  if (!hasDemand) {
    statusLevel = 'no_sellout';
    statusSummary = '当前老链接预测日销为 0，无法测算售罄日期，可先在上方填入预期日销';
  } else if (oldSelloutDay === null) {
    statusLevel = 'no_sellout';
    statusSummary = '老链接库存可售超过 365 天，暂不触发换新链接发运点';
  } else if (gapDays > 0) {
    statusLevel = 'gap';
    statusSummary = `老链接将于 ${oldSelloutDate} 清完，按当前渠道已晚发 ${shipOverdueDays} 天，即使今日立即发运预计仍有 ${gapDays} 天断档；建议立即切换美森快船或空派头批衔接！`;
  } else if (shipOverdueDays > 0) {
    statusLevel = 'urgent';
    statusSummary = `已超过提前 ${overlapBufferDays} 天缓冲的理想发运日 ${shipOverdueDays} 天，建议立即安排新链接首批发货，仍可在老链接 ${oldSelloutDate} 清完前接上！`;
  } else if (actualShipDay <= 7) {
    statusLevel = 'urgent';
    statusSummary = `距离新链接首批海运发运日（${extDates[actualShipDay]}）仅剩 ${actualShipDay} 天，请尽快备货贴新 FNSKU 标并建仓！`;
  } else {
    statusLevel = 'ready';
    statusSummary = `时间充裕：老链接预计 ${oldSelloutDate} 清完，新链接于 ${extDates[actualShipDay]} 发出首批 ${firstBatchQty.toLocaleString()} 件，首仓 ${extDates[actualFirstArriveDay]} 上架，无缝接棒！`;
  }

  return {
    baseDate,
    overlapBufferDays,
    alignMode,
    alignTransitDays,
    newVelocityRatio,
    factoryLeadDays,
    channel,
    minTransit,
    weightedTransit,
    maxTransit,
    oldSelloutDay,
    oldSelloutDate,
    oldSelloutBeyondHorizon,
    targetArriveDate: targetArriveDayRaw !== null ? addDays(baseDate, targetArriveDayRaw) : null,
    idealShipDate: idealShipDayRaw !== null ? addDays(baseDate, idealShipDayRaw) : null,
    actualShipDay,
    actualShipDate: actualShipDay !== null ? extDates[actualShipDay] : null,
    shipOverdueDays,
    idealOrderDate: idealOrderDayRaw !== null ? addDays(baseDate, idealOrderDayRaw) : null,
    orderOverdueDays,
    actualFirstArriveDay,
    actualFirstArriveDate: actualFirstArriveDay !== null ? extDates[actualFirstArriveDay] : null,
    gapDays,
    firstBatch,
    newBatches,
    localReady,
    poInTransit,
    canUseLocalRelabel,
    canUseLocalPlusPo,
    needNewPoQty,
    statusLevel,
    statusSummary,
    series,
  };
}
