import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Crown,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Eye,
  HelpCircle,
  Stethoscope,
  Timer,
  Bell,
  Search,
  RefreshCw,
  Send,
  Loader2,
  User as UserIcon,
  ChevronDown,
  ChevronRight,
  Compass,
  Sparkles,
  Smartphone,
  Check,
  Building2,
  X
} from 'lucide-react';
import { UserTimelineResponse, TimelineEvent } from '../types';
import { fetchUserTimeline, sendNotification } from '../api';

// Compact Activity Types
interface CaseJourneyActivity {
  type: 'case_journey';
  id: string;
  caseId?: string;
  caseTitle: string;
  category?: string;
  status: 'completed' | 'in_progress' | 'cancelled';
  score?: number;
  duration?: string | null;
  startTime: string;
  steps: {
    stepName: string;
    description: string;
    duration?: string | null;
    timestamp: string;
    status?: string;
  }[];
}

interface QuizRoundActivity {
  type: 'quiz_round';
  id: string;
  category?: string;
  startTime: string;
  totalQuestions: number;
  correctCount: number;
  accuracy: string;
  questions: TimelineEvent[];
}

interface PaywallActivity {
  type: 'paywall_interaction';
  id: string;
  title: string;
  trigger?: string;
  status?: string;
  startTime: string;
  duration?: string | null;
}

interface BrowsingActivity {
  type: 'browsing_activity';
  id: string;
  screens: {
    screenName: string;
    duration?: string | null;
    timestamp: string;
  }[];
  startTime: string;
}

interface NotificationActivity {
  type: 'notification_event';
  id: string;
  title: string;
  subtitle?: string;
  timestamp: string;
}

interface AccountActivity {
  type: 'account_event';
  id: string;
  title: string;
  subtitle?: string;
  timestamp: string;
}

type ActivityBlock =
  | CaseJourneyActivity
  | QuizRoundActivity
  | PaywallActivity
  | BrowsingActivity
  | NotificationActivity
  | AccountActivity;

export const UserTimeline: React.FC = () => {
  const { userId: paramUserId } = useParams<{ userId: string }>();
  const location = useLocation();
  const routeMatch = location.pathname.match(/^\/users\/([a-f0-9]{24})\/timeline$/i);
  const userId = paramUserId || (routeMatch ? routeMatch[1] : '');
  const navigate = useNavigate();

  const [data, setData] = useState<UserTimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters & State
  const [activeFilter, setActiveFilter] = useState<'all' | 'case' | 'quiz' | 'paywall' | 'screen' | 'notification'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedSessions, setCollapsedSessions] = useState<Record<string, boolean>>({});
  const [expandedCases, setExpandedCases] = useState<Record<string, boolean>>({});
  const [expandedQuizzes, setExpandedQuizzes] = useState<Record<string, boolean>>({});

  // Notification Modal
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [sendingNotif, setSendingNotif] = useState(false);
  const [notifStatus, setNotifStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadTimeline = async (isRefresh = false) => {
    if (!userId) {
      setLoading(false);
      setError('Invalid or missing User ID in URL');
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await fetchUserTimeline(userId);
      setData(res);
    } catch (err: any) {
      console.error('Failed to load user timeline:', err);
      setError(err.message || 'Failed to load user timeline');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (userId) {
      loadTimeline();
    }
  }, [userId]);

  const toggleSession = (sessionId: string) => {
    setCollapsedSessions((prev) => ({
      ...prev,
      [sessionId]: !prev[sessionId],
    }));
  };

  const toggleCase = (id: string) => {
    setExpandedCases((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleQuiz = (id: string) => {
    setExpandedQuizzes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => setCollapsedSessions({});
  const collapseAll = () => {
    if (!data) return;
    const map: Record<string, boolean> = {};
    data.sessions.forEach((s) => {
      map[s.sessionId] = true;
    });
    setCollapsedSessions(map);
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !notifTitle.trim() || !notifBody.trim()) return;

    setSendingNotif(true);
    setNotifStatus(null);
    try {
      await sendNotification(userId, {
        title: notifTitle.trim(),
        body: notifBody.trim(),
      });
      setNotifStatus({ type: 'success', message: 'Notification sent successfully!' });
      setNotifTitle('');
      setNotifBody('');
      setTimeout(() => {
        setShowNotificationModal(false);
        setNotifStatus(null);
      }, 2000);
    } catch (err: any) {
      setNotifStatus({ type: 'error', message: err.message || 'Failed to send notification' });
    } finally {
      setSendingNotif(false);
    }
  };

  // Group events into clean high-density activity nodes
  const groupSessionIntoActivities = (events: TimelineEvent[]): ActivityBlock[] => {
    const sorted = [...events].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    const blocks: ActivityBlock[] = [];

    let currentCaseJourney: CaseJourneyActivity | null = null;
    let currentQuizRound: QuizRoundActivity | null = null;
    let currentBrowsing: BrowsingActivity | null = null;

    const flushBrowsing = () => {
      if (currentBrowsing && currentBrowsing.screens.length > 0) {
        blocks.push(currentBrowsing);
      }
      currentBrowsing = null;
    };

    const flushQuiz = () => {
      if (currentQuizRound && currentQuizRound.questions.length > 0) {
        currentQuizRound.accuracy = `${Math.round((currentQuizRound.correctCount / currentQuizRound.totalQuestions) * 100)}%`;
        blocks.push(currentQuizRound);
      }
      currentQuizRound = null;
    };

    const flushCase = () => {
      if (currentCaseJourney) {
        blocks.push(currentCaseJourney);
      }
      currentCaseJourney = null;
    };

    sorted.forEach((evt) => {
      const isCaseScreen = ['ClinicalInfo', 'GetReadyForCase', 'SelectTests', 'SelectDiagnosis', 'SelectTreatment', 'ClinicalInsight', 'DepartmentCases'].some(
        (s) => evt.metadata?.screenName === s || evt.title.includes(s)
      );
      const isCaseEvent = evt.type === 'case' || isCaseScreen;
      const isQuizEvent = evt.type === 'quiz' || evt.metadata?.screenName === 'QuizzPlay' || evt.metadata?.screenName === 'Quizzes' || evt.title.includes('Quiz');
      const isPaywallEvent = evt.type === 'paywall' || evt.metadata?.screenName === 'Premium' || evt.title.includes('Premium') || evt.title.includes('Lifetime');
      const isNotification = evt.type === 'notification' || evt.eventName?.startsWith('notification_');
      const isAccount = evt.type === 'account';

      // 1. Clinical Case Simulation
      if (isCaseEvent) {
        flushBrowsing();
        flushQuiz();

        const meta = evt.metadata as any;
        const caseTitle = meta?.caseTitle || evt.title.replace(/^(Started|Completed) Case:\s*/i, '').replace(/^Viewed Screen:\s*/i, '') || 'Clinical Simulation Case';

        if (!currentCaseJourney || (evt.metadata?.caseId && currentCaseJourney.caseId && evt.metadata.caseId !== currentCaseJourney.caseId)) {
          flushCase();
          currentCaseJourney = {
            type: 'case_journey',
            id: evt.id,
            caseId: evt.metadata?.caseId,
            caseTitle: caseTitle.includes('Select') || caseTitle.includes('Clinical') ? 'Clinical Case Simulation' : caseTitle,
            category: meta?.category || meta?.categoryId || 'Cardiology',
            status: evt.status === 'completed' ? 'completed' : 'in_progress',
            score: typeof evt.score === 'number' ? evt.score : undefined,
            duration: evt.duration,
            startTime: evt.timestamp,
            steps: [],
          };
        }

        let stepName = evt.title;
        let description = evt.subtitle || '';

        if (evt.metadata?.screenName === 'ClinicalInfo' || evt.title.includes('ClinicalInfo')) {
          stepName = 'Patient Presentation';
          description = 'Reviewed symptoms, vitals & history';
        } else if (evt.metadata?.screenName === 'SelectTests' || evt.title.includes('SelectTests') || evt.eventName === 'tests_selection_changed' || evt.eventName === 'tests_submitted') {
          stepName = 'Diagnostic Tests';
          description = evt.metadata?.selectedCount ? `Ordered ${evt.metadata.selectedCount} tests` : (evt.subtitle || 'Selected labs & imaging');
        } else if (evt.metadata?.screenName === 'SelectDiagnosis' || evt.title.includes('SelectDiagnosis') || evt.eventName === 'diagnosis_submitted') {
          stepName = 'Clinical Diagnosis';
          description = evt.subtitle || 'Submitted primary diagnosis';
        } else if (evt.metadata?.screenName === 'SelectTreatment' || evt.title.includes('SelectTreatment') || evt.eventName === 'treatment_selection_changed') {
          stepName = 'Treatment Plan';
          description = evt.metadata?.selectedCount ? `Prescribed ${evt.metadata.selectedCount} medications` : (evt.subtitle || 'Selected treatment plan');
        } else if (evt.metadata?.screenName === 'ClinicalInsight' || evt.title.includes('ClinicalInsight') || evt.eventName === 'case_insights_viewed') {
          stepName = 'Clinical Pearls';
          description = 'Reviewed case evaluation & medical insights';
        } else if (evt.status === 'completed') {
          stepName = 'Case Completed';
          description = `Score: ${evt.score || currentCaseJourney.score || 100}/100`;
          currentCaseJourney.status = 'completed';
          if (typeof evt.score === 'number') currentCaseJourney.score = evt.score;
        }

        currentCaseJourney.steps.push({
          stepName,
          description,
          duration: evt.duration,
          timestamp: evt.timestamp,
          status: evt.status,
        });

        if (evt.status === 'completed') {
          currentCaseJourney.status = 'completed';
          if (typeof evt.score === 'number') currentCaseJourney.score = evt.score;
          if (evt.duration) currentCaseJourney.duration = evt.duration;
        }
        return;
      }

      // 2. Quiz Round
      if (isQuizEvent) {
        flushBrowsing();
        flushCase();

        if (!currentQuizRound) {
          currentQuizRound = {
            type: 'quiz_round',
            id: evt.id,
            category: evt.metadata?.categoryId || 'Daily Medical Trivia',
            startTime: evt.timestamp,
            totalQuestions: 0,
            correctCount: 0,
            accuracy: '0%',
            questions: [],
          };
        }

        if (evt.eventName === 'quiz_answer_submitted' || evt.type === 'quiz') {
          currentQuizRound.totalQuestions += 1;
          if (evt.status === 'correct' || evt.metadata?.isCorrect) {
            currentQuizRound.correctCount += 1;
          }
          currentQuizRound.questions.push(evt);
        }
        return;
      }

      // 3. Paywall
      if (isPaywallEvent) {
        flushBrowsing();
        flushCase();
        flushQuiz();

        blocks.push({
          type: 'paywall_interaction',
          id: evt.id,
          title: evt.eventName?.includes('lifetime') ? '⚡ 50% Lifetime VIP Offer' : '👑 Premium Store & Lifetime Paywall',
          trigger: evt.metadata?.trigger,
          status: evt.status,
          startTime: evt.timestamp,
          duration: evt.duration,
        });
        return;
      }

      // 4. Notification
      if (isNotification) {
        flushBrowsing();
        flushCase();
        flushQuiz();

        blocks.push({
          type: 'notification_event',
          id: evt.id,
          title: evt.title || 'Push Notification',
          subtitle: evt.subtitle,
          timestamp: evt.timestamp,
        });
        return;
      }

      // 5. Account Milestone
      if (isAccount) {
        flushBrowsing();
        flushCase();
        flushQuiz();

        blocks.push({
          type: 'account_event',
          id: evt.id,
          title: evt.title || 'Account Milestone',
          subtitle: evt.subtitle,
          timestamp: evt.timestamp,
        });
        return;
      }

      // 6. Hub Navigation
      if (evt.type === 'screen' || evt.eventName === 'screen_view') {
        flushCase();
        flushQuiz();

        const cleanScreenName = evt.metadata?.screenName || evt.title.replace(/^Viewed Screen:\s*/i, '') || 'Home';

        if (!currentBrowsing) {
          currentBrowsing = {
            type: 'browsing_activity',
            id: evt.id,
            startTime: evt.timestamp,
            screens: [],
          };
        }

        currentBrowsing.screens.push({
          screenName: cleanScreenName,
          duration: evt.duration,
          timestamp: evt.timestamp,
        });
      }
    });

    flushBrowsing();
    flushCase();
    flushQuiz();

    return blocks;
  };

  // Filter Predicate
  const filterPredicate = (e: TimelineEvent) => {
    if (activeFilter === 'case' && e.type !== 'case' && !['ClinicalInfo', 'SelectTests', 'SelectDiagnosis', 'SelectTreatment', 'ClinicalInsight'].some(s => e.title.includes(s))) return false;
    if (activeFilter === 'quiz' && e.type !== 'quiz' && !e.title.includes('Quiz')) return false;
    if (activeFilter === 'paywall' && e.type !== 'paywall' && !e.title.includes('Premium') && !e.title.includes('Lifetime')) return false;
    if (activeFilter === 'notification' && e.type !== 'notification' && !e.eventName?.startsWith('notification_')) return false;
    if (activeFilter === 'screen' && e.type !== 'screen') return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = e.title.toLowerCase().includes(q);
      const matchSubtitle = e.subtitle ? e.subtitle.toLowerCase().includes(q) : false;
      const matchScreen = e.metadata?.screenName ? e.metadata.screenName.toLowerCase().includes(q) : false;
      const matchCase = e.metadata?.caseId ? e.metadata.caseId.toLowerCase().includes(q) : false;
      return matchTitle || matchSubtitle || matchScreen || matchCase;
    }
    return true;
  };

  // Filtered Sessions
  const filteredSessions = useMemo(() => {
    if (!data) return [];
    return data.sessions
      .map((s) => ({
        ...s,
        events: s.events.filter(filterPredicate),
      }))
      .filter((s) => s.events.length > 0);
  }, [data, activeFilter, searchQuery]);

  // Counts for filter pills
  const counts = useMemo(() => {
    if (!data) return { all: 0, screen: 0, case: 0, quiz: 0, paywall: 0, notification: 0 };
    return {
      all: data.timeline.length,
      case: data.stats.casesPlayed || data.timeline.filter((e) => e.type === 'case').length,
      quiz: data.stats.quizzesAttempted || data.timeline.filter((e) => e.type === 'quiz').length,
      paywall: data.stats.paywallsSeen || data.timeline.filter((e) => e.type === 'paywall').length,
      notification: data.timeline.filter((e) => e.type === 'notification' || e.eventName?.startsWith('notification_')).length,
      screen: data.timeline.filter((e) => e.type === 'screen').length,
    };
  }, [data]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[350px] space-y-2">
        <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
        <p className="text-xs font-semibold text-slate-500">Loading user activity timeline...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs text-center max-w-sm mx-auto mt-8 space-y-2.5">
        <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
        <h3 className="text-xs font-bold text-slate-800">Unable to Load Timeline</h3>
        <p className="text-[11px] text-slate-500">{error || 'User not found'}</p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            onClick={() => navigate('/users')}
            className="px-3 py-1 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            Back
          </button>
          <button
            onClick={() => loadTimeline()}
            className="px-3 py-1 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const { user, stats } = data;

  return (
    <div className="space-y-3 animate-in fade-in duration-150 max-w-5xl mx-auto pb-16">
      {/* Clean Compact Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-4 py-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* User Meta */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate('/users')}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer flex-shrink-0"
              title="Back to User List"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs font-black flex-shrink-0">
              {user.name?.[0]?.toUpperCase() || '?'}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-slate-900 truncate">{user.name}</h1>
                {user.isPremium ? (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.2 rounded-md">
                    <Crown className="w-2.5 h-2.5" /> VIP
                  </span>
                ) : (
                  <span className="text-[10px] font-medium bg-slate-100 text-slate-500 px-1.5 py-0.2 rounded-md">
                    Free
                  </span>
                )}
                <span className="text-[11px] text-slate-500 truncate">
                  {user.flag || '🌐'} {user.country || 'Global'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {user.email} • {user.platform || 'Android'} • Joined {new Date(user.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </div>
            </div>
          </div>

          {/* Quick Inline Metrics */}
          <div className="flex items-center gap-2 self-end sm:self-auto flex-shrink-0">
            <div className="flex items-center gap-1.5 text-xs bg-slate-50 border border-slate-200/80 px-2.5 py-1 rounded-lg">
              <span className="text-slate-400 font-medium">Sessions:</span>
              <span className="font-bold text-slate-800">{stats.totalSessions}</span>
              <span className="text-slate-300">|</span>
              <span className="text-indigo-600 font-medium">Cases:</span>
              <span className="font-bold text-indigo-700">{stats.casesCompleted}</span>
              <span className="text-slate-300">|</span>
              <span className="text-purple-600 font-medium">Accuracy:</span>
              <span className="font-bold text-purple-700">{stats.quizAccuracy}</span>
            </div>

            <button
              onClick={() => loadTimeline(true)}
              disabled={refreshing}
              className="p-1.5 text-slate-500 hover:text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              title="Refresh Timeline"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-indigo-600' : ''}`} />
            </button>

            {user.hasFcmToken && (
              <button
                onClick={() => setShowNotificationModal(true)}
                className="flex items-center gap-1 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
              >
                <Send className="w-3 h-3" />
                Notify
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Slim Filter Toolbar */}
      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setActiveFilter('all')}
            className={`px-2.5 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              activeFilter === 'all'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            All ({counts.all})
          </button>
          <button
            onClick={() => setActiveFilter('case')}
            className={`px-2.5 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              activeFilter === 'case'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            🩺 Cases ({counts.case})
          </button>
          <button
            onClick={() => setActiveFilter('quiz')}
            className={`px-2.5 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              activeFilter === 'quiz'
                ? 'bg-purple-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            ❓ Quizzes ({counts.quiz})
          </button>
          <button
            onClick={() => setActiveFilter('paywall')}
            className={`px-2.5 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              activeFilter === 'paywall'
                ? 'bg-amber-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            👑 Paywalls ({counts.paywall})
          </button>
          <button
            onClick={() => setActiveFilter('notification')}
            className={`px-2.5 py-0.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              activeFilter === 'notification'
                ? 'bg-violet-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            🔔 Alerts ({counts.notification})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-44">
            <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-md pl-6 pr-2 py-0.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 flex-shrink-0">
            <button onClick={expandAll} className="hover:text-slate-800 cursor-pointer">Expand</button>
            <span>/</span>
            <button onClick={collapseAll} className="hover:text-slate-800 cursor-pointer">Collapse</button>
          </div>
        </div>
      </div>

      {/* High-Density Clean Timeline Feed */}
      <div className="space-y-3">
        {filteredSessions.length === 0 ? (
          <div className="bg-white p-6 rounded-xl border border-slate-200 text-center">
            <Clock className="w-6 h-6 text-slate-300 mx-auto mb-1" />
            <p className="text-xs font-bold text-slate-600">No matching activities found</p>
          </div>
        ) : (
          filteredSessions.map((session, sIdx) => {
            const isCollapsed = !!collapsedSessions[session.sessionId];
            const sessionStart = new Date(session.startTime);
            const formattedDate = sessionStart.toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            });
            const formattedTime = sessionStart.toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
            });

            const firstWithMeta = session.events.find(
              (e) => e.metadata?.deviceModel || e.metadata?.country || e.metadata?.city
            );
            const device = firstWithMeta?.metadata?.deviceModel;
            const locationText = firstWithMeta?.metadata?.city
              ? `${firstWithMeta.metadata.city}, ${firstWithMeta.metadata.country}`
              : firstWithMeta?.metadata?.country;

            const activities = groupSessionIntoActivities(session.events);

            return (
              <div
                key={session.sessionId || sIdx}
                className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
              >
                {/* Slim Session Bar */}
                <div
                  onClick={() => toggleSession(session.sessionId)}
                  className="px-3.5 py-2 bg-slate-900 text-white flex items-center justify-between gap-2 cursor-pointer select-none"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
                    <span className="font-black text-indigo-300 bg-indigo-500/20 px-1.5 py-0.2 rounded">
                      #{session.sessionNumber}
                    </span>
                    <span className="font-bold text-white">
                      {formattedDate} • {formattedTime}
                    </span>
                    {session.durationFormatted && (
                      <span className="text-[10px] font-bold text-amber-300 bg-amber-400/10 px-1.5 py-0.2 rounded border border-amber-400/20">
                        ⏱️ {session.durationFormatted}
                      </span>
                    )}
                    {device && (
                      <span className="hidden sm:inline text-[11px] text-slate-300">
                        📱 {device}
                      </span>
                    )}
                    {locationText && (
                      <span className="hidden md:inline text-[11px] text-slate-400">
                        📍 {locationText}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-[11px] text-slate-400 font-medium">
                      {activities.length} {activities.length === 1 ? 'activity' : 'activities'}
                    </span>
                    <div className={`text-slate-400 transition-transform ${isCollapsed ? '' : 'rotate-180'}`}>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>

                {/* Session Activities Stream */}
                {!isCollapsed && (
                  <div className="p-3 sm:p-3.5 space-y-2">
                    {activities.map((act, aIdx) => {
                      const timeVal = (act as any).startTime || (act as any).timestamp || new Date().toISOString();
                      const actTime = new Date(timeVal).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                      });

                      // 1. CLINICAL CASE ROW
                      if (act.type === 'case_journey') {
                        const isExpanded = !!expandedCases[act.id];

                        return (
                          <div
                            key={act.id || aIdx}
                            className="bg-indigo-50/40 hover:bg-indigo-50/60 rounded-lg border border-indigo-200/70 p-2.5 transition-colors"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-6 h-6 rounded-md bg-indigo-600 text-white flex items-center justify-center flex-shrink-0">
                                  <Stethoscope className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-black text-slate-900">
                                    Case: {act.caseTitle}
                                  </span>
                                  <span className="text-[10px] font-semibold text-indigo-700 bg-white border border-indigo-200 px-1.5 py-0.2 rounded">
                                    {act.category}
                                  </span>
                                  {act.status === 'completed' ? (
                                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                                      ✓ Solved {typeof act.score === 'number' ? `(${act.score}/100)` : ''}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded">
                                      Incomplete
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 self-end sm:self-auto flex-shrink-0">
                                {act.duration && (
                                  <span className="text-[10px] font-semibold text-slate-600">
                                    ⏱️ {act.duration}
                                  </span>
                                )}
                                <span className="text-[10px] font-mono text-slate-400">{actTime}</span>
                                <button
                                  onClick={() => toggleCase(act.id)}
                                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-0.5 cursor-pointer"
                                >
                                  {isExpanded ? 'Hide Steps' : `${act.steps.length} Steps`}
                                  <ChevronDown className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                </button>
                              </div>
                            </div>

                            {/* Expandable Step Progression */}
                            {isExpanded && (
                              <div className="mt-2.5 pt-2 border-t border-indigo-100 pl-4 relative before:absolute before:left-1.5 before:top-2 before:bottom-2 before:w-px before:bg-indigo-200 space-y-1.5">
                                {act.steps.map((step, sIdx) => (
                                  <div key={sIdx} className="relative pl-2 text-xs flex items-center justify-between gap-2">
                                    <div className="absolute -left-3.5 w-2 h-2 rounded-full bg-indigo-500 ring-2 ring-white" />
                                    <div className="min-w-0">
                                      <span className="font-bold text-slate-800">{step.stepName}:</span>{' '}
                                      <span className="text-slate-600">{step.description}</span>
                                    </div>
                                    {step.duration && (
                                      <span className="text-[10px] font-mono text-slate-400 flex-shrink-0">
                                        {step.duration}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      }

                      // 2. QUIZ ROUND ROW
                      if (act.type === 'quiz_round') {
                        const isExpanded = !!expandedQuizzes[act.id];

                        return (
                          <div
                            key={act.id || aIdx}
                            className="bg-purple-50/40 hover:bg-purple-50/60 rounded-lg border border-purple-200/70 p-2.5 transition-colors"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-6 h-6 rounded-md bg-purple-600 text-white flex items-center justify-center flex-shrink-0">
                                  <HelpCircle className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-black text-slate-900">
                                    Quiz Round: {act.totalQuestions} Questions
                                  </span>
                                  <span className="text-[10px] font-bold text-purple-700 bg-white border border-purple-200 px-1.5 py-0.2 rounded">
                                    {act.accuracy} ({act.correctCount}/{act.totalQuestions} Correct)
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 self-end sm:self-auto flex-shrink-0">
                                <span className="text-[10px] font-mono text-slate-400">{actTime}</span>
                                <button
                                  onClick={() => toggleQuiz(act.id)}
                                  className="text-[11px] font-bold text-purple-600 hover:text-purple-800 flex items-center gap-0.5 cursor-pointer"
                                >
                                  {isExpanded ? 'Hide' : 'Review Answers'}
                                  <ChevronDown className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                </button>
                              </div>
                            </div>

                            {/* Inline Quiz Question Answers */}
                            {isExpanded && (
                              <div className="mt-2 pt-2 border-t border-purple-100 flex flex-wrap gap-1.5">
                                {act.questions.map((q, qIdx) => (
                                  <span
                                    key={qIdx}
                                    className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                                      q.status === 'correct' || q.metadata?.isCorrect
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : 'bg-rose-50 text-rose-800 border-rose-200'
                                    }`}
                                  >
                                    <span>Q{qIdx + 1}:</span>
                                    <span>{q.status === 'correct' || q.metadata?.isCorrect ? '✓ Correct' : '✗ Incorrect'}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      }

                      // 3. PAYWALL ROW
                      if (act.type === 'paywall_interaction') {
                        return (
                          <div
                            key={act.id || aIdx}
                            className="bg-amber-50/50 rounded-lg border border-amber-200/80 p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-6 h-6 rounded-md bg-amber-500 text-white flex items-center justify-center flex-shrink-0">
                                <Crown className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0">
                                <span className="text-xs font-bold text-slate-900">{act.title}</span>
                                {act.trigger && (
                                  <span className="text-[10px] text-amber-800 ml-1.5">
                                    (Trigger: {act.trigger})
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="text-[10px] font-bold text-slate-500">
                                {act.status === 'completed' ? '✓ Purchased' : 'Dismissed'}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">{actTime}</span>
                            </div>
                          </div>
                        );
                      }

                      // 4. HUB BROWSING ROW
                      if (act.type === 'browsing_activity') {
                        return (
                          <div
                            key={act.id || aIdx}
                            className="bg-slate-50/80 rounded-lg border border-slate-200/70 px-2.5 py-1.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto">
                              <Compass className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                              <span className="text-[10px] font-bold uppercase text-slate-400 flex-shrink-0">
                                Browsed:
                              </span>
                              <div className="flex items-center gap-1 flex-wrap">
                                {act.screens.map((scr, sIdx) => (
                                  <span
                                    key={sIdx}
                                    className="text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 px-1.5 py-0.2 rounded"
                                  >
                                    {scr.screenName} {scr.duration ? `(${scr.duration})` : ''}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 flex-shrink-0">{actTime}</span>
                          </div>
                        );
                      }

                      // 5. NOTIFICATION ROW
                      if (act.type === 'notification_event') {
                        return (
                          <div
                            key={act.id || aIdx}
                            className="bg-violet-50/50 rounded-lg border border-violet-200/70 px-2.5 py-1.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Bell className="w-3.5 h-3.5 text-violet-600 flex-shrink-0" />
                              <span className="text-xs font-semibold text-slate-800 truncate">
                                {act.title} {act.subtitle ? `• ${act.subtitle}` : ''}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 flex-shrink-0">{actTime}</span>
                          </div>
                        );
                      }

                      return null;
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Push Notification Modal */}
      {showNotificationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-xl p-4 w-full max-w-sm shadow-xl border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-indigo-600" />
                Send Push Notification
              </h3>
              <button
                onClick={() => setShowNotificationModal(false)}
                className="text-slate-400 hover:text-slate-600 text-base leading-none cursor-pointer"
              >
                ×
              </button>
            </div>

            {notifStatus && (
              <div
                className={`p-2 rounded-md text-xs font-semibold ${
                  notifStatus.type === 'success'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {notifStatus.message}
              </div>
            )}

            <form onSubmit={handleSendNotification} className="space-y-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. New Cardiology Case"
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Message</label>
                <textarea
                  required
                  rows={2}
                  placeholder="e.g. Solve today's daily case to maintain streak!"
                  value={notifBody}
                  onChange={(e) => setNotifBody(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowNotificationModal(false)}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingNotif}
                  className="px-3 py-1 rounded-md text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                >
                  {sendingNotif ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                  Send
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
