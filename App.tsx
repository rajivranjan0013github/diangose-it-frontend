
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Routes, Route, Navigate, useParams } from 'react-router-dom';
import {
  Users,
  Gamepad2,
  Smartphone,
  Crown,
  LayoutDashboard,
  CheckCircle2,
  Calendar,
  Activity,
  TrendingUp,
  Globe,
  Clock,
  ChevronDown,
  Loader2,
  List,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
  UserX,
  PlayCircle,
  Timer,
  Bell,
  Send,
  Library,
  HelpCircle,
  Copy,
  LogOut,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  PanelLeftClose,
  PanelLeftOpen,
  Menu
} from 'lucide-react';
import {
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, AreaChart, Area, BarChart, Bar, ReferenceLine
} from 'recharts';
import { fetchSummary, fetchRecentUsers, fetchPaginatedUsers, PaginatedUsersResponse, fetchUserDetails, sendNotification, sendNotificationByTopic, fetchCases, fetchCategories, fetchCasesByCategory, fetchActiveUsersByDate, fetchActiveQuizUsersByDate, ActiveUsersByDateResponse, fetchDemographyData, formatJoinedDate, fetchUserJoinsByPeriod } from './api';
import { TimeRange, AnalyticsSummary, User, UserDetails, Case, Category, SendNotificationRequest, DemographyData, JoinGranularity, JoinPeriodResponse } from './types';
import { GlobalReach } from './components/GlobalReach';
import { CountryUserList } from './components/CountryUserList';
import { NotificationCampaign } from './components/NotificationCampaign';
import { UserTimeline } from './components/UserTimeline';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6'];

const StatsCard = ({ title, value, icon: Icon, trend, color, subText }: any) => (
  <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex items-start justify-between gap-3 hover:shadow-md transition-shadow">
    <div className="min-w-0 flex-1">
      <p className="text-slate-500 text-sm font-medium mb-1 truncate">{title}</p>
      <div className="flex items-baseline gap-2">
        <h3 className="text-2xl font-bold text-slate-800">{value}</h3>
        {trend && (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${
            trend.startsWith('+') ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-rose-50 text-rose-600 border border-rose-200'
          }`}>
            {trend}
          </span>
        )}
      </div>
      {subText && (
        <p className="text-xs mt-1 text-slate-400 font-normal">{subText}</p>
      )}
    </div>
    <div className={`p-3 rounded-xl ${color} flex-shrink-0`}>
      <Icon className="w-5 h-5 text-white" />
    </div>
  </div>
);

const LoadingSpinner = () => (
  <div className="flex items-center justify-center h-64">
    <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
  </div>
);

// Helper function to show time ago
const timeAgo = (dateString: string) => {
  const now = new Date();
  const date = new Date(dateString);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 4) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
};

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(!!localStorage.getItem('admin_password'));
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
    () => localStorage.getItem('sidebar_collapsed') === 'true'
  );
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  const activeTab = location.pathname.startsWith('/global-reach/country/')
    ? 'countryusers'
    : location.pathname.startsWith('/global-reach')
      ? 'globalreach'
      : location.pathname.startsWith('/users')
        ? (location.pathname.match(/^\/users\/([a-f0-9]{24})\/timeline$/i)
            ? 'usertimeline'
            : location.pathname.match(/^\/users\/([a-f0-9]{24})$/i)
              ? 'userdetails'
              : 'userlist')
        : location.pathname.startsWith('/campaign')
          ? 'campaign'
        : location.pathname.startsWith('/cases')
          ? 'cases'
          : 'overview';

  const todayStr = new Date().toISOString().split('T')[0];
  const thirtyDaysAgoStr = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const [timeRange, setTimeRange] = useState<any>(30);
  const [customStart, setCustomStart] = useState(thirtyDaysAgoStr);
  const [customEnd, setCustomEnd] = useState(todayStr);
  const [isCustomMode, setIsCustomMode] = useState(false);

  // User Joins chart grouping (day / week / month / year)
  const [joinGranularity, setJoinGranularity] = useState<JoinGranularity>('day');
  const [joinPeriodData, setJoinPeriodData] = useState<JoinPeriodResponse | null>(null);
  const [joinPeriodLoading, setJoinPeriodLoading] = useState(false);
  const [joinPeriodError, setJoinPeriodError] = useState<string | null>(null);

  // State for API data
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Pagination state for User List
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [pageLoading, setPageLoading] = useState(false);
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [activeSearchTerm, setActiveSearchTerm] = useState('');
  const [countrySearchTerm, setCountrySearchTerm] = useState('');
  const [countrySortBy, setCountrySortBy] = useState<'users' | 'premium' | 'name' | 'conversion'>('users');
  const [countrySortOrder, setCountrySortOrder] = useState<'asc' | 'desc'>('desc');
  const usersPerPage = 15;

  // Demography page independent state
  const [demoTimeRange, setDemoTimeRange] = useState<any>(0); // 0 = all time
  const [demoCustomStart, setDemoCustomStart] = useState(thirtyDaysAgoStr);
  const [demoCustomEnd, setDemoCustomEnd] = useState(todayStr);
  const [isDemoCustomMode, setIsDemoCustomMode] = useState(false);

  // User Details Page state
  const [selectedUserDetails, setSelectedUserDetails] = useState<UserDetails | null>(null);
  const [userDetailsLoading, setUserDetailsLoading] = useState(false);

  // Notification form state
  const [notificationTitle, setNotificationTitle] = useState('');
  const [notificationBody, setNotificationBody] = useState('');
  const [notificationImageUrl, setNotificationImageUrl] = useState('');
  const [notificationData, setNotificationData] = useState('');
  const [sendingNotification, setSendingNotification] = useState(false);
  const [notificationResult, setNotificationResult] = useState<{ type: 'success' | 'error', message: string } | null>(null);
  const [showSendByTopicModal, setShowSendByTopicModal] = useState(false);
  const [targetTopic, setTargetTopic] = useState('');

  // Cases state
  const [cases, setCases] = useState<Case[]>([]);
  const [casesLoading, setCasesLoading] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedCase, setSelectedCase] = useState<Case | null>(null);
  const [showCaseModal, setShowCaseModal] = useState(false);

  // Active Users by Date Modal state
  const [showActiveUsersModal, setShowActiveUsersModal] = useState(false);
  const [activeUsersDate, setActiveUsersDate] = useState<string | null>(null);
  const [activeUsersData, setActiveUsersData] = useState<ActiveUsersByDateResponse | null>(null);
  const [activeUsersLoading, setActiveUsersLoading] = useState(false);
  const [activeUsersModalType, setActiveUsersModalType] = useState<'simulation' | 'quiz'>('simulation');

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInput.trim()) {
      localStorage.setItem('admin_password', passwordInput);
      setIsAuthenticated(true);
      setAuthError(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('admin_password');
    setIsAuthenticated(false);
    window.location.reload();
  };

  const toggleSidebar = () => {
    setIsSidebarCollapsed(current => {
      const next = !current;
      localStorage.setItem('sidebar_collapsed', String(next));
      return next;
    });
  };

  // Fetch summary data when timeRange changes
  useEffect(() => {
    if (!isAuthenticated) return;

    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [summaryData, usersData] = await Promise.all([
          fetchSummary(timeRange),
          fetchRecentUsers(10)
        ]);
        setSummary(summaryData);
        setUsers(usersData);
      } catch (err: any) {
        if (err.message === 'Unauthorized') {
          setIsAuthenticated(false);
          setAuthError(true);
        } else {
          setError('Failed to load analytics data. Please ensure the backend is active and reachable.');
        }
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [timeRange, isAuthenticated]);

  // Fetch weekly / monthly / yearly join buckets when that view is selected
  useEffect(() => {
    if (!isAuthenticated || joinGranularity === 'day') return;
    let cancelled = false;
    const range = typeof timeRange === 'object' && timeRange?.startDate && timeRange?.endDate
      ? { startDate: timeRange.startDate, endDate: timeRange.endDate }
      : undefined;
    setJoinPeriodLoading(true);
    setJoinPeriodError(null);
    fetchUserJoinsByPeriod(joinGranularity, range)
      .then(data => { if (!cancelled) setJoinPeriodData(data); })
      .catch((err: any) => {
        if (cancelled) return;
        if (err.message === 'Unauthorized') {
          setIsAuthenticated(false);
          setAuthError(true);
        } else {
          setJoinPeriodError('Failed to load user joins.');
        }
        console.error(err);
      })
      .finally(() => { if (!cancelled) setJoinPeriodLoading(false); });
    return () => { cancelled = true; };
  }, [joinGranularity, timeRange, isAuthenticated]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setIsAuthenticated(false);
      setAuthError(true);
    };
    window.addEventListener('admin-unauthorized', handleUnauthorized);
    return () => window.removeEventListener('admin-unauthorized', handleUnauthorized);
  }, []);

  // Fetch paginated users when page changes or tab changes to userlist
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeTab === 'userlist') {
      const loadPaginatedUsers = async () => {
        setPageLoading(true);
        try {
          const data = await fetchPaginatedUsers(currentPage, usersPerPage, activeSearchTerm);
          setAllUsers(data.users);
          setTotalPages(data.pagination.totalPages);
          setTotalUsers(data.pagination.total);
        } catch (err) {
          console.error(err);
        } finally {
          setPageLoading(false);
        }
      };
      loadPaginatedUsers();
    }
  }, [activeTab, currentPage, activeSearchTerm, isAuthenticated]);

  // Reset page when active search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeSearchTerm]);

  // Fetch categories when cases tab is active
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeTab === 'cases') {
      setSelectedCategory(null); // Reset selected category when switching to cases tab
      const loadCategories = async () => {
        setCategoriesLoading(true);
        try {
          const data = await fetchCategories();
          setCategories(data);
        } catch (err) {
          console.error('Failed to fetch categories:', err);
        } finally {
          setCategoriesLoading(false);
        }
      };
      loadCategories();
    }
  }, [activeTab, isAuthenticated]);

  // Listen for direct URL route changes to /users/:userId
  useEffect(() => {
    if (!isAuthenticated) return;
    const match = location.pathname.match(/^\/users\/([a-f0-9]{24})$/i);
    if (match) {
      const userId = match[1];
      setUserDetailsLoading(true);
      setSelectedUserDetails(null);
      fetchUserDetails(userId)
        .then(details => setSelectedUserDetails(details))
        .catch(err => console.error('Failed to fetch user details:', err))
        .finally(() => setUserDetailsLoading(false));
    }
  }, [location.pathname, isAuthenticated]);

  const handleSearch = () => {
    setActiveSearchTerm(userSearchTerm);
  };

  const handleUserClick = (userId: string) => {
    navigate(`/users/${userId}`);
  };

  const handleBackToUserList = () => {
    navigate('/users');
    setSelectedUserDetails(null);
    // Reset notification form
    setNotificationTitle('');
    setNotificationBody('');
    setNotificationImageUrl('');
    setNotificationResult(null);
  };

  const handleSendNotification = async () => {
    if (!notificationTitle.trim() || !notificationBody.trim()) {
      setNotificationResult({ type: 'error', message: 'Title and body are required' });
      return;
    }

    if (!selectedUserDetails) return;

    setSendingNotification(true);
    setNotificationResult(null);

    const parseData = () => {
      if (!notificationData.trim()) return undefined;
      try {
        return JSON.parse(notificationData);
      } catch (e) {
        throw new Error('Invalid JSON format in custom data field');
      }
    };

    try {
      const dataPayload = parseData();
      await sendNotification(selectedUserDetails.user._id, {
        title: notificationTitle,
        body: notificationBody,
        imageUrl: notificationImageUrl || undefined,
        data: dataPayload,
      });

      setNotificationResult({
        type: 'success',
        message: `Notification sent successfully to ${selectedUserDetails.user.name}!`
      });

      // Clear form on success
      setNotificationTitle('');
      setNotificationBody('');
      setNotificationImageUrl('');
      setNotificationData('');

      // Auto-hide success message after 5 seconds
      setTimeout(() => {
        setNotificationResult(null);
      }, 5000);
    } catch (error: any) {
      setNotificationResult({
        type: 'error',
        message: error.message || 'Failed to send notification'
      });
    } finally {
      setSendingNotification(false);
    }
  };

  const handleNotifyByTopic = async () => {
    if (!targetTopic.trim() || !notificationTitle.trim() || !notificationBody.trim()) {
      setNotificationResult({ type: 'error', message: 'Topic, title, and body are required' });
      return;
    }

    setSendingNotification(true);
    setNotificationResult(null);

    const parseData = () => {
      if (!notificationData.trim()) return undefined;
      try {
        return JSON.parse(notificationData);
      } catch (e) {
        throw new Error('Invalid JSON format in custom data field');
      }
    };

    try {
      const dataPayload = parseData();
      await sendNotificationByTopic(targetTopic, {
        title: notificationTitle,
        body: notificationBody,
        imageUrl: notificationImageUrl || undefined,
        data: dataPayload,
      });

      setNotificationResult({
        type: 'success',
        message: `Notification sent successfully to topic: ${targetTopic}!`
      });

      // Clear form and close modal on success
      setTargetTopic('');
      setNotificationTitle('');
      setNotificationBody('');
      setNotificationImageUrl('');
      setNotificationData('');
      setShowSendByTopicModal(false);

      // Auto-hide success message after 5 seconds
      setTimeout(() => {
        setNotificationResult(null);
      }, 5000);
    } catch (error: any) {
      setNotificationResult({
        type: 'error',
        message: error.message || 'Failed to send notification'
      });
    } finally {
      setSendingNotification(false);
    }
  };

  const handleCategoryClick = async (categoryName: string) => {
    setSelectedCategory(categoryName);
    setCasesLoading(true);
    try {
      const data = await fetchCasesByCategory(categoryName);
      setCases(data);
    } catch (err) {
      console.error('Failed to fetch cases by category:', err);
    } finally {
      setCasesLoading(false);
    }
  };

  const handleBackToCategories = () => {
    setSelectedCategory(null);
    setCases([]);
  };

  const handleCaseClick = (caseItem: Case) => {
    setSelectedCase(caseItem);
    setShowCaseModal(true);
  };

  const handleCloseModal = () => {
    setShowCaseModal(false);
    setSelectedCase(null);
  };

  const handleBarClick = async (data: any) => {
    if (!data || !data.date) return;

    setActiveUsersModalType('simulation');
    setActiveUsersDate(data.date);
    setShowActiveUsersModal(true);
    setActiveUsersLoading(true);

    try {
      const result = await fetchActiveUsersByDate(data.date);
      setActiveUsersData(result);
    } catch (err) {
      console.error('Failed to fetch active users:', err);
      setActiveUsersData(null);
    } finally {
      setActiveUsersLoading(false);
    }
  };

  const handleQuizBarClick = async (data: any) => {
    if (!data || !data.date) return;

    setActiveUsersModalType('quiz');
    setActiveUsersDate(data.date);
    setShowActiveUsersModal(true);
    setActiveUsersLoading(true);

    try {
      const result = await fetchActiveQuizUsersByDate(data.date);
      setActiveUsersData(result);
    } catch (err) {
      console.error('Failed to fetch active quiz users:', err);
      setActiveUsersData(null);
    } finally {
      setActiveUsersLoading(false);
    }
  };

  const handleCloseActiveUsersModal = () => {
    setShowActiveUsersModal(false);
    setActiveUsersDate(null);
    setActiveUsersData(null);
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      // You could add a toast notification here
      console.log(`${label} copied to clipboard`);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 font-sans p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden p-8 animate-in fade-in zoom-in duration-300">
          <div className="flex justify-center mb-8">
            <div className="bg-indigo-600 p-4 rounded-2xl shadow-xl shadow-indigo-500/20">
              <Gamepad2 className="w-10 h-10 text-white" />
            </div>
          </div>

          <div className="text-center mb-10">
            <h1 className="text-3xl font-bold text-slate-900 mb-2">Welcome Back</h1>
            <p className="text-slate-500">Please enter the admin password to access the dashboard.</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-6">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Admin Password</label>
              <input
                type="password"
                placeholder="••••••••"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className={`w-full bg-slate-50 border ${authError ? 'border-rose-500 ring-rose-500/10' : 'border-slate-200 focus:border-indigo-500 ring-indigo-500/10'} rounded-2xl px-5 py-4 text-slate-800 focus:outline-none focus:ring-4 transition-all`}
                autoFocus
              />
              {authError && (
                <p className="text-rose-500 text-xs font-bold mt-3 animate-bounce">
                  Invalid password. Please try again.
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-bold shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 active:scale-[0.98] transition-all"
            >
              Enter Dashboard
            </button>
          </form>

          <p className="mt-10 text-center text-xs text-slate-400">
            Protected personal analytics website &copy; {new Date().getFullYear()}
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="bg-white p-8 rounded-2xl shadow-lg text-center max-w-md">
          <div className="text-rose-500 text-6xl mb-4">⚠️</div>
          <h2 className="text-xl font-bold text-slate-800 mb-2">Connection Error</h2>
          <p className="text-slate-500 mb-4">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="bg-indigo-600 text-white px-6 py-2 rounded-xl hover:bg-indigo-700 transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 font-sans">
      {/* Mobile Top Navigation Bar */}
      <div className="lg:hidden bg-slate-900 text-white flex items-center justify-between px-4 py-3 border-b border-slate-800 sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-1.5 rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            aria-label="Toggle Navigation Menu"
          >
            {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
          <div className="flex items-center gap-2">
            <div className="bg-indigo-500 p-1.5 rounded-lg shadow-lg shadow-indigo-500/20">
              <Gamepad2 className="w-4 h-4 text-white" />
            </div>
            <h1 className="text-base font-bold tracking-tight text-white">
              Diagnose <span className="text-indigo-400">It</span>
            </h1>
          </div>
        </div>
      </div>

      {/* Mobile Navigation Drawer Backdrop & Menu */}
      {isMobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200"
            onClick={() => setIsMobileMenuOpen(false)}
          />

          {/* Mobile Side Drawer */}
          <div className="relative w-4/5 max-w-xs bg-slate-900 text-white h-full flex flex-col justify-between p-4 shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            <div>
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="bg-indigo-500 p-1.5 rounded-lg">
                    <Gamepad2 className="w-4 h-4 text-white" />
                  </div>
                  <h2 className="text-base font-bold text-white">
                    Diagnose <span className="text-indigo-400">It</span>
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="space-y-1">
                {[
                  { id: 'overview', path: '/', icon: LayoutDashboard, label: 'Analytics Hub' },
                  { id: 'userlist', path: '/users', icon: List, label: 'User List' },
                  { id: 'globalreach', path: '/global-reach', icon: Globe, label: 'Demography' },
                  { id: 'campaign', path: '/campaign', icon: Bell, label: 'Campaign' },
                  { id: 'cases', path: '/cases', icon: Library, label: 'Cases' },
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      navigate(item.path);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all text-sm font-semibold cursor-pointer ${
                      activeTab === item.id
                        ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <item.icon className="w-5 h-5 flex-shrink-0" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>
            </div>

            <div className="pt-4 border-t border-slate-800">
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  handleLogout();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-all cursor-pointer"
              >
                <LogOut className="w-5 h-5 flex-shrink-0" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <aside className={`${isSidebarCollapsed ? 'w-16' : 'w-48'} bg-slate-900 text-white hidden lg:flex flex-col justify-between fixed h-full border-r border-slate-800 transition-[width] duration-300`}>
        <div className="p-3.5">
          <div className={`flex ${isSidebarCollapsed ? 'flex-col gap-3' : 'items-center justify-between'} mb-6 px-1`}>
            <div className="flex items-center gap-2">
              <div className="bg-indigo-500 p-1.5 rounded-lg shadow-lg shadow-indigo-500/20">
                <Gamepad2 className="w-4 h-4" />
              </div>
              {!isSidebarCollapsed && (
                <h1 className="text-base font-bold tracking-tight text-white">Diagnose <span className="text-indigo-400">It</span></h1>
              )}
            </div>
            <button
              type="button"
              onClick={toggleSidebar}
              title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!isSidebarCollapsed}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
            >
              {isSidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          <nav className="space-y-1">
            {[
              { id: 'overview', path: '/', icon: LayoutDashboard, label: 'Analytics Hub' },
              { id: 'userlist', path: '/users', icon: List, label: 'User List' },
              { id: 'globalreach', path: '/global-reach', icon: Globe, label: 'Demography' },
              { id: 'campaign', path: '/campaign', icon: Bell, label: 'Campaign' },
              { id: 'cases', path: '/cases', icon: Library, label: 'Cases' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => navigate(item.path)}
                title={isSidebarCollapsed ? item.label : undefined}
                aria-label={item.label}
                className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'} py-2 rounded-xl transition-all cursor-pointer text-xs font-semibold ${activeTab === item.id
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
              >
                <item.icon className="w-4 h-4 flex-shrink-0" />
                {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            ))}
          </nav>
        </div>

        {/* Bottom Logout Action */}
        <div className={`${isSidebarCollapsed ? 'p-2' : 'p-3.5'} border-t border-slate-800/80`}>
          <button
            onClick={handleLogout}
            title={isSidebarCollapsed ? 'Logout' : undefined}
            aria-label="Logout"
            className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'} py-2 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-all cursor-pointer`}
          >
            <LogOut className="w-4 h-4 flex-shrink-0" />
            {!isSidebarCollapsed && <span className="truncate">Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className={`flex-1 ${isSidebarCollapsed ? 'lg:ml-16' : 'lg:ml-48'} p-3 md:p-5 transition-[margin] duration-300 min-w-0`}>
        {/* Header - Show on Analytics Hub & Global Reach */}
        {(activeTab === 'overview' || activeTab === 'globalreach') && (
          <header className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-2xl font-bold text-slate-800">
                {activeTab === 'globalreach' ? 'Demography' : 'Real-time Performance'}
              </h2>
              {activeTab !== 'globalreach' && (
                <p className="text-slate-500">
                  Monitoring user activity cycles across {typeof timeRange === 'object' ? `${timeRange.startDate} to ${timeRange.endDate}` : `${timeRange} days`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-4">
              {/* Time Range Selector */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative inline-block text-left">
                  <div className="flex items-center bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-sm hover:border-indigo-500 transition-colors">
                    <Calendar className="w-4 h-4 text-slate-400 mr-2" />
                    {activeTab === 'globalreach' ? (
                      <select
                        value={typeof demoTimeRange === 'object' ? 'custom' : String(demoTimeRange)}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'custom') {
                            setIsDemoCustomMode(true);
                          } else {
                            setIsDemoCustomMode(false);
                            setDemoTimeRange(Number(val));
                          }
                        }}
                        className="appearance-none bg-transparent pr-8 text-sm font-bold text-slate-700 focus:outline-none cursor-pointer"
                      >
                        <option value="0">All Time</option>
                        <option value="7">Last 7 Days</option>
                        <option value="30">Last 30 Days</option>
                        <option value="90">Last 90 Days</option>
                        <option value="custom">Custom Range...</option>
                      </select>
                    ) : (
                      <select
                        value={typeof timeRange === 'object' ? 'custom' : String(timeRange)}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'custom') {
                            setIsCustomMode(true);
                          } else {
                            setIsCustomMode(false);
                            setTimeRange(Number(val));
                          }
                        }}
                        className="appearance-none bg-transparent pr-8 text-sm font-bold text-slate-700 focus:outline-none cursor-pointer"
                      >
                        <option value="7">Last 7 Days</option>
                        <option value="30">Last 30 Days</option>
                        <option value="90">Last 90 Days</option>
                        <option value="custom">Custom Range...</option>
                      </select>
                    )}
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
                  </div>
                </div>

                {/* Custom Date Pickers for Global Reach */}
                {activeTab === 'globalreach' && (isDemoCustomMode || typeof demoTimeRange === 'object') && (
                  <div className="flex items-center gap-2 bg-white border border-slate-200 p-1.5 rounded-xl shadow-sm animate-in fade-in zoom-in-95 duration-200">
                    <input
                      type="date"
                      value={demoCustomStart}
                      max={demoCustomEnd}
                      onChange={(e) => setDemoCustomStart(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
                    />
                    <span className="text-xs text-slate-400 font-bold">to</span>
                    <input
                      type="date"
                      value={demoCustomEnd}
                      min={demoCustomStart}
                      onChange={(e) => setDemoCustomEnd(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      onClick={() => {
                        if (demoCustomStart && demoCustomEnd) {
                          setDemoTimeRange({ startDate: demoCustomStart, endDate: demoCustomEnd });
                        }
                      }}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3 py-1 rounded-lg transition-colors shadow-sm cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                )}

                {/* Custom Date Pickers for Overview */}
                {activeTab === 'overview' && (isCustomMode || typeof timeRange === 'object') && (
                  <div className="flex items-center gap-2 bg-white border border-slate-200 p-1.5 rounded-xl shadow-sm animate-in fade-in zoom-in-95 duration-200">
                    <input
                      type="date"
                      value={customStart}
                      max={customEnd}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
                    />
                    <span className="text-xs text-slate-400 font-bold">to</span>
                    <input
                      type="date"
                      value={customEnd}
                      min={customStart}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      onClick={() => {
                        if (customStart && customEnd) {
                          setTimeRange({ startDate: customStart, endDate: customEnd });
                        }
                      }}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-3 py-1 rounded-lg transition-colors shadow-sm cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>
        )}

        {loading || !summary ? (
          <LoadingSpinner />
        ) : (
          <>
            {activeTab === 'campaign' && (
              <NotificationCampaign
                countries={summary.timezoneDistribution.map(country => ({ name: country.name, flag: country.flag }))}
              />
            )}

            {activeTab === 'overview' && (
              <div className="space-y-8 animate-in fade-in duration-500">
                {/* Core Metrics */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  <StatsCard
                    title="Total Users"
                    value={summary.totalUsers.toLocaleString()}
                    trend={`+${(summary.rangeUsers ?? summary.joinTrend?.reduce((sum, d) => sum + d.count, 0) ?? 0).toLocaleString()}`}
                    icon={Users}
                    color="bg-indigo-600"
                  />
                  <StatsCard title="Today's Solved" value={summary.todaySolvedCases} icon={CheckCircle2} color="bg-emerald-500" />
                  <StatsCard
                    title="Premium Tier"
                    value={summary.premiumUsers}
                    trend={`+${(summary.rangePremiumUsers ?? 0).toLocaleString()}`}
                    icon={Crown}
                    color="bg-amber-500"
                  />
                  <StatsCard title="Conversion" value={`${summary.conversionRate}%`} icon={TrendingUp} color="bg-rose-500" />
                </div>

                <div className="grid grid-cols-1 gap-8">
                  {/* Join Graph */}
                  {(() => {
                    const isDaily = joinGranularity === 'day';
                    const periodData = !isDaily && joinPeriodData?.granularity === joinGranularity ? joinPeriodData.data : [];
                    const chartData = isDaily
                      ? (summary.joinTrend || []).map(d => ({ ...d, label: d.date }))
                      : periodData;
                    // Average only over complete periods so the current (partial) week/month/year doesn't drag it down
                    const avgSource = isDaily ? chartData : (periodData.filter(b => !b.partial).length ? periodData.filter(b => !b.partial) : periodData);
                    const totalJoinCount = avgSource.reduce((acc, curr: any) => acc + curr.count, 0);
                    const avgJoinsVal = avgSource.length ? parseFloat((totalJoinCount / avgSource.length).toFixed(1)) : 0;
                    const unit = { day: 'day', week: 'week', month: 'month', year: 'year' }[joinGranularity];
                    const avgTitle = { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[joinGranularity];
                    const isCustomRange = typeof timeRange === 'object';
                    const windowLabel = isDaily
                      ? null
                      : isCustomRange
                        ? `${timeRange.startDate} to ${timeRange.endDate}`
                        : { week: 'Last 12 weeks', month: 'Last 12 months', year: 'All time' }[joinGranularity as 'week' | 'month' | 'year'];
                    const formatTick = (val: string) => {
                      if (isDaily) return val.split('-').slice(2).join('/');
                      if (joinGranularity === 'week') return val.replace(/, \d{4}$/, '');
                      if (joinGranularity === 'month') return val.replace(/ (\d{2})(\d{2})$/, " '$2");
                      return val;
                    };
                    const tooltipLabel = (label: string, payload: any[]) => {
                      const item = payload?.[0]?.payload;
                      if (isDaily || !item) return label;
                      const range = item.start === item.end ? item.start : `${item.start} → ${item.end}`;
                      const prefix = joinGranularity === 'week' ? `Week of ${label}` : label;
                      return `${prefix} (${range}${item.partial ? ', partial' : ''})`;
                    };
                    return (
                      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-5 h-5 text-indigo-500" />
                            <h3 className="font-bold text-slate-800">User Joins</h3>
                            {windowLabel && (
                              <span className="text-xs font-semibold text-slate-400">· {windowLabel}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex items-center bg-slate-100 rounded-lg p-0.5" role="tablist" aria-label="Group user joins by">
                              {(['day', 'week', 'month', 'year'] as JoinGranularity[]).map(g => (
                                <button
                                  key={g}
                                  role="tab"
                                  aria-selected={joinGranularity === g}
                                  onClick={() => setJoinGranularity(g)}
                                  className={`px-3 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${joinGranularity === g ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                                >
                                  {{ day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[g]}
                                </button>
                              ))}
                            </div>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <span>{avgTitle} Avg:</span>
                              <span className="text-amber-800 font-extrabold">{avgJoinsVal} users/{unit}</span>
                            </span>
                          </div>
                        </div>
                        <div className="h-64 relative">
                          {!isDaily && joinPeriodLoading && (
                            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/60 text-xs font-semibold text-slate-500">
                              Loading…
                            </div>
                          )}
                          {!isDaily && joinPeriodError && !joinPeriodLoading ? (
                            <div className="h-full flex items-center justify-center text-sm text-rose-500">{joinPeriodError}</div>
                          ) : (
                          <ResponsiveContainer width="100%" height="100%">
                            {isDaily ? (
                            <AreaChart data={chartData}>
                              <defs>
                                <linearGradient id="colorJoins" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.1} />
                                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                              <XAxis
                                dataKey="label"
                                stroke="#94a3b8"
                                fontSize={10}
                                tickLine={false}
                                axisLine={false}
                                tickFormatter={formatTick}
                                minTickGap={timeRange > 30 ? 40 : 20}
                              />
                              <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                              <Tooltip
                                contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                                labelClassName="font-bold text-slate-800 text-xs"
                              />
                              {avgJoinsVal > 0 && (
                                <ReferenceLine
                                  y={avgJoinsVal}
                                  stroke="#f59e0b"
                                  strokeDasharray="4 4"
                                  strokeWidth={2}
                                />
                              )}
                              <Area
                                type="monotone"
                                dataKey="count"
                                name="New Users"
                                stroke="#6366f1"
                                strokeWidth={2}
                                fillOpacity={1}
                                fill="url(#colorJoins)"
                                animationDuration={1500}
                              />
                            </AreaChart>
                            ) : (
                            <BarChart data={chartData}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                              <XAxis
                                dataKey="label"
                                stroke="#94a3b8"
                                fontSize={10}
                                tickLine={false}
                                axisLine={false}
                                tickFormatter={formatTick}
                                minTickGap={10}
                              />
                              <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} allowDecimals={false} />
                              <Tooltip
                                cursor={{ fill: '#f8fafc' }}
                                contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                                labelClassName="font-bold text-slate-800 text-xs"
                                labelFormatter={tooltipLabel as any}
                              />
                              {avgJoinsVal > 0 && (
                                <ReferenceLine
                                  y={avgJoinsVal}
                                  stroke="#f59e0b"
                                  strokeDasharray="4 4"
                                  strokeWidth={2}
                                />
                              )}
                              <Bar dataKey="count" name="New Users" radius={[6, 6, 0, 0]} maxBarSize={56} animationDuration={800}>
                                {(chartData as any[]).map((entry: any) => (
                                  <Cell key={entry.key} fill="#6366f1" fillOpacity={entry.partial ? 0.45 : 1} />
                                ))}
                              </Bar>
                            </BarChart>
                            )}
                          </ResponsiveContainer>
                          )}
                        </div>
                        {!isDaily && periodData.some(b => b.partial) && (
                          <p className="text-xs text-slate-400 text-center mt-2">Lighter bars are periods still in progress (or cut off by the selected range) and are left out of the average.</p>
                        )}
                      </div>
                    );
                  })()}

                  {/* Gameplay Activity Graph */}
                  <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                    <div className="flex items-center justify-between mb-6">
                      <h3 className="font-bold text-slate-800 flex items-center gap-2">
                        <Activity className="w-5 h-5 text-emerald-500" />
                        Simulation Activity
                      </h3>
                    </div>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={summary.gameplayTrend}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                          <XAxis
                            dataKey="date"
                            stroke="#94a3b8"
                            fontSize={10}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(val) => val.split('-').slice(2).join('/')}
                            minTickGap={timeRange > 30 ? 40 : 20}
                          />
                          <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                          <Tooltip
                            cursor={{ fill: '#f8fafc' }}
                            contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                            content={({ active, payload, label }) => {
                              if (active && payload && payload.length) {
                                return (
                                  <div className="bg-white p-3 rounded-xl shadow-lg border border-slate-100">
                                    <p className="font-bold text-slate-800 text-xs mb-2">{label}</p>
                                    <p className="text-sm text-emerald-600">
                                      <span className="font-bold">{payload[0]?.value}</span> Sessions
                                    </p>
                                    <p className="text-sm text-indigo-600">
                                      <span className="font-bold">{payload[0]?.payload?.uniqueUsers || 0}</span> Unique Users
                                    </p>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Bar
                            dataKey="count"
                            name="Sessions"
                            fill="#10b981"
                            radius={[4, 4, 0, 0]}
                            animationDuration={1500}
                            cursor="pointer"
                            onClick={(data) => handleBarClick(data)}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <p className="text-xs text-slate-400 text-center mt-2">Click on a bar to view active users for that day</p>
                  </div>

                  {/* Quiz Activity Graph */}
                  <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                    <div className="flex items-center justify-between mb-6">
                      <h3 className="font-bold text-slate-800 flex items-center gap-2">
                        <HelpCircle className="w-5 h-5 text-indigo-500" />
                        Quiz Activity
                      </h3>
                    </div>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={summary.quizTrend}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                          <XAxis
                            dataKey="date"
                            stroke="#94a3b8"
                            fontSize={10}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(val) => val.split('-').slice(2).join('/')}
                            minTickGap={timeRange > 30 ? 40 : 20}
                          />
                          <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                          <Tooltip
                            cursor={{ fill: '#f8fafc' }}
                            contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                            content={({ active, payload, label }) => {
                              if (active && payload && payload.length) {
                                return (
                                  <div className="bg-white p-3 rounded-xl shadow-lg border border-slate-100">
                                    <p className="font-bold text-slate-800 text-xs mb-2">{label}</p>
                                    <p className="text-sm text-indigo-600">
                                      <span className="font-bold">{payload[0]?.value}</span> Attempts
                                    </p>
                                    <p className="text-sm text-emerald-600">
                                      <span className="font-bold">{payload[0]?.payload?.uniqueUsers || 0}</span> Unique Users
                                    </p>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Bar
                            dataKey="count"
                            name="Attempts"
                            fill="#6366f1"
                            radius={[4, 4, 0, 0]}
                            animationDuration={1500}
                            cursor="pointer"
                            onClick={(data) => handleQuizBarClick(data)}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <p className="text-xs text-slate-400 text-center mt-2">Daily quiz attempts and participation</p>
                  </div>

                  {/* Platform Distribution */}
                  <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                    <h3 className="font-bold text-slate-800 mb-6">Platform Distribution</h3>
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={summary.platformSplit}
                            innerRadius={50}
                            outerRadius={70}
                            paddingAngle={5}
                            dataKey="value"
                          >
                            {summary.platformSplit.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="mt-4 pt-4 border-t border-slate-50 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 flex items-center gap-2"><Smartphone className="w-4 h-4" /> Android</span>
                        <span className="font-bold text-slate-700">{summary.platformSplit[0]?.value || 0}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 flex items-center gap-2"><Smartphone className="w-4 h-4 rotate-180" /> iOS</span>
                        <span className="font-bold text-slate-700">{summary.platformSplit[1]?.value || 0}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'globalreach' && (
              <GlobalReach
                summary={summary}
                demoTimeRange={demoTimeRange}
              />
            )}

            {activeTab === 'countryusers' && (
              <CountryUserList
                onUserClick={handleUserClick}
              />
            )}

            {activeTab === 'userlist' && (
              <div className="space-y-6 animate-in fade-in duration-500">
                <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-800 flex items-center gap-2">
                        <List className="w-5 h-5 text-indigo-500" />
                        All Users
                      </h3>
                      <p className="text-xs text-slate-400 border-l border-slate-200 pl-2 ml-2">
                        {pageLoading ? 'Loading...' : `${totalUsers} users`}
                      </p>
                    </div>

                    <div className="flex gap-2 w-full md:w-auto">
                      <div className="relative group w-full md:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                        <input
                          type="text"
                          placeholder="Search by name or email..."
                          value={userSearchTerm}
                          onChange={(e) => setUserSearchTerm(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all placeholder:text-slate-400"
                        />
                        {userSearchTerm && (
                          <button
                            onClick={() => {
                              setUserSearchTerm('');
                              setActiveSearchTerm('');
                            }}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-500"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <button
                        onClick={handleSearch}
                        className="bg-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-500/20"
                      >
                        Search
                      </button>
                      <button
                        onClick={() => setShowSendByTopicModal(true)}
                        className="flex items-center gap-2 border-2 border-indigo-600 text-indigo-600 px-4 py-2 rounded-xl text-sm font-bold hover:bg-indigo-50 transition-colors whitespace-nowrap"
                      >
                        <Send className="w-4 h-4" />
                        Send by Topic
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="text-left py-3 px-4 text-xs font-bold text-slate-500 uppercase">User</th>
                          <th className="text-left py-3 px-4 text-xs font-bold text-slate-500 uppercase">Country</th>
                          <th className="text-left py-3 px-4 text-xs font-bold text-slate-500 uppercase">Platform</th>
                          <th className="text-left py-3 px-4 text-xs font-bold text-slate-500 uppercase">Cases</th>
                          <th className="text-left py-3 px-4 text-xs font-bold text-slate-500 uppercase">Joined</th>
                          <th className="text-left py-3 px-4 text-xs font-bold text-slate-500 uppercase">Status</th>
                          <th className="text-right py-3 px-4 text-xs font-bold text-slate-500 uppercase">Activity</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allUsers.map(u => (
                          <tr
                            key={u._id}
                            onClick={() => handleUserClick(u._id)}
                            className="border-b border-slate-50 hover:bg-indigo-50 transition-colors cursor-pointer"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-500 flex items-center justify-center text-xs font-bold">
                                  {u.name?.[0] || '?'}
                                </div>
                                <span className="text-sm font-medium text-slate-800">{u.name}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <span className="text-base">{u.flag || '🌐'}</span>
                                <span className="text-xs font-semibold text-slate-700">{u.country || u.timezone || 'Unknown'}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <span className={`text-xs font-bold px-2 py-1 rounded-lg ${u.platform === 'android' ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600'}`}>
                                {u.platform === 'android' ? 'Android' : (u.platform === 'ios' ? 'iOS' : 'Other')}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <span className="text-sm font-bold text-indigo-600">{(u as any).casesPlayed || 0}</span>
                            </td>
                             <td className="py-3 px-4 text-xs font-medium text-slate-500" title={new Date(u.createdAt).toLocaleString()}>
                                {formatJoinedDate(u.createdAt)}
                             </td>
                            <td className="py-3 px-4">
                              {u.isPremium ? (
                                <span className="flex items-center gap-1 text-xs font-bold text-amber-500">
                                  <Crown className="w-3 h-3" /> Premium
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">Free</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={() => navigate(`/users/${u._id}/timeline`)}
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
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

                  {/* Pagination Controls */}
                  <div className="flex items-center justify-between mt-6 pt-4 border-t border-slate-100">
                    <p className="text-sm text-slate-500">
                      Showing <span className="font-bold text-slate-700">{(currentPage - 1) * usersPerPage + 1}</span> to{' '}
                      <span className="font-bold text-slate-700">{Math.min(currentPage * usersPerPage, totalUsers)}</span> of{' '}
                      <span className="font-bold text-slate-700">{totalUsers}</span> users
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        disabled={currentPage === 1 || pageLoading}
                        className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4 text-slate-600" />
                      </button>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                          let pageNum;
                          if (totalPages <= 5) {
                            pageNum = i + 1;
                          } else if (currentPage <= 3) {
                            pageNum = i + 1;
                          } else if (currentPage >= totalPages - 2) {
                            pageNum = totalPages - 4 + i;
                          } else {
                            pageNum = currentPage - 2 + i;
                          }
                          return (
                            <button
                              key={pageNum}
                              onClick={() => setCurrentPage(pageNum)}
                              className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${currentPage === pageNum
                                ? 'bg-indigo-600 text-white'
                                : 'hover:bg-slate-100 text-slate-600'
                                }`}
                            >
                              {pageNum}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages || pageLoading}
                        className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronRight className="w-4 h-4 text-slate-600" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Cases Page */}
        {activeTab === 'cases' && (
          <div className="space-y-6 animate-in fade-in duration-500">
            {!selectedCategory ? (
              /* Categories View */
              <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <div className="flex items-center gap-2 mb-6">
                  <Library className="w-6 h-6 text-indigo-500" />
                  <h3 className="font-bold text-slate-800 text-xl">Case Categories</h3>
                  <p className="text-xs text-slate-400 border-l border-slate-200 pl-3 ml-3">
                    {categoriesLoading ? 'Loading...' : `${categories.length} categories`}
                  </p>
                </div>

                {categoriesLoading ? (
                  <LoadingSpinner />
                ) : categories.length === 0 ? (
                  <div className="text-center py-16 bg-slate-50 rounded-xl border-2 border-dashed border-slate-200">
                    <Library className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                    <p className="text-slate-500 font-medium text-lg">No categories available</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {categories.map((category) => (
                      <button
                        key={category.name}
                        onClick={() => handleCategoryClick(category.name)}
                        className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-2xl border-2 border-indigo-200 p-8 hover:shadow-xl hover:border-indigo-400 hover:scale-105 transition-all duration-300 group text-left"
                      >
                        {/* Category Icon */}
                        <div className="mb-4">
                          <div className="bg-gradient-to-br from-indigo-500 to-purple-600 w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform duration-300">
                            <Library className="w-8 h-8 text-white" />
                          </div>
                        </div>

                        {/* Category Info */}
                        <h4 className="text-xl font-bold text-slate-800 mb-3 group-hover:text-indigo-600 transition-colors">
                          {category.name}
                        </h4>
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-bold text-indigo-600">
                            {category.count}
                          </span>
                          <span className="text-sm text-slate-500 font-medium">
                            {category.count === 1 ? 'case' : 'cases'}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* Cases by Category View */
              <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                {/* Back Button */}
                <button
                  onClick={handleBackToCategories}
                  className="flex items-center gap-2 text-indigo-600 hover:text-indigo-700 font-semibold transition-colors group mb-6"
                >
                  <ChevronLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
                  Back to Categories
                </button>

                <div className="flex items-center gap-2 mb-6">
                  <Gamepad2 className="w-6 h-6 text-indigo-500" />
                  <h3 className="font-bold text-slate-800 text-xl">{selectedCategory}</h3>
                  <p className="text-xs text-slate-400 border-l border-slate-200 pl-3 ml-3">
                    {casesLoading ? 'Loading...' : `${cases.length} cases`}
                  </p>
                </div>

                {casesLoading ? (
                  <LoadingSpinner />
                ) : cases.length === 0 ? (
                  <div className="text-center py-16 bg-slate-50 rounded-xl border-2 border-dashed border-slate-200">
                    <Gamepad2 className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                    <p className="text-slate-500 font-medium text-lg">No cases in this category</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {cases.map((caseItem) => (
                      <button
                        key={caseItem._id}
                        onClick={() => handleCaseClick(caseItem)}
                        className="bg-gradient-to-br from-white to-slate-50 rounded-2xl border border-slate-200 overflow-hidden hover:shadow-lg hover:border-indigo-300 transition-all duration-300 group text-left cursor-pointer"
                      >
                        {/* Case Image */}
                        <div className="relative h-48 bg-gradient-to-br from-indigo-100 to-purple-100 overflow-hidden">
                          {caseItem.imageUrl ? (
                            <img
                              src={caseItem.imageUrl}
                              alt={caseItem.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                e.currentTarget.nextElementSibling?.classList.remove('hidden');
                              }}
                            />
                          ) : null}
                          <div className={`${caseItem.imageUrl ? 'hidden' : ''} absolute inset-0 flex items-center justify-center`}>
                            <Gamepad2 className="w-16 h-16 text-indigo-300" />
                          </div>
                        </div>

                        {/* Case Info */}
                        <div className="p-5">
                          <div className="flex items-center gap-2 mb-2">
                            <span className="text-xs font-mono font-bold text-white bg-indigo-600 px-2 py-1 rounded-md">
                              {caseItem.caseId}
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-800 line-clamp-2 leading-relaxed group-hover:text-indigo-600 transition-colors">
                            {caseItem.title}
                          </h4>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Dedicated User Timeline Page */}
        {activeTab === 'usertimeline' && (
          <UserTimeline />
        )}

        {/* User Details Page */}
        {activeTab === 'userdetails' && (
          <div className="space-y-6 animate-in fade-in duration-500">
            {/* Back Button */}
            <button
              onClick={handleBackToUserList}
              className="flex items-center gap-2 text-indigo-600 hover:text-indigo-700 font-semibold transition-colors group"
            >
              <ChevronLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
              Back to User List
            </button>

            {userDetailsLoading ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
              </div>
            ) : selectedUserDetails ? (
              <div className="space-y-6">
                {/* User Header Card */}
                <div className="bg-gradient-to-r from-indigo-600 to-purple-600 p-8 rounded-2xl shadow-lg text-white">
                  <div className="flex items-start gap-6">
                    <div className="w-20 h-20 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center text-3xl font-bold">
                      {selectedUserDetails.user.name[0] || '?'}
                    </div>
                    <div className="flex-1">
                      <h2 className="text-3xl font-bold mb-2">{selectedUserDetails.user.name}</h2>
                      <p className="text-white/80 mb-4">{selectedUserDetails.user.email}</p>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm bg-white/20 px-4 py-2 rounded-full backdrop-blur-sm">
                          {selectedUserDetails.user.platform === 'android' ? '📱 Android' : '🍎 iOS'}
                        </span>
                        {selectedUserDetails.user.isPremium && (
                          <span className="text-sm bg-amber-500/30 px-4 py-2 rounded-full backdrop-blur-sm flex items-center gap-2">
                            <Crown className="w-4 h-4" /> Premium User
                          </span>
                        )}
                        <span className={`text-sm px-4 py-2 rounded-full backdrop-blur-sm flex items-center gap-2 ${
                          selectedUserDetails.user.hasFcmToken
                            ? 'bg-emerald-500/30'
                            : 'bg-rose-500/30'
                        }`}>
                          {selectedUserDetails.user.hasFcmToken ? (
                            <><CheckCircle2 className="w-4 h-4" /> Token present</>
                          ) : (
                            <><Bell className="w-4 h-4" /> Token not present</>
                          )}
                        </span>
                        <span className="text-sm text-white/70">
                          👤 {selectedUserDetails.user.gender}
                        </span>
                        <span className="text-sm text-white/90 font-medium">
                          {(selectedUserDetails.user as any).flag || '🌐'} {(selectedUserDetails.user as any).country || selectedUserDetails.user.timezone || 'Unknown location'}
                        </span>
                        <span className="text-sm text-white/70">
                          📅 Joined {timeAgo(selectedUserDetails.user.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  <div className="bg-gradient-to-br from-indigo-50 to-indigo-100 p-6 rounded-2xl border border-indigo-200 shadow-sm">
                    <div className="flex items-center gap-3 text-indigo-600 mb-3">
                      <div className="p-3 bg-indigo-200 rounded-xl">
                        <PlayCircle className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold uppercase">Total Games</p>
                    </div>
                    <p className="text-4xl font-bold text-slate-800">{selectedUserDetails.stats.totalGames}</p>
                  </div>
                  <div className="bg-gradient-to-br from-emerald-50 to-emerald-100 p-6 rounded-2xl border border-emerald-200 shadow-sm">
                    <div className="flex items-center gap-3 text-emerald-600 mb-3">
                      <div className="p-3 bg-emerald-200 rounded-xl">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold uppercase">Completed</p>
                    </div>
                    <p className="text-4xl font-bold text-slate-800">{selectedUserDetails.stats.completedGames}</p>
                  </div>
                  <div className="bg-gradient-to-br from-amber-50 to-amber-100 p-6 rounded-2xl border border-amber-200 shadow-sm">
                    <div className="flex items-center gap-3 text-amber-600 mb-3">
                      <div className="p-3 bg-amber-200 rounded-xl">
                        <Activity className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold uppercase">In Progress</p>
                    </div>
                    <p className="text-4xl font-bold text-slate-800">{selectedUserDetails.stats.inProgressGames}</p>
                  </div>
                  <div className="bg-gradient-to-br from-purple-50 to-purple-100 p-6 rounded-2xl border border-purple-200 shadow-sm">
                    <div className="flex items-center gap-3 text-purple-600 mb-3">
                      <div className="p-3 bg-purple-200 rounded-xl">
                        <Timer className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold uppercase">Total Time</p>
                    </div>
                    <p className="text-4xl font-bold text-slate-800">{selectedUserDetails.stats.totalTimeMinutes}m</p>
                  </div>
                </div>

                {/* Send Notification Card */}
                <div className="bg-gradient-to-br from-indigo-50 to-purple-50 p-6 rounded-2xl border border-indigo-200 shadow-sm">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="p-3 bg-indigo-600 rounded-xl shadow-lg shadow-indigo-500/30">
                      <Bell className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-slate-800">Send Push Notification</h3>
                      <p className="text-sm text-slate-500">Send a custom notification to this user's device</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {/* Title Input */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        Notification Title <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={notificationTitle}
                        onChange={(e) => setNotificationTitle(e.target.value)}
                        placeholder="e.g., New Case Available!"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder:text-slate-400"
                        disabled={sendingNotification}
                      />
                    </div>

                    {/* Body Input */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        Message Body <span className="text-rose-500">*</span>
                      </label>
                      <textarea
                        value={notificationBody}
                        onChange={(e) => setNotificationBody(e.target.value)}
                        placeholder="e.g., A new medical case matching your interests is now available."
                        rows={3}
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder:text-slate-400 resize-none"
                        disabled={sendingNotification}
                      />
                    </div>

                    {/* Image URL Input (Optional) */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        Image URL <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <input
                        type="url"
                        value={notificationImageUrl}
                        onChange={(e) => setNotificationImageUrl(e.target.value)}
                        placeholder="https://example.com/image.jpg"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder:text-slate-400"
                        disabled={sendingNotification}
                      />
                    </div>

                    {/* Custom Data Input (Optional) */}
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        Custom Data (JSON) <span className="text-slate-400 font-normal">(optional)</span>
                      </label>
                      <textarea
                        value={notificationData}
                        onChange={(e) => setNotificationData(e.target.value)}
                        placeholder='{"key": "value", "screen": "details"}'
                        rows={2}
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder:text-slate-400 font-mono resize-none"
                        disabled={sendingNotification}
                      />
                      <p className="text-[10px] text-slate-400 mt-1">Must be a valid JSON object. Values should be strings.</p>
                    </div>

                    {/* Result Message */}
                    {notificationResult && (
                      <div className={`p-4 rounded-xl border-2 ${notificationResult.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}>
                        <p className="text-sm font-semibold flex items-center gap-2">
                          {notificationResult.type === 'success' ? '✓' : '✗'} {notificationResult.message}
                        </p>
                      </div>
                    )}

                    {/* Send Button */}
                    <button
                      onClick={handleSendNotification}
                      disabled={sendingNotification || !notificationTitle.trim() || !notificationBody.trim()}
                      className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-6 py-3 rounded-xl font-bold hover:from-indigo-700 hover:to-purple-700 transition-all shadow-lg shadow-indigo-500/30 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none flex items-center justify-center gap-2"
                    >
                      {sendingNotification ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Sending...
                        </>
                      ) : (
                        <>
                          <Send className="w-5 h-5" />
                          Send Notification
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Gameplay History */}
                <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                  <h3 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-3">
                    <div className="p-2 bg-indigo-100 rounded-lg">
                      <Gamepad2 className="w-6 h-6 text-indigo-600" />
                    </div>
                    Gameplay History
                    <span className="text-sm font-normal text-slate-400 ml-auto">
                      {selectedUserDetails.gameplays.length} {selectedUserDetails.gameplays.length === 1 ? 'session' : 'sessions'}
                    </span>
                  </h3>

                  {selectedUserDetails.gameplays.length === 0 ? (
                    <div className="text-center py-16 bg-slate-50 rounded-xl border-2 border-dashed border-slate-200">
                      <UserX className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                      <p className="text-slate-500 font-medium text-lg">No gameplay history yet</p>
                      <p className="text-slate-400 text-sm mt-2">This user hasn't started any games</p>
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead className="bg-slate-50">
                            <tr>
                              <th className="text-left py-4 px-6 text-xs font-bold text-slate-600 uppercase tracking-wider">Case ID</th>
                              <th className="text-left py-4 px-6 text-xs font-bold text-slate-600 uppercase tracking-wider">Status</th>
                              <th className="text-left py-4 px-6 text-xs font-bold text-slate-600 uppercase tracking-wider">Started</th>
                              <th className="text-left py-4 px-6 text-xs font-bold text-slate-600 uppercase tracking-wider">Completed</th>
                              <th className="text-left py-4 px-6 text-xs font-bold text-slate-600 uppercase tracking-wider">Duration</th>
                              <th className="text-left py-4 px-6 text-xs font-bold text-slate-600 uppercase tracking-wider">Score</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {selectedUserDetails.gameplays.map((game, idx) => (
                              <tr key={game._id} className={`${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'} hover:bg-indigo-50/50 transition-colors`}>
                                <td className="py-4 px-6">
                                  <span className="text-xs font-mono text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg font-semibold">
                                    {game.caseId ? game.caseId.substring(0, 8) : 'N/A'}
                                  </span>
                                </td>
                                <td className="py-4 px-6">
                                  <span className={`text-xs font-bold px-3 py-1.5 rounded-full ${game.status === 'completed'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-700'
                                    }`}>
                                    {game.status === 'completed' ? '✓ Completed' : '⏳ In Progress'}
                                  </span>
                                </td>
                                <td className="py-4 px-6">
                                  <div className="flex flex-col">
                                    <span className="text-sm font-medium text-slate-700">
                                      {new Date(game.startedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                    </span>
                                    <span className="text-xs text-slate-400 font-medium">
                                      {new Date(game.startedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-4 px-6">
                                  {game.completedAt ? (
                                    <div className="flex flex-col">
                                      <span className="text-sm font-medium text-slate-700">
                                        {new Date(game.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                      </span>
                                      <span className="text-xs text-slate-400 font-medium">
                                        {new Date(game.completedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-sm text-slate-400 font-medium">-</span>
                                  )}
                                </td>
                                <td className="py-4 px-6">
                                  <span className="text-sm font-bold text-indigo-600">
                                    {game.duration || '-'}
                                  </span>
                                </td>
                                <td className="py-4 px-6">
                                  <span className="text-lg font-bold text-slate-800">
                                    {game.score}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white p-12 rounded-2xl text-center shadow-sm border border-slate-100">
                <div className="text-rose-500 text-6xl mb-4">⚠️</div>
                <p className="text-slate-500 text-lg font-medium">Failed to load user details</p>
                <button
                  onClick={handleBackToUserList}
                  className="mt-6 bg-indigo-600 text-white px-6 py-3 rounded-xl hover:bg-indigo-700 transition-colors font-semibold"
                >
                  Back to User List
                </button>
              </div>
            )}
          </div>
        )}

        {/* Case Details Modal */}
        {showCaseModal && selectedCase && (
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200"
            onClick={handleCloseModal}
          >
            <div
              className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="sticky top-0 bg-gradient-to-r from-indigo-600 to-purple-600 p-6 rounded-t-3xl">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <Gamepad2 className="w-5 h-5" />
                    Case Details
                  </h2>
                  <button
                    onClick={handleCloseModal}
                    className="text-white hover:bg-white/20 rounded-full p-1.5 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-6 space-y-6">

                {/* Case ID */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">Case ID</h3>
                  </div>
                  <div className="flex items-center gap-3 bg-slate-50 border-2 border-slate-200 rounded-xl p-4 hover:border-indigo-300 transition-colors group">
                    <span className="flex-1 font-mono text-sm font-bold text-slate-800">
                      {selectedCase.caseId}
                    </span>
                    <button
                      onClick={() => copyToClipboard(selectedCase.caseId, 'Case ID')}
                      className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                      title="Copy Case ID"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Title */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">Title</h3>
                  </div>
                  <div className="flex items-center gap-3 bg-slate-50 border-2 border-slate-200 rounded-xl p-4 hover:border-indigo-300 transition-colors group">
                    <span className="flex-1 text-sm font-semibold text-slate-800 leading-relaxed">
                      {selectedCase.title}
                    </span>
                    <button
                      onClick={() => copyToClipboard(selectedCase.title, 'Title')}
                      className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                      title="Copy Title"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Chief Complaint */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">Chief Complaint</h3>
                  </div>
                  <div className="flex items-center gap-3 bg-slate-50 border-2 border-slate-200 rounded-xl p-4 hover:border-indigo-300 transition-colors group">
                    <span className="flex-1 text-sm font-semibold text-slate-800 leading-relaxed">
                      {selectedCase.chiefComplaint}
                    </span>
                    <button
                      onClick={() => copyToClipboard(selectedCase.chiefComplaint, 'Chief Complaint')}
                      className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                      title="Copy Chief Complaint"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Image URL */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">Image URL</h3>
                  </div>
                  <div className="flex items-center gap-3 bg-slate-50 border-2 border-slate-200 rounded-xl p-4 hover:border-indigo-300 transition-colors group">
                    <span className="flex-1 text-sm font-mono text-slate-600 break-all">
                      {selectedCase.imageUrl || 'No image URL available'}
                    </span>
                    {selectedCase.imageUrl && (
                      <button
                        onClick={() => copyToClipboard(selectedCase.imageUrl || '', 'Image URL')}
                        className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors flex-shrink-0"
                        title="Copy Image URL"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Category */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">Category</h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="inline-block bg-indigo-100 text-indigo-700 font-semibold px-4 py-2 rounded-lg">
                      {selectedCase.category}
                    </span>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="sticky bottom-0 bg-slate-50 p-6 rounded-b-3xl border-t border-slate-200">
                <button
                  onClick={handleCloseModal}
                  className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold py-2.5 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 shadow-lg hover:shadow-xl"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Send Notification by Topic Modal */}
        {showSendByTopicModal && (
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200"
            onClick={() => setShowSendByTopicModal(false)}
          >
            <div
              className="bg-white rounded-3xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="sticky top-0 bg-gradient-to-r from-indigo-600 to-purple-600 p-6 rounded-t-3xl">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <Bell className="w-5 h-5" />
                    Send by FCM Topic
                  </h2>
                  <button
                    onClick={() => setShowSendByTopicModal(false)}
                    className="text-white hover:bg-white/20 rounded-full p-1.5 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    FCM Topic <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={targetTopic}
                    onChange={(e) => setTargetTopic(e.target.value)}
                    placeholder="e.g., all_users, premium_users"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-mono"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Notification Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={notificationTitle}
                    onChange={(e) => setNotificationTitle(e.target.value)}
                    placeholder="e.g., New Case Available!"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Notification Body <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    value={notificationBody}
                    onChange={(e) => setNotificationBody(e.target.value)}
                    placeholder="Describe the notification content..."
                    rows={3}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Image URL (Optional)
                  </label>
                  <input
                    type="text"
                    value={notificationImageUrl}
                    onChange={(e) => setNotificationImageUrl(e.target.value)}
                    placeholder="https://example.com/image.jpg"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    Custom Data (JSON) (Optional)
                  </label>
                  <textarea
                    value={notificationData}
                    onChange={(e) => setNotificationData(e.target.value)}
                    placeholder='{"key": "value", "screen": "home"}'
                    rows={2}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-mono"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Must be a valid JSON object. All values should be strings.</p>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="sticky bottom-0 bg-slate-50 p-6 rounded-b-3xl border-t border-slate-200">
                <button
                  onClick={handleNotifyByTopic}
                  disabled={sendingNotification || !targetTopic.trim() || !notificationTitle.trim() || !notificationBody.trim()}
                  className="w-full bg-indigo-600 text-white font-semibold py-2.5 rounded-xl hover:bg-indigo-700 transition-all duration-200 shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {sendingNotification ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="w-5 h-5" />
                      Send Notification
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Users by Date Modal */}
        {showActiveUsersModal && (
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200"
            onClick={handleCloseActiveUsersModal}
          >
            <div
              className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className={`sticky top-0 bg-gradient-to-r ${activeUsersModalType === 'simulation' ? 'from-emerald-600 to-teal-600' : 'from-indigo-600 to-purple-600'} p-6 rounded-t-3xl`}>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-bold text-white flex items-center gap-2">
                      {activeUsersModalType === 'simulation' ? <Users className="w-5 h-5" /> : <HelpCircle className="w-5 h-5" />}
                      {activeUsersModalType === 'simulation' ? 'Active Users (Simulation)' : 'Active Users (Quiz)'}
                    </h2>
                    <p className="text-sm text-white/80 mt-1">
                      {activeUsersDate && new Date(activeUsersDate + 'T00:00:00').toLocaleDateString('en-US', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric'
                      })}
                    </p>
                  </div>
                  <button
                    onClick={handleCloseActiveUsersModal}
                    className="text-white hover:bg-white/20 rounded-full p-1.5 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6">
                {activeUsersLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
                  </div>
                ) : activeUsersData && activeUsersData.users.length > 0 ? (
                  <>
                    <div className="mb-4 flex items-center justify-between">
                      <p className="text-sm text-slate-600">
                        <span className={`font-bold ${activeUsersModalType === 'simulation' ? 'text-emerald-600' : 'text-indigo-600'}`}>{activeUsersData.count}</span> unique users {activeUsersModalType === 'simulation' ? 'played simulations' : 'attempted quizzes'} on this day
                      </p>
                    </div>
                    <div className="space-y-3">
                      {activeUsersData.users.map((user) => (
                        <div
                          key={user._id}
                          className="flex items-center justify-between p-4 bg-slate-50 rounded-xl hover:bg-emerald-50 transition-colors cursor-pointer"
                          onClick={() => {
                            handleCloseActiveUsersModal();
                            handleUserClick(user._id);
                          }}
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold">
                              {user.name?.[0] || '?'}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-800">{user.name}</p>
                              <p className="text-xs text-slate-500">{user.email}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <p className={`text-lg font-bold ${activeUsersModalType === 'simulation' ? 'text-emerald-600' : 'text-indigo-600'}`}>{user.gamesPlayedOnDate}</p>
                              <p className="text-xs text-slate-500">{activeUsersModalType === 'simulation' ? 'sessions' : 'attempts'}</p>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <span className={`text-xs font-bold px-2 py-1 rounded-lg ${user.platform === 'android'
                                ? 'bg-emerald-50 text-emerald-600'
                                : 'bg-blue-50 text-blue-600'
                                }`}>
                                {user.platform === 'android' ? 'Android' : 'iOS'}
                              </span>
                              {user.isPremium && (
                                <span className="flex items-center gap-1 text-xs font-bold text-amber-500">
                                  <Crown className="w-3 h-3" /> Premium
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                    <UserX className="w-12 h-12 mb-4" />
                    <p className="text-lg font-semibold">No active users</p>
                    <p className="text-sm">No users played games on this day</p>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="sticky bottom-0 bg-slate-50 p-6 rounded-b-3xl border-t border-slate-200">
                <button
                  onClick={handleCloseActiveUsersModal}
                  className={`w-full bg-gradient-to-r ${activeUsersModalType === 'simulation' ? 'from-emerald-600 to-teal-600' : 'from-indigo-600 to-purple-600'} text-white font-semibold py-2.5 rounded-xl hover:opacity-90 transition-all duration-200 shadow-lg hover:shadow-xl`}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

    </div>
  );
}
