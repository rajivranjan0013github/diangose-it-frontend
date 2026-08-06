import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  Filter,
  Gamepad2,
  Globe,
  Loader2,
  Search,
  Send,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { fetchCampaignUsers, sendCampaignNotification } from '../api';
import { getCountryFromTimezone } from '../shared/countryMapper.js';
import { CampaignFilters, CampaignUsersResponse } from '../types';

const getCountryDisplay = (country?: string, flag?: string, timezone?: string | null) => {
  const normalizedCountry = country?.trim();
  const hasCountry = Boolean(normalizedCountry && normalizedCountry.toLowerCase() !== 'unknown');

  if (!hasCountry && timezone?.trim()) {
    return getCountryFromTimezone(timezone);
  }

  return {
    country: hasCountry ? normalizedCountry : 'Not recorded',
    flag: hasCountry ? (flag || '🌐') : '—',
  };
};

const EMPTY_FILTERS: CampaignFilters = {
  startDate: '',
  endDate: '',
  premium: 'all',
  minCases: '',
  maxCases: '',
  search: '',
  countries: [],
};

const toDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getCalendarDays = (month: Date) => {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  return [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => new Date(year, monthIndex, index + 1)),
  ];
};

const validateFilters = (filters: CampaignFilters) => {
  if (Boolean(filters.startDate) !== Boolean(filters.endDate)) {
    return 'Select both a start date and an end date.';
  }
  if (filters.startDate && filters.startDate > filters.endDate) {
    return 'Start date must be on or before end date.';
  }
  if (filters.minCases && filters.maxCases && Number(filters.minCases) > Number(filters.maxCases)) {
    return 'Minimum cases cannot exceed maximum cases.';
  }
  return null;
};

const parseCustomData = (value: string) => {
  if (!value.trim()) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('Custom data must be valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
    || Object.values(parsed).some(item => typeof item !== 'string')) {
    throw new Error('Custom data must be an object containing only string values.');
  }
  return parsed as Record<string, string>;
};

interface NotificationCampaignProps {
  countries: Array<{ name: string; flag?: string }>;
}

export const NotificationCampaign: React.FC<NotificationCampaignProps> = ({ countries }) => {
  const [draftFilters, setDraftFilters] = useState<CampaignFilters>({ ...EMPTY_FILTERS });
  const [activeFilters, setActiveFilters] = useState<CampaignFilters>({ ...EMPTY_FILTERS });
  const [data, setData] = useState<CampaignUsersResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [hasAppliedFilters, setHasAppliedFilters] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const countryMenuRef = useRef<HTMLDivElement>(null);
  const dateMenuRef = useRef<HTMLDivElement>(null);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [customData, setCustomData] = useState('');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const hasUnappliedChanges = JSON.stringify(draftFilters) !== JSON.stringify(activeFilters);
  const countryOptions = Array.from(
    new Map<string, { name: string; flag?: string }>(countries.map(country => [country.name, country])).values()
  )
    .sort((first, second) => first.name.localeCompare(second.name));
  const filteredCountryOptions = countryOptions.filter(country =>
    country.name.toLowerCase().includes(countrySearch.trim().toLowerCase())
  );
  const formatShortDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const dateRangeLabel = draftFilters.startDate
    ? `${formatShortDate(draftFilters.startDate)} – ${draftFilters.endDate ? formatShortDate(draftFilters.endDate) : 'Select end'}`
    : 'Select date range';
  const calendarDays = getCalendarDays(visibleMonth);
  const todayValue = toDateInputValue(new Date());
  const isCurrentMonth = visibleMonth.getFullYear() === new Date().getFullYear()
    && visibleMonth.getMonth() === new Date().getMonth();

  useEffect(() => {
    if (!hasAppliedFilters) return;
    let active = true;
    const loadUsers = async () => {
      setLoading(true);
      setFilterError(null);
      try {
        const response = await fetchCampaignUsers(activeFilters, page, 20);
        if (active) setData(response);
      } catch (error: any) {
        if (active) setFilterError(error.message || 'Failed to fetch filtered users.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadUsers();
    return () => { active = false; };
  }, [activeFilters, page, refreshKey, hasAppliedFilters]);

  useEffect(() => {
    const handleOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (dateMenuOpen && dateMenuRef.current && !dateMenuRef.current.contains(target)) {
        setDateMenuOpen(false);
      }
      if (countryMenuOpen && countryMenuRef.current && !countryMenuRef.current.contains(target)) {
        setCountryMenuOpen(false);
        setCountrySearch('');
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDateMenuOpen(false);
        setCountryMenuOpen(false);
        setCountrySearch('');
      }
    };

    document.addEventListener('pointerdown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [dateMenuOpen, countryMenuOpen]);

  const updateFilter = <K extends keyof CampaignFilters>(key: K, value: CampaignFilters[K]) => {
    setDraftFilters(current => ({ ...current, [key]: value }));
  };

  const applyFilters = () => {
    const error = validateFilters(draftFilters);
    if (error) {
      setFilterError(error);
      return;
    }
    setFilterError(null);
    setPage(1);
    setLoading(true);
    setData(null);
    setHasAppliedFilters(true);
    setActiveFilters({ ...draftFilters });
    setCountryMenuOpen(false);
    setCountrySearch('');
    setDateMenuOpen(false);
    setSendResult(null);
  };

  const clearFilters = () => {
    setDraftFilters({ ...EMPTY_FILTERS });
    setActiveFilters({ ...EMPTY_FILTERS });
    setPage(1);
    setLoading(false);
    setData(null);
    setHasAppliedFilters(false);
    setFilterError(null);
    setSendResult(null);
    setCountryMenuOpen(false);
    setCountrySearch('');
    setDateMenuOpen(false);
  };

  const toggleCountry = (country: string) => {
    setDraftFilters(current => ({
      ...current,
      countries: current.countries.includes(country)
        ? current.countries.filter(item => item !== country)
        : [...current.countries, country],
    }));
  };

  const selectRangeDate = (date: Date) => {
    const value = toDateInputValue(date);
    if (value > todayValue) return;
    setDraftFilters(current => {
      if (!current.startDate || current.endDate) {
        return { ...current, startDate: value, endDate: '' };
      }
      if (value < current.startDate) {
        return { ...current, startDate: value, endDate: current.startDate };
      }
      return { ...current, endDate: value };
    });
  };

  const handleSend = async () => {
    if (!hasAppliedFilters || hasUnappliedChanges || loading) {
      setSendResult({ type: 'error', message: 'Apply the current filters and wait for the audience preview before sending.' });
      return;
    }
    if (!title.trim() || !body.trim()) {
      setSendResult({ type: 'error', message: 'Notification title and body are required.' });
      return;
    }
    if (!data?.summary.withToken) {
      setSendResult({ type: 'error', message: 'No matching users have a notification token.' });
      return;
    }

    let parsedData: Record<string, string> | undefined;
    try {
      parsedData = parseCustomData(customData);
    } catch (error: any) {
      setSendResult({ type: 'error', message: error.message });
      return;
    }

    const confirmed = window.confirm(
      `Send this notification to ${data.summary.withToken.toLocaleString()} matching users? This action cannot be undone.`
    );
    if (!confirmed) return;

    setSending(true);
    setSendResult(null);
    try {
      const result = await sendCampaignNotification(activeFilters, {
        title: title.trim(),
        body: body.trim(),
        imageUrl: imageUrl.trim() || undefined,
        data: parsedData,
      });
      setSendResult({
        type: 'success',
        message: `Sent ${result.successCount.toLocaleString()} notifications. ${result.failureCount.toLocaleString()} failed${result.invalidTokensRemoved ? `; ${result.invalidTokensRemoved} stale tokens removed` : ''}.`,
      });
      setTitle('');
      setBody('');
      setImageUrl('');
      setCustomData('');
      setRefreshKey(key => key + 1);
    } catch (error: any) {
      setSendResult({ type: 'error', message: error.message || 'Failed to send campaign.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-600 text-white shadow-lg shadow-indigo-500/20">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-800">Notification Campaign</h2>
              <p className="text-xs text-slate-500">Filter an audience, review it, then send one notification to every eligible device.</p>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm">
            <p className="text-[10px] uppercase font-bold text-slate-400">Matched</p>
            <p className="text-lg font-bold text-slate-800">{data?.summary.total.toLocaleString() ?? '—'}</p>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 shadow-sm">
            <p className="text-[10px] uppercase font-bold text-emerald-600">With token</p>
            <p className="text-lg font-bold text-emerald-700">{data?.summary.withToken.toLocaleString() ?? '—'}</p>
          </div>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="w-4 h-4 text-indigo-600" />
          <h3 className="font-bold text-slate-800">Audience filters</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <label className="xl:col-span-2">
            <span className="block text-xs font-bold text-slate-600 mb-1.5">Search user</span>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
              <input
                value={draftFilters.search}
                onChange={event => updateFilter('search', event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') applyFilters(); }}
                placeholder="Name or email"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </label>
          <div ref={dateMenuRef} className="relative">
            <span className="block text-xs font-bold text-slate-600 mb-1.5">Join date range</span>
            <button
              type="button"
              onClick={() => {
                const next = !dateMenuOpen;
                if (next && draftFilters.startDate) {
                  const selected = new Date(`${draftFilters.startDate}T00:00:00`);
                  setVisibleMonth(new Date(selected.getFullYear(), selected.getMonth(), 1));
                }
                setDateMenuOpen(next);
                setCountryMenuOpen(false);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <span className={`flex items-center gap-1.5 truncate ${draftFilters.startDate ? 'text-slate-700' : 'text-slate-400'}`}>
                <Calendar className="w-3.5 h-3.5" /> {dateRangeLabel}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>
            {dateMenuOpen && (
              <div className="absolute z-30 mt-1 w-72 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-xl p-3">
                <div className="flex items-center justify-between mb-3">
                  <button
                    type="button"
                    onClick={() => setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
                    aria-label="Previous month"
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <p className="text-sm font-bold text-slate-700">
                    {visibleMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                  </p>
                  <button
                    type="button"
                    onClick={() => setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
                    disabled={isCurrentMonth}
                    aria-label="Next month"
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-7 mb-1">
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => (
                    <span key={day} className="text-center text-[10px] font-bold text-slate-400 py-1">{day}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-y-1">
                  {calendarDays.map((date, index) => {
                    if (!date) return <span key={`empty-${index}`} />;
                    const value = toDateInputValue(date);
                    const isStart = value === draftFilters.startDate;
                    const isEnd = value === draftFilters.endDate;
                    const isFuture = value > todayValue;
                    const isInRange = Boolean(
                      draftFilters.startDate
                      && draftFilters.endDate
                      && value > draftFilters.startDate
                      && value < draftFilters.endDate
                    );
                    return (
                      <button
                        type="button"
                        key={value}
                        onClick={() => selectRangeDate(date)}
                        disabled={isFuture}
                        aria-label={date.toLocaleDateString()}
                        className={`h-8 text-xs font-semibold transition-colors ${
                          isFuture
                            ? 'text-slate-300 cursor-not-allowed'
                            : isStart || isEnd
                            ? 'bg-indigo-600 text-white rounded-lg'
                            : isInRange
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'text-slate-600 rounded-lg hover:bg-slate-100'
                        }`}
                      >
                        {date.getDate()}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-400 mt-2 text-center">
                  {!draftFilters.startDate || draftFilters.endDate ? 'Select the start date' : 'Select the end date'}
                </p>
                <div className="border-t border-slate-100 mt-3 pt-2 flex justify-between">
                  <button
                    type="button"
                    onClick={() => setDraftFilters(current => ({ ...current, startDate: '', endDate: '' }))}
                    className="text-[11px] font-bold text-rose-500 hover:text-rose-600"
                  >
                    Clear
                  </button>
                  <button type="button" onClick={() => setDateMenuOpen(false)} className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700">Done</button>
                </div>
              </div>
            )}
          </div>
          <label>
            <span className="block text-xs font-bold text-slate-600 mb-1.5">Premium status</span>
            <select
              value={draftFilters.premium}
              onChange={event => updateFilter('premium', event.target.value as CampaignFilters['premium'])}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All users</option>
              <option value="true">Premium only</option>
              <option value="false">Free only</option>
            </select>
          </label>
          <div ref={countryMenuRef} className="relative">
            <span className="block text-xs font-bold text-slate-600 mb-1.5">Countries</span>
            <button
              type="button"
              onClick={() => {
                setCountryMenuOpen(open => !open);
                setDateMenuOpen(false);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                {draftFilters.countries.length ? `${draftFilters.countries.length} selected` : 'All countries'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>
            {countryMenuOpen && (
              <div className="absolute z-30 mt-1 w-64 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                <div className="p-2 border-b border-slate-100">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="search"
                      value={countrySearch}
                      onChange={event => setCountrySearch(event.target.value)}
                      placeholder="Search countries"
                      autoFocus
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto p-2 space-y-0.5">
                  {filteredCountryOptions.map(country => (
                    <label key={country.name} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={draftFilters.countries.includes(country.name)}
                        onChange={() => toggleCountry(country.name)}
                        className="accent-indigo-600"
                      />
                      <span>{country.flag || '🌐'}</span>
                      <span className="truncate">{country.name}</span>
                    </label>
                  ))}
                  {filteredCountryOptions.length === 0 && (
                    <p className="px-2 py-4 text-center text-xs text-slate-400">No countries found</p>
                  )}
                </div>
                <div className="border-t border-slate-100 p-2 flex justify-between">
                  <button type="button" onClick={() => updateFilter('countries', [])} className="text-[11px] font-bold text-rose-500 hover:text-rose-600">Clear</button>
                  <button type="button" onClick={() => { setCountryMenuOpen(false); setCountrySearch(''); }} className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700">Done</button>
                </div>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label>
              <span className="block text-xs font-bold text-slate-600 mb-1.5">Min cases</span>
              <input
                type="number"
                min="0"
                value={draftFilters.minCases}
                onChange={event => updateFilter('minCases', event.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </label>
            <label>
              <span className="block text-xs font-bold text-slate-600 mb-1.5">Max cases</span>
              <input
                type="number"
                min="0"
                value={draftFilters.maxCases}
                onChange={event => updateFilter('maxCases', event.target.value)}
                placeholder="Any"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </label>
          </div>
        </div>
        {draftFilters.countries.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {draftFilters.countries.map(country => {
              const option = countryOptions.find(item => item.name === country);
              return (
                <button
                  type="button"
                  key={country}
                  onClick={() => toggleCountry(country)}
                  className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-full px-2 py-1 text-[11px] font-semibold hover:bg-indigo-100"
                >
                  {option?.flag || '🌐'} {country} <X className="w-3 h-3" />
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button
            onClick={applyFilters}
            disabled={loading}
            className="inline-flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Filter className="w-4 h-4" />}
            Apply filters
          </button>
          <button onClick={clearFilters} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100">
            <X className="w-4 h-4" /> Clear
          </button>
          {filterError && <p className="text-sm font-semibold text-rose-600">{filterError}</p>}
          {hasUnappliedChanges && !filterError && (
            <p className="text-sm font-semibold text-amber-600">Filters changed—apply them before sending.</p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden min-w-0">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <h3 className="font-bold text-slate-800">Filtered users</h3>
            </div>
            <span className="text-xs font-semibold text-slate-500">Page {data?.pagination.page ?? page} of {data?.pagination.totalPages ?? 1}</span>
          </div>
          {!hasAppliedFilters ? (
            <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-center px-6">
              <Filter className="w-10 h-10 mb-3" />
              <p className="font-semibold text-slate-600">Apply filters to find users</p>
              <p className="text-xs mt-1">No users are loaded until you click Apply filters.</p>
            </div>
          ) : loading ? (
            <div className="h-64 flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
          ) : !data?.users.length ? (
            <div className="h-64 flex flex-col items-center justify-center text-slate-400">
              <Users className="w-10 h-10 mb-3" />
              <p className="font-semibold">No users match these filters</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">User</th>
                    <th className="px-3 py-2.5">Joined</th>
                    <th className="px-3 py-2.5">Country</th>
                    <th className="px-3 py-2.5">Cases</th>
                    <th className="px-3 py-2.5">Token</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.users.map(user => {
                    const location = getCountryDisplay(user.country, user.flag, user.timezone);

                    return (
                    <tr key={user._id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <p className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                          {user.name || 'Anonymous'}
                          {user.isPremium && <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-100" aria-label="Premium user" />}
                        </p>
                        <p className="text-xs text-slate-500">{user.email}</p>
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 mt-1">
                          <Smartphone className="w-3 h-3" /> {user.platform || 'Unknown'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">
                        <Calendar className="w-3.5 h-3.5 inline mr-1" />
                        {new Date(user.createdAt).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </td>
                      <td className="px-3 py-2.5 text-xs font-medium text-slate-600 whitespace-nowrap">
                        <span className="mr-1">{location.flag}</span>{location.country}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1 text-sm font-bold text-indigo-600"><Gamepad2 className="w-4 h-4" /> {user.casesPlayed}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center ${user.hasFcmToken ? 'text-emerald-600' : 'text-rose-500'}`}
                          title={user.hasFcmToken ? 'Token present' : 'Token missing'}
                          aria-label={user.hasFcmToken ? 'Token present' : 'Token missing'}
                        >
                          {user.hasFcmToken ? <CheckCircle2 className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                        </span>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="p-3 border-t border-slate-100 flex items-center justify-between">
            <button
              onClick={() => setPage(current => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
            ><ChevronLeft className="w-4 h-4" /> Previous</button>
            <button
              onClick={() => setPage(current => Math.min(data?.pagination.totalPages || current, current + 1))}
              disabled={page >= (data?.pagination.totalPages || 1) || loading}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
            >Next <ChevronRight className="w-4 h-4" /></button>
          </div>
        </section>

        <section className="bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-200 rounded-xl p-4 shadow-sm xl:sticky xl:top-4">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="p-2 bg-indigo-600 rounded-lg text-white"><Send className="w-4 h-4" /></div>
            <div>
              <h3 className="font-bold text-slate-800">Compose notification</h3>
              <p className="text-xs text-slate-500">Targets {data?.summary.withToken.toLocaleString() ?? 0} token-bearing users</p>
            </div>
          </div>
          <div className="space-y-3">
            <label className="block">
              <span className="block text-xs font-bold text-slate-600 mb-1.5">Title *</span>
              <input value={title} maxLength={200} onChange={event => setTitle(event.target.value)} className="w-full px-3 py-2 bg-white rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-slate-600 mb-1.5">Message *</span>
              <textarea value={body} maxLength={4000} rows={3} onChange={event => setBody(event.target.value)} className="w-full px-3 py-2 bg-white rounded-lg border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-slate-600 mb-1.5">Image URL</span>
              <input type="url" value={imageUrl} onChange={event => setImageUrl(event.target.value)} placeholder="https://..." className="w-full px-3 py-2 bg-white rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-slate-600 mb-1.5">Custom data (JSON)</span>
              <textarea value={customData} rows={2} onChange={event => setCustomData(event.target.value)} placeholder='{"screen":"home"}' className="w-full px-3 py-2 bg-white rounded-lg border border-slate-200 text-xs font-mono resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <span className="text-[10px] text-slate-400">All values must be strings.</span>
            </label>
            {sendResult && (
              <div className={`p-3 rounded-xl border text-sm font-semibold ${sendResult.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                {sendResult.message}
              </div>
            )}
            <button
              onClick={handleSend}
              disabled={sending || loading || !hasAppliedFilters || hasUnappliedChanges || !title.trim() || !body.trim() || !data?.summary.withToken}
              className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 text-white py-2.5 rounded-lg text-sm font-bold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-indigo-500/20"
            >
              {sending ? <><Loader2 className="w-5 h-5 animate-spin" /> Sending campaign...</> : <><Send className="w-5 h-5" /> Send to filtered users</>}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
