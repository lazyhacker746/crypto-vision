import React, { useState, useEffect, useMemo } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import {
  TrendingUp, Activity, Calendar, Download, RefreshCw, AlertCircle,
  ArrowRight, Database, Maximize2, ChevronLeft, Settings, ShieldCheck,
  Eye, X, Table
} from 'lucide-react';

// ==========================================
// MODULE 1: CSV EXPORTER
// ==========================================
const CSVExporter = {
  download: (data, filename) => {
    if (!data || data.length === 0) return;
    const headers = Object.keys(data[0]).join(',');
    const rows = data.map(row =>
      Object.values(row).map(value => typeof value === 'string' ? `"${value}"` : value).join(',')
    );
    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join('\n');
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};

// ==========================================
// MODULE 2: DATA LOADER & CLEANER (API)
// ==========================================
const DataLoader = {
  async fetchAndCleanData(coinId, days) {
    try {
      // 1. Fetch Raw Data
      const response = await fetch(
        `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`
      );
      if (!response.ok) throw new Error("API Limit Reached. Wait a moment.");
      const rawData = await response.json();

      const rawPrices = rawData.prices.map(([timestamp, price]) => ({
        timestamp,
        price
      }));

      // 2. Automated Cleaning Pipeline
      return this.cleanDataPipeline(rawPrices);

    } catch (error) {
      throw error;
    }
  },

  cleanDataPipeline(rawItems) {
    if (!rawItems || !Array.isArray(rawItems)) return [];

    // --- TECHNIQUE 1: MISSING VALUE IMPUTATION (Forward Fill) ---
    // Financial data often has gaps. We assume the last price holds true until a new one appears.
    let filledData = [];
    for (let i = 0; i < rawItems.length; i++) {
      let item = { ...rawItems[i] };

      // Check for invalid price (null, NaN, or zero)
      if (item.price === null || isNaN(item.price) || item.price <= 0) {
        if (filledData.length > 0) {
          item.price = filledData[filledData.length - 1].price; // Copy previous
          item.wasFilled = true;
        }
      }
      filledData.push(item);
    }

    // --- TECHNIQUE 2: OUTLIER DETECTION (Rolling Z-Score) ---
    // We smooth out extreme spikes that are statistically improbable (e.g., API glitches).
    const windowSize = 5;
    const threshold = 3; // 3 Standard Deviations

    const cleanedData = filledData.map((point, idx, arr) => {
      // Create UI properties
      const uiPoint = {
        date: new Date(point.timestamp),
        dateStr: new Date(point.timestamp).toISOString().split('T')[0],
        displayDate: new Date(point.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        price: point.price,
        type: 'History'
      };

      if (idx < windowSize || idx >= arr.length - windowSize) return uiPoint;

      // Calculate local statistics
      const start = idx - windowSize;
      const end = idx + windowSize;
      const windowSlice = arr.slice(start, end + 1).map(p => p.price);

      const mean = windowSlice.reduce((sum, val) => sum + val, 0) / windowSlice.length;
      const variance = windowSlice.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / windowSlice.length;
      const stdDev = Math.sqrt(variance);

      // If price deviates significantly, smooth it to the local mean
      if (stdDev > 0 && Math.abs(point.price - mean) > threshold * stdDev) {
         return { ...uiPoint, price: mean, wasOutlier: true };
      }

      return uiPoint;
    });

    return cleanedData;
  }
};

// ==========================================
// MODULE 3: PREDICTOR ENGINE
// ==========================================
const CryptoPredictor = {
  trainAndPredict(historicalData, forecastDays) {
    const n = historicalData.length;
    if (n === 0) return [];

    // Linear Trend
    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    historicalData.forEach((point, i) => {
      sumX += i; sumY += point.price; sumXY += (i * point.price); sumXX += (i * i);
    });
    const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;

    // Volatility Pattern
    const residuals = historicalData.map((p, i) => p.price / ((slope * i) + intercept));
    const recentPattern = residuals.slice(-60);

    // Forecast
    const lastDate = historicalData[n - 1].date;
    const futureData = [];

    for (let i = 1; i <= forecastDays; i++) {
      const nextDate = new Date(lastDate);
      nextDate.setDate(lastDate.getDate() + i);

      const trendPrice = (slope * (n + i)) + intercept;
      const volatilityFactor = recentPattern.length > 0
        ? recentPattern[(i - 1) % recentPattern.length]
        : 1;

      const predictedPrice = Math.max(0, trendPrice * volatilityFactor);

      futureData.push({
        dateStr: nextDate.toISOString().split('T')[0],
        displayDate: nextDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        monthYear: nextDate.toLocaleString('default', { month: 'long', year: 'numeric' }),
        price: predictedPrice,
        type: 'Forecast'
      });
    }
    return futureData;
  }
};

// ==========================================
// UI COMPONENTS
// ==========================================
const SummaryStats = ({ current, predicted, growth, loading }) => {
  if (loading) return <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8 animate-pulse">{[1,2,3].map(i => <div key={i} className="h-32 bg-slate-800 border border-slate-700 rounded-xl"></div>)}</div>;
  if (!current) return null;

  const isPos = growth >= 0;
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl relative overflow-hidden group hover:border-blue-500/50 transition-all">
        <Activity className="absolute top-4 right-4 opacity-10 w-12 h-12" />
        <p className="text-slate-400 text-xs font-bold uppercase tracking-wider">Current Price</p>
        <p className="text-2xl font-bold text-white mt-1">${current.toLocaleString(undefined, {maximumFractionDigits: 2})}</p>
      </div>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl relative overflow-hidden group hover:border-purple-500/50 transition-all">
        <Calendar className="absolute top-4 right-4 opacity-10 w-12 h-12" />
        <p className="text-slate-400 text-xs font-bold uppercase tracking-wider">Target Price</p>
        <p className="text-2xl font-bold text-white mt-1">${predicted.toLocaleString(undefined, {maximumFractionDigits: 2})}</p>
      </div>
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl relative overflow-hidden group hover:border-emerald-500/50 transition-all">
        <TrendingUp className="absolute top-4 right-4 opacity-10 w-12 h-12" />
        <p className="text-slate-400 text-xs font-bold uppercase tracking-wider">Growth</p>
        <div className={`flex items-center gap-2 text-2xl font-bold mt-1 ${isPos ? 'text-emerald-400' : 'text-rose-400'}`}>
          {isPos ? '+' : ''}{growth.toFixed(2)}%
          <TrendingUp className={`w-5 h-5 ${!isPos && 'rotate-180'}`} />
        </div>
      </div>
    </div>
  );
};

const CsvViewerModal = ({ isOpen, onClose, title, data }) => {
  if (!isOpen) return null;
  const headers = data.length > 0 ? Object.keys(data[0]) : [];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[80vh] flex flex-col shadow-2xl">
        <div className="flex justify-between items-center p-6 border-b border-slate-800">
           <h3 className="text-xl font-bold text-white flex items-center gap-2">
             <Table className="text-blue-400"/> {title}
           </h3>
           <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
             <X size={24} />
           </button>
        </div>
        <div className="overflow-auto p-0">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-950 sticky top-0 z-10">
              <tr>
                {headers.map(h => (
                  <th key={h} className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {data.map((row, i) => (
                <tr key={i} className="hover:bg-slate-800/50 transition-colors">
                  {headers.map(h => (
                    <td key={h} className="p-4 text-sm text-slate-300 font-mono whitespace-nowrap">
                      {row[h]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-slate-800 bg-slate-900/50 rounded-b-2xl flex justify-between items-center">
           <span className="text-slate-500 text-xs ml-2">
             Showing {data.length} rows
           </span>
           <div className="flex gap-2">
             <button onClick={() => CSVExporter.download(data, `${title}.csv`)} className="flex items-center gap-2 text-sm bg-blue-600/10 text-blue-400 hover:bg-blue-600/20 border border-blue-600/20 rounded-lg px-4 py-2 font-medium transition-colors">
               <Download size={16} /> Download
             </button>
             <button onClick={onClose} className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-2 rounded-lg text-sm font-medium transition-colors">
               Close
             </button>
           </div>
        </div>
      </div>
    </div>
  );
};

const ChartComponent = ({ data, color, height = 400 }) => (
  <div style={{ height: `${height}px`, width: '100%' }}>
    <ResponsiveContainer>
      <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`grad${color}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={color} stopOpacity={0.3}/>
            <stop offset="95%" stopColor={color} stopOpacity={0}/>
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
        <XAxis
          dataKey="displayDate"
          stroke="#475569"
          tick={{fill: '#64748b', fontSize: 11}}
          tickLine={false}
          axisLine={false}
          minTickGap={40}
        />
        <YAxis
          stroke="#475569"
          tick={{fill: '#64748b', fontSize: 11}}
          tickFormatter={(v) => `$${v.toLocaleString(undefined, { notation: "compact" })}`}
          tickLine={false}
          axisLine={false}
          domain={['auto', 'auto']}
        />
        <Tooltip
          contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
          itemStyle={{ color: '#fff' }}
          formatter={(v) => [`$${v.toLocaleString()}`, 'Price']}
        />
        <Area
          type="monotone"
          dataKey="price"
          stroke={color}
          fill={`url(#grad${color})`}
          strokeWidth={2}
        />
      </AreaChart>
    </ResponsiveContainer>
  </div>
);

// ==========================================
// MAIN APP
// ==========================================
const App = () => {
  const [coinId, setCoinId] = useState('bitcoin');
  const [historyDays, setHistoryDays] = useState('365');
  const [forecastMonths, setForecastMonths] = useState(6);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Data Flow States
  const [cleanData, setCleanData] = useState([]);
  const [forecastData, setForecastData] = useState([]);
  const [combinedChartData, setCombinedChartData] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState(null);

  // CSV Modal State
  const [csvModal, setCsvModal] = useState({ isOpen: false, data: [], title: '' });

  // AUTOMATED PIPELINE: Fetch -> Clean -> Predict
  const fetchAndProcess = async () => {
    setLoading(true); setError(null); setSelectedMonth(null);
    try {
      // 1. Fetch & Clean (Combined step)
      const cleanedHistory = await DataLoader.fetchAndCleanData(coinId, historyDays);
      setCleanData(cleanedHistory);

      // 2. Predict
      const forecast = CryptoPredictor.trainAndPredict(cleanedHistory, forecastMonths * 30);
      setForecastData(forecast);

      // 3. Prepare Visuals
      const historyPoints = cleanedHistory.map(d => ({ ...d, historyPrice: d.price, forecastPrice: null }));
      const forecastPoints = forecast.map(d => ({ ...d, historyPrice: null, forecastPrice: d.price }));

      // Stitch
      if (historyPoints.length > 0 && forecastPoints.length > 0) {
          const lastHist = historyPoints[historyPoints.length - 1];
          forecastPoints.unshift({
              ...lastHist,
              historyPrice: null,
              forecastPrice: lastHist.price
          });
      }
      setCombinedChartData([...historyPoints, ...forecastPoints]);

    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAndProcess(); }, [coinId, historyDays, forecastMonths]);

  // Derived Data
  const summary = useMemo(() => {
    if (!cleanData.length || !forecastData.length) return null;
    const curr = cleanData[cleanData.length - 1].price;
    const pred = forecastData[forecastData.length - 1].price;
    return { current: curr, predicted: pred, growth: ((pred - curr) / curr) * 100 };
  }, [cleanData, forecastData]);

  const monthlyData = useMemo(() => {
    const groups = {};
    forecastData.forEach(item => {
      if (!groups[item.monthYear]) groups[item.monthYear] = [];
      groups[item.monthYear].push(item);
    });
    return Object.entries(groups).slice(0, forecastMonths);
  }, [forecastData, forecastMonths]);

  const selectedMonthData = useMemo(() =>
    selectedMonth ? monthlyData.find(([m]) => m === selectedMonth)?.[1] || [] : [],
  [selectedMonth, monthlyData]);

  // Viewer Handler
  const openCsvViewer = (data, title) => {
    const formattedData = data.map(({dateStr, price, type}) => ({
      Date: dateStr,
      Price: price.toFixed(2),
      Type: type
    }));
    setCsvModal({ isOpen: true, data: formattedData, title });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans p-4 md:p-8 selection:bg-blue-500/30">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* HEADER */}
        <div className="flex flex-col md:flex-row justify-between items-center bg-slate-900/50 p-6 rounded-2xl border border-slate-800 backdrop-blur-md sticky top-0 z-50">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent flex items-center gap-2">
              <Activity className="text-blue-400" /> CryptoVision
            </h1>
            <p className="text-slate-400 text-sm mt-1 flex items-center gap-1">
                Trend & Volatility Engine
                {!loading && (
                    <span className="text-emerald-500 flex items-center gap-1 text-xs bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 animate-in fade-in">
                        <ShieldCheck size={12} /> Auto-Cleaned
                    </span>
                )}
            </p>
          </div>
          <div className="flex items-center gap-4 mt-4 md:mt-0">
            <select
              value={coinId}
              onChange={(e) => setCoinId(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-lg px-4 py-2 cursor-pointer focus:ring-2 focus:ring-blue-500 outline-none"
            >
              {['bitcoin','ethereum','solana','ripple','cardano', 'polkadot'].map(c => <option key={c} value={c}>{c.toUpperCase()}</option>)}
            </select>
            <button onClick={fetchAndProcess} className="p-2 bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors" disabled={loading}>
              <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* CONFIG BAR */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap gap-6 items-center shadow-lg">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-slate-400" />
            <span className="text-sm text-slate-400">Training Data:</span>
            <select
              value={historyDays}
              onChange={(e) => setHistoryDays(e.target.value)}
              className="bg-slate-800 border-none text-blue-400 font-medium text-sm focus:ring-0 cursor-pointer hover:text-blue-300"
              disabled={loading}
            >
              <option value="90">Last 90 Days</option>
              <option value="180">Last 6 Months</option>
              <option value="365">Last 1 Year</option>
              <option value="max">All Time</option>
            </select>
          </div>
          <div className="h-4 w-px bg-slate-800 hidden md:block"></div>
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-slate-400" />
            <span className="text-sm text-slate-400">Prediction Horizon:</span>
            <input
              type="range" min="1" max="12"
              value={forecastMonths}
              onChange={(e) => setForecastMonths(Number(e.target.value))}
              className="accent-blue-500 w-24 cursor-pointer"
              disabled={loading}
            />
            <span className="text-sm font-medium text-blue-400 w-20">{forecastMonths} Months</span>
          </div>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-200 p-4 rounded-xl flex items-center gap-2 animate-in slide-in-from-top-2">
            <AlertCircle className="w-5 h-5"/>
            <span>{error}</span>
          </div>
        )}

        {/* ==================== VIEW LOGIC ==================== */}

        {!selectedMonth && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
            <SummaryStats {...summary} loading={loading} />

            {/* Main Chart */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl mb-8 relative">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <TrendingUp className="text-blue-400 w-5 h-5"/> Combined Trajectory
                  </h2>
                  <p className="text-slate-400 text-sm">Historical Data (Blue) + Simulation (Red)</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => openCsvViewer(combinedChartData, `${coinId}_full_dataset`)} className="bg-slate-800 text-slate-300 border border-slate-700 px-3 py-1.5 rounded-lg text-xs hover:bg-slate-700 transition-colors flex items-center gap-1">
                    <Eye className="w-3 h-3"/> View Data
                  </button>
                  <button onClick={() => CSVExporter.download(combinedChartData, `${coinId}_full.csv`)} className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-lg text-xs hover:bg-emerald-500/20 transition-colors flex items-center gap-1">
                    <Download className="w-3 h-3"/> Full Dataset
                  </button>
                </div>
              </div>

              <div className="h-[350px] w-full">
                  <ResponsiveContainer>
                    <AreaChart data={combinedChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gradHistory" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="gradForecast" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false}/>
                      <XAxis dataKey="displayDate" stroke="#475569" tick={{fill: '#64748b', fontSize: 11}} tickLine={false} axisLine={false} minTickGap={60} />
                      <YAxis domain={['auto','auto']} stroke="#475569" tick={{fill: '#64748b', fontSize: 11}} tickFormatter={(v) => `$${v.toLocaleString(undefined, { notation: "compact" })}`} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{backgroundColor:'#0f172a', borderColor:'#334155', borderRadius: '8px'}} itemStyle={{color:'#fff'}} formatter={(v, name) => [`$${v.toLocaleString()}`, name === 'historyPrice' ? 'History' : 'Forecast']} />
                      <Area type="monotone" dataKey="historyPrice" stroke="#3b82f6" fill="url(#gradHistory)" strokeWidth={2} name="History" animationDuration={1500} />
                      <Area type="monotone" dataKey="forecastPrice" stroke="#ef4444" fill="url(#gradForecast)" strokeWidth={2} name="Forecast" animationDuration={1500} />
                    </AreaChart>
                  </ResponsiveContainer>
              </div>
            </div>

            {/* Monthly Grid */}
            <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
              <Calendar className="text-emerald-400 w-5 h-5"/> Monthly Breakdown
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {monthlyData.map(([month, mData]) => (
                  <div key={month} onClick={() => setSelectedMonth(month)} className="bg-slate-900 border border-slate-800 p-4 rounded-xl hover:border-red-500/50 cursor-pointer group relative transition-all hover:bg-slate-900/80">
                    <Maximize2 className="absolute top-3 right-3 w-4 h-4 text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity" />
                    <div className="flex justify-between items-center mb-4">
                      <span className="font-bold text-slate-200 group-hover:text-white transition-colors">{month}</span>
                      <div className="flex gap-1 z-10">
                         <button onClick={(e) => { e.stopPropagation(); openCsvViewer(mData, `${coinId}_${month}`); }} className="p-1.5 hover:bg-slate-800 rounded text-slate-400 hover:text-blue-400 transition-colors"><Eye className="w-4 h-4"/></button>
                         <button onClick={(e) => { e.stopPropagation(); CSVExporter.download(mData, `${coinId}_${month}.csv`); }} className="p-1.5 hover:bg-slate-800 rounded text-slate-400 hover:text-blue-400 transition-colors"><Download className="w-4 h-4"/></button>
                      </div>
                    </div>
                    <ChartComponent data={mData} color="#ef4444" height={100} />
                    <div className="flex justify-between text-xs text-slate-500 mt-3 pt-3 border-t border-slate-800">
                      <span>Open: ${mData[0].price.toLocaleString(undefined, {maximumFractionDigits:0})}</span>
                      <span>Close: ${mData[mData.length-1].price.toLocaleString(undefined, {maximumFractionDigits:0})}</span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {selectedMonth && (
           <div className="animate-in fade-in slide-in-from-right-4 duration-300">
            <button onClick={() => setSelectedMonth(null)} className="flex items-center gap-2 text-slate-400 hover:text-white mb-4 transition-colors font-medium"><ChevronLeft className="w-5 h-5" /> Back to Dashboard</button>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
              <div className="flex justify-between items-center mb-8">
                <div><h2 className="text-3xl font-bold">{selectedMonth} Forecast</h2><p className="text-slate-400 text-sm mt-1">Detailed volatility and trend breakdown</p></div>
                <div className="flex gap-2">
                  <button onClick={() => openCsvViewer(selectedMonthData, `${coinId}_${selectedMonth}`)} className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-lg text-sm transition-colors border border-slate-700"><Eye className="w-4 h-4"/> View Data</button>
                  <button onClick={() => CSVExporter.download(selectedMonthData, `${coinId}_${selectedMonth}.csv`)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-sm transition-colors"><Download className="w-4 h-4"/> Download CSV</button>
                </div>
              </div>
              <div className="bg-slate-950/50 rounded-xl p-4 border border-slate-800"><ChartComponent data={selectedMonthData} color="#ef4444" height={400} /></div>
            </div>
           </div>
        )}
      </div>

      {/* CSV VIEWER MODAL */}
      <CsvViewerModal
        isOpen={csvModal.isOpen}
        data={csvModal.data}
        title={csvModal.title}
        onClose={() => setCsvModal({ ...csvModal, isOpen: false })}
      />
    </div>
  );
};

export default App;