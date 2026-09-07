import React, { useState, useEffect } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, Users, Crown, Smartphone, Loader2, X, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { User } from '../types';
import { fetchPaginatedUsers, formatJoinedDate } from '../api';

interface CountryUserListProps {
  onUserClick: (userId: string) => void;
}

export const CountryUserList: React.FC<CountryUserListProps> = ({ onUserClick }) => {
  const { countryName: paramCountry } = useParams<{ countryName: string }>();
  const location = useLocation();
  const routeMatch = location.pathname.match(/^\/global-reach\/country\/(.+)$/);
  const countryName = decodeURIComponent(paramCountry || (routeMatch ? routeMatch[1] : ''));
  const navigate = useNavigate();

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState<{ android: number; ios: number; other: number; premium: number; premiumAndroid: number; premiumIos: number } | null>(null);
  const limit = 15;

  // Load country users
  useEffect(() => {
    if (!countryName) return;
    let isMounted = true;
    const loadUsers = async () => {
      setLoading(true);
      try {
        const res = await fetchPaginatedUsers(page, limit, activeSearch, countryName);
        if (isMounted) {
          setUsers(res.users);
          setTotal(res.pagination.total);
          setTotalPages(res.pagination.totalPages || Math.ceil((res.pagination.total || 0) / limit) || 1);
          if (res.stats) setStats(res.stats);
        }
      } catch (err) {
        console.error('Failed to fetch country users:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadUsers();
    return () => { isMounted = false; };
  }, [countryName, page, activeSearch]);

  const flag = users[0]?.flag || '🌐';
  const totalAndroid = stats ? stats.android : users.filter(u => u.platform === 'android').length;
  const totaliOS = stats ? stats.ios : users.filter(u => u.platform === 'ios').length;
  const totalPremium = stats ? stats.premium : users.filter(u => u.isPremium).length;
  const totalPremiumAndroid = stats ? stats.premiumAndroid : users.filter(u => u.isPremium && u.platform === 'android').length;
  const totalPremiumIos = stats ? stats.premiumIos : users.filter(u => u.isPremium && u.platform === 'ios').length;

  const androidPct = total > 0 ? ((totalAndroid / total) * 100).toFixed(1) : '0';
  const iosPct = total > 0 ? ((totaliOS / total) * 100).toFixed(1) : '0';
  const premAndroidPct = totalPremium > 0 ? ((totalPremiumAndroid / totalPremium) * 100).toFixed(1) : '0';
  const premIosPct = totalPremium > 0 ? ((totalPremiumIos / totalPremium) * 100).toFixed(1) : '0';

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/global-reach')}
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition-colors flex items-center justify-center cursor-pointer shadow-2xs"
            title="Back to Demography"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="h-6 w-px bg-slate-200" />
          <div className="flex items-center gap-2.5">
            <span className="text-2xl">{flag}</span>
            <div>
              <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                {countryName} Users
                <span className="text-xs font-semibold px-2.5 py-0.5 bg-indigo-50 text-indigo-600 rounded-full">
                  {total} Registered
                </span>
              </h2>
              <p className="text-xs text-slate-400">Demography breakdown for {countryName}</p>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="flex items-center gap-2">
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setActiveSearch(search);
                  setPage(1);
                }
              }}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-8 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-700 font-medium"
            />
            {search && (
              <button
                onClick={() => {
                  setSearch('');
                  setActiveSearch('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            onClick={() => {
              setActiveSearch(search);
              setPage(1);
            }}
            className="bg-indigo-600 text-white px-3 py-1.5 rounded-xl text-xs font-bold hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer"
          >
            Search
          </button>
        </div>
      </div>

      {/* Summary Stat Cards for Country */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-slate-500 text-xs font-semibold mb-0.5">Total Registered</p>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-xl font-bold text-slate-800">{total.toLocaleString()}</h3>
              <div className="text-xs font-semibold bg-slate-50 border border-slate-100 px-2.5 py-0.5 rounded-lg flex items-center gap-2">
                <span className="text-emerald-600 font-bold">Android: {totalAndroid.toLocaleString()} ({androidPct}%)</span>
                <span className="text-slate-300">•</span>
                <span className="text-blue-600 font-bold">iOS: {totaliOS.toLocaleString()} ({iosPct}%)</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Platform breakdown for {countryName}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-indigo-600 text-white">
            <Users className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-slate-500 text-xs font-semibold mb-0.5">Premium Subscribers</p>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-xl font-bold text-slate-800 flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-amber-500" />
                {totalPremium.toLocaleString()}
              </h3>
              <div className="text-xs font-semibold bg-amber-50 border border-amber-100 px-2.5 py-0.5 rounded-lg flex items-center gap-2">
                <span className="text-emerald-700 font-bold">Android: {totalPremiumAndroid.toLocaleString()} ({premAndroidPct}%)</span>
                <span className="text-amber-300">•</span>
                <span className="text-blue-700 font-bold">iOS: {totalPremiumIos.toLocaleString()} ({premIosPct}%)</span>
              </div>
            </div>
            <p className="text-[11px] text-amber-600 font-medium mt-0.5">
              {total > 0 ? ((totalPremium / total) * 100).toFixed(1) : 0}% country conversion rate
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-500 text-white">
            <Crown className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Main Full-Page Table */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center flex flex-col items-center justify-center">
            <Loader2 className="w-7 h-7 text-indigo-500 animate-spin mb-2" />
            <p className="text-xs font-semibold text-slate-500">Loading {countryName} user list...</p>
          </div>
        ) : users.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-xs">
            No users found from {countryName} matching your search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase bg-slate-50/50">
                  <th className="text-left py-3 px-4">User</th>
                  <th className="text-left py-3 px-4">Email</th>
                  <th className="text-left py-3 px-4">Platform</th>
                  <th className="text-left py-3 px-4">Cases Played</th>
                  <th className="text-left py-3 px-4">Joined Date</th>
                  <th className="text-left py-3 px-4">Status</th>
                  <th className="text-right py-3 px-4">Activity</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr
                    key={u._id}
                    onClick={() => onUserClick(u._id)}
                    className="border-b border-slate-50 hover:bg-indigo-50/60 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold">
                          {u.name?.[0] || '?'}
                        </div>
                        <span className="text-xs font-bold text-slate-800">{u.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500">{u.email || 'N/A'}</td>
                    <td className="py-3 px-4">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg ${u.platform === 'android' ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600'}`}>
                        {u.platform === 'android' ? 'Android' : (u.platform === 'ios' ? 'iOS' : 'Other')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-bold text-indigo-600">{(u as any).casesPlayed || 0}</td>
                    <td className="py-3 px-4 text-xs text-slate-500 font-medium" title={new Date(u.createdAt).toLocaleString()}>
                      {formatJoinedDate(u.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      {u.isPremium ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 bg-amber-50 px-2.5 py-1 rounded-lg">
                          <Crown className="w-3.5 h-3.5 text-amber-500" /> Premium
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400 font-medium">Free</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => navigate(`/users/${u._id}/timeline`)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100/80 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                        title="View Complete User Timeline"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Timeline
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer Pagination */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Showing <span className="font-bold text-slate-700">{total > 0 ? (page - 1) * limit + 1 : 0}</span> to{' '}
            <span className="font-bold text-slate-700">{Math.min(page * limit, total)}</span> of{' '}
            <span className="font-bold text-slate-700">{total}</span> users (15 per page)
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1 || loading}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Previous
            </button>
            <span className="text-xs font-semibold text-slate-600 px-2">
              {page} / {totalPages}
            </span>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
