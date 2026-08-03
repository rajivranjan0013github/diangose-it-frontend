import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Globe, TrendingUp, Users, Crown, Search, ArrowUp, ArrowDown, ArrowUpDown, Loader2, X } from 'lucide-react';
import { DemographyData, AnalyticsSummary } from '../types';
import { fetchDemographyData } from '../api';

interface GlobalReachProps {
  summary: AnalyticsSummary;
  demoTimeRange: any;
}

export const GlobalReach: React.FC<GlobalReachProps> = ({
  summary,
  demoTimeRange,
}) => {
  const navigate = useNavigate();
  const [demoData, setDemoData] = useState<DemographyData | null>(null);
  const [loading, setLoading] = useState(false);
  const [countrySearchTerm, setCountrySearchTerm] = useState('');
  const [countrySortBy, setCountrySortBy] = useState<'users' | 'premium' | 'name' | 'conversion'>('users');
  const [countrySortOrder, setCountrySortOrder] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      setLoading(true);
      try {
        const data = await fetchDemographyData(demoTimeRange > 0 || typeof demoTimeRange === 'object' ? demoTimeRange : undefined);
        if (isMounted) setDemoData(data);
      } catch (err) {
        console.error('Failed to fetch demography data:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadData();
    return () => { isMounted = false; };
  }, [demoTimeRange]);

  const countries = demoData?.countries || summary.timezoneDistribution;
  const demoTotalUsers = demoData?.totalUsers ?? summary.totalUsers;
  const demoPremiumUsers = demoData?.premiumUsers ?? summary.premiumUsers;
  const demoConvRate = demoData?.conversionRate ?? summary.conversionRate;
  const demoTopMarket = demoData?.topMarket || countries[0];
  const demoTimeLabel = typeof demoTimeRange === 'object' ? `${demoTimeRange.startDate} to ${demoTimeRange.endDate}` : (demoTimeRange === 0 ? 'All Time' : `Last ${demoTimeRange} Days`);

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      {loading && (
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 bg-indigo-50 px-3 py-1 rounded-lg w-fit">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" /> Updating demography statistics...
        </div>
      )}

      {/* Global Reach Stat Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl shadow-xs border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-slate-500 text-xs font-semibold mb-0.5">Total Countries</p>
            <h3 className="text-lg font-bold text-slate-800">{countries.length}</h3>
            <p className="text-[11px] text-indigo-600 font-medium mt-0.5">{demoTimeLabel}</p>
          </div>
          <div className="p-2 rounded-lg bg-indigo-600">
            <Globe className="w-4 h-4 text-white" />
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl shadow-xs border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-slate-500 text-xs font-semibold mb-0.5">Top Market</p>
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-1.5">
              <span>{demoTopMarket?.flag || '🌐'}</span>
              <span className="truncate max-w-[100px]">{demoTopMarket?.name || 'N/A'}</span>
            </h3>
            <p className="text-[11px] text-emerald-600 font-medium mt-0.5">
              {demoTopMarket?.value?.toLocaleString() || 0} users ({demoTotalUsers > 0 ? ((demoTopMarket?.value || 0) / demoTotalUsers * 100).toFixed(1) : 0}%)
            </p>
          </div>
          <div className="p-2 rounded-lg bg-emerald-500">
            <TrendingUp className="w-4 h-4 text-white" />
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl shadow-xs border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-slate-500 text-xs font-semibold mb-0.5">Total Users</p>
            <h3 className="text-lg font-bold text-slate-800">{demoTotalUsers.toLocaleString()}</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">{demoTimeLabel}</p>
          </div>
          <div className="p-2 rounded-lg bg-indigo-500">
            <Users className="w-4 h-4 text-white" />
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl shadow-xs border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-slate-500 text-xs font-semibold mb-0.5">Premium Subscribers</p>
            <h3 className="text-lg font-bold text-slate-800 flex items-center gap-1">
              <Crown className="w-4 h-4 text-amber-500" />
              {demoPremiumUsers.toLocaleString()}
            </h3>
            <p className="text-[11px] text-amber-600 font-medium mt-0.5">{demoConvRate}% Conv.</p>
          </div>
          <div className="p-2 rounded-lg bg-amber-500">
            <Crown className="w-4 h-4 text-white" />
          </div>
        </div>
      </div>

      {/* Main Full-Page Global Reach Table */}
      <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-indigo-500" />
            <h3 className="font-bold text-slate-800 text-sm">Country Breakdown</h3>
            <span className="text-[11px] font-semibold px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded-full ml-1.5">
              {countries.length} Countries
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Sort by Premium Quick Toggle */}
            <button
              onClick={() => {
                if (countrySortBy === 'premium') {
                  setCountrySortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
                } else {
                  setCountrySortBy('premium');
                  setCountrySortOrder('desc');
                }
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                countrySortBy === 'premium'
                  ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Crown className={`w-3 h-3 ${countrySortBy === 'premium' ? 'text-white' : 'text-amber-500'}`} />
              Sort by Premium
              {countrySortBy === 'premium' && (
                countrySortOrder === 'desc' ? <ArrowDown className="w-3 h-3 ml-0.5" /> : <ArrowUp className="w-3 h-3 ml-0.5" />
              )}
            </button>

            {/* Search Input for Country */}
            <div className="relative min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={countrySearchTerm}
                onChange={(e) => setCountrySearchTerm(e.target.value)}
                placeholder="Search country..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-7 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all placeholder:text-slate-400 text-slate-700 font-medium"
              />
              {countrySearchTerm && (
                <button
                  onClick={() => setCountrySearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-500 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="sticky top-0 bg-white shadow-xs z-10">
              <tr className="border-b border-slate-100">
                <th
                  onClick={() => {
                    if (countrySortBy === 'name') {
                      setCountrySortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
                    } else {
                      setCountrySortBy('name');
                      setCountrySortOrder('asc');
                    }
                  }}
                  className="text-left py-2 px-3 text-[11px] font-bold text-slate-500 uppercase cursor-pointer hover:text-indigo-600 transition-colors select-none"
                >
                  <div className="flex items-center gap-1">
                    Country
                    {countrySortBy === 'name' ? (
                      countrySortOrder === 'asc' ? <ArrowUp className="w-3 h-3 text-indigo-600" /> : <ArrowDown className="w-3 h-3 text-indigo-600" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-300 opacity-60" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => {
                    if (countrySortBy === 'users') {
                      setCountrySortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
                    } else {
                      setCountrySortBy('users');
                      setCountrySortOrder('desc');
                    }
                  }}
                  className="text-right py-2 px-3 text-[11px] font-bold text-slate-500 uppercase cursor-pointer hover:text-indigo-600 transition-colors select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    Total Users
                    {countrySortBy === 'users' ? (
                      countrySortOrder === 'desc' ? <ArrowDown className="w-3 h-3 text-indigo-600" /> : <ArrowUp className="w-3 h-3 text-indigo-600" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-300 opacity-60" />
                    )}
                  </div>
                </th>
                <th className="text-right py-2 px-3 text-[11px] font-bold text-slate-500 uppercase">Share</th>
                <th className="text-right py-2 px-3 text-[11px] font-bold text-slate-500 uppercase">iOS Share</th>
                <th
                  onClick={() => {
                    if (countrySortBy === 'premium') {
                      setCountrySortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
                    } else {
                      setCountrySortBy('premium');
                      setCountrySortOrder('desc');
                    }
                  }}
                  className="text-right py-2 px-3 text-[11px] font-bold text-amber-600 uppercase cursor-pointer hover:text-amber-700 transition-colors select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    Premium
                    {countrySortBy === 'premium' ? (
                      countrySortOrder === 'desc' ? <ArrowDown className="w-3 h-3 text-amber-600" /> : <ArrowUp className="w-3 h-3 text-amber-600" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-300 opacity-60" />
                    )}
                  </div>
                </th>
                <th
                  onClick={() => {
                    if (countrySortBy === 'conversion') {
                      setCountrySortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
                    } else {
                      setCountrySortBy('conversion');
                      setCountrySortOrder('desc');
                    }
                  }}
                  className="text-right py-2 px-3 text-[11px] font-bold text-emerald-600 uppercase cursor-pointer hover:text-emerald-700 transition-colors select-none"
                >
                  <div className="flex items-center justify-end gap-1">
                    Conv. Rate
                    {countrySortBy === 'conversion' ? (
                      countrySortOrder === 'desc' ? <ArrowDown className="w-3 h-3 text-emerald-600" /> : <ArrowUp className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-300 opacity-60" />
                    )}
                  </div>
                </th>
                <th className="text-right py-2 px-3 text-[11px] font-bold text-amber-600 uppercase">Premium Share</th>
              </tr>
            </thead>
            <tbody>
              {countries
                .filter(tz => tz.name.toLowerCase().includes(countrySearchTerm.toLowerCase().trim()))
                .sort((a, b) => {
                  if (countrySortBy === 'premium') {
                    const pA = a.premiumUsers || 0;
                    const pB = b.premiumUsers || 0;
                    return countrySortOrder === 'desc' ? pB - pA : pA - pB;
                  } else if (countrySortBy === 'conversion') {
                    const cA = a.value > 0 ? (a.premiumUsers || 0) / a.value : 0;
                    const cB = b.value > 0 ? (b.premiumUsers || 0) / b.value : 0;
                    return countrySortOrder === 'desc' ? cB - cA : cA - cB;
                  } else if (countrySortBy === 'name') {
                    return countrySortOrder === 'asc'
                      ? a.name.localeCompare(b.name)
                      : b.name.localeCompare(a.name);
                  } else {
                    return countrySortOrder === 'desc' ? b.value - a.value : a.value - b.value;
                  }
                })
                .map((tz) => {
                  const globalUserShare = demoTotalUsers > 0
                    ? ((tz.value / demoTotalUsers) * 100).toFixed(1)
                    : '0';
                  const countryConvRate = tz.value > 0
                    ? (((tz.premiumUsers || 0) / tz.value) * 100).toFixed(1)
                    : '0';
                  const globalPremiumShare = demoPremiumUsers > 0
                    ? (((tz.premiumUsers || 0) / demoPremiumUsers) * 100).toFixed(1)
                    : '0';
                  const androidCount = tz.androidUsers || 0;
                  const iosCount = tz.iosUsers || 0;
                  const countryTotal = tz.value || 0;
                  const iosPct = countryTotal > 0 ? Math.round((iosCount / countryTotal) * 100) : 0;
                  const androidPct = countryTotal > 0 ? Math.round((androidCount / countryTotal) * 100) : 0;

                  return (
                    <tr
                      key={tz.name}
                      onClick={() => navigate(`/global-reach/country/${encodeURIComponent(tz.name)}`)}
                      className="border-b border-slate-50 hover:bg-indigo-50/70 transition-colors cursor-pointer group"
                    >
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <span className="text-base">{tz.flag || '🌐'}</span>
                          <span className="text-xs font-medium text-slate-800 group-hover:text-indigo-600 transition-colors">{tz.name}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span className="text-xs font-bold text-indigo-600">
                          {tz.value.toLocaleString()}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span className="inline-flex items-center justify-end px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700">
                          {globalUserShare}%
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span className="inline-flex items-center justify-end px-2 py-0.5 rounded text-[11px] font-bold bg-blue-50/90 text-blue-700 border border-blue-100/80" title={`iOS: ${iosCount} users (${iosPct}%) | Android: ${androidCount} users (${androidPct}%)`}>
                          {iosPct}%
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        {(tz.premiumUsers || 0) > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">
                            <Crown className="w-3 h-3 text-amber-500" />
                            {(tz.premiumUsers || 0).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">0</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right">
                        {(tz.premiumUsers || 0) > 0 ? (
                          <span className="inline-flex items-center justify-end px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-700">
                            {countryConvRate}%
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">0%</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right">
                        {(tz.premiumUsers || 0) > 0 ? (
                          <span className="inline-flex items-center justify-end px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100/70 text-amber-800">
                            {globalPremiumShare}%
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">0%</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
            <tfoot className="sticky bottom-0 bg-slate-100/90 backdrop-blur-xs font-bold text-slate-800 border-t-2 border-slate-200">
              <tr>
                <td className="py-2 px-3 text-[11px] font-bold text-slate-700 uppercase">
                  Total {demoTimeLabel}
                </td>
                <td className="py-2 px-3 text-right text-xs font-bold text-indigo-600">
                  {demoTotalUsers.toLocaleString()}
                </td>
                <td className="py-2 px-3 text-right">
                  <span className="text-[11px] font-bold text-slate-700">100%</span>
                </td>
                <td className="py-2 px-3 text-right">
                  <span className="inline-flex items-center justify-end px-2 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-800">
                    {demoTotalUsers > 0 ? Math.round((countries.reduce((acc, c) => acc + (c.iosUsers || 0), 0) / demoTotalUsers) * 100) : 0}%
                  </span>
                </td>
                <td className="py-2 px-3 text-right">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded">
                    <Crown className="w-3 h-3 text-amber-600" />
                    {demoPremiumUsers.toLocaleString()}
                  </span>
                </td>
                <td className="py-2 px-3 text-right">
                  <span className="inline-flex items-center justify-end px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800">
                    {demoConvRate}%
                  </span>
                </td>
                <td className="py-2 px-3 text-right">
                  <span className="text-[11px] font-bold text-amber-800">100%</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
