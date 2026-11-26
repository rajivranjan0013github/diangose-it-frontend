export enum Platform {
  ANDROID = 'android',
  IOS = 'ios'
}

export enum Gender {
  MALE = 'Male',
  FEMALE = 'Female'
}

export enum SourceType {
  CASE = 'case',
  DAILY_CHALLENGE = 'dailyChallenge'
}

export enum GameplayStatus {
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed'
}

export type TimeRange = 7 | 30 | 90;

export interface User {
  _id: string;
  name: string;
  email: string;
  gender: Gender;
  cumulativePoints: {
    total: number;
  };
  inTop10: boolean;
  isPremium: boolean;
  premiumExpiresAt?: string;
  premiumPlan?: string;
  platform: Platform;
  hearts: number;
  timezone: string | null;
  country?: string;
  flag?: string;
  referralCode: string;
  createdAt: string;
  updatedAt: string;
}

export interface Gameplay {
  _id: string;
  userId: string;
  sourceType: SourceType;
  caseId: string | null;
  dailyChallengeId: string | null;
  status: GameplayStatus;
  startedAt: string;
  completedAt?: string;
  points: {
    total: number;
    diagnosis: number;
    tests: number;
    treatment: number;
    penalties: number;
  };
  createdAt: string;
}

export interface DailyTrendData {
  date: string;
  count: number;
}

export interface TimezoneData {
  name: string;
  value: number;
  flag?: string;
  premiumUsers?: number;
  androidUsers?: number;
  iosUsers?: number;
}

export interface DemographyData {
  countries: { name: string; flag: string; value: number; premiumUsers: number }[];
  totalUsers: number;
  premiumUsers: number;
  conversionRate: number;
  topMarket: { name: string; flag: string; value: number; premiumUsers: number } | null;
}

export interface AnalyticsSummary {
  totalUsers: number;
  rangeUsers?: number;
  premiumUsers: number;
  rangePremiumUsers?: number;
  todaySolvedCases: number;
  conversionRate: number;
  platformSplit: { name: string; value: number }[];
  genderSplit: { name: string; value: number }[];
  joinTrend: DailyTrendData[];
  gameplayTrend: DailyTrendData[];
  quizTrend: DailyTrendData[];
  timezoneDistribution: TimezoneData[];
}

export interface GameplayDetails {
  _id: string;
  caseId: string | null;
  status: string;
  startedAt: string;
  completedAt: string | null;
  duration: string | null;
  score: number;
}

export interface UserDetails {
  user: {
    _id: string;
    name: string;
    email: string;
    gender: string;
    platform: string;
    isPremium: boolean;
    hasFcmToken: boolean;
    timezone: string | null;
    createdAt: string;
  };
  stats: {
    totalGames: number;
    completedGames: number;
    inProgressGames: number;
    totalTimeMinutes: number;
  };
  gameplays: GameplayDetails[];
}

export interface Case {
  _id: string;
  caseId: string;
  title: string;
  imageUrl: string | null;
  category: string;
  chiefComplaint: string;
}

export interface Category {
  name: string;
  count: number;
}

export interface SendNotificationRequest {
  title: string;
  body: string;
  data?: Record<string, string>;
  imageUrl?: string;
}

export interface CampaignFilters {
  startDate: string;
  endDate: string;
  premium: 'all' | 'true' | 'false';
  minCases: string;
  maxCases: string;
  search: string;
  countries: string[];
}

export interface CampaignUser {
  _id: string;
  name: string;
  email: string;
  platform: string;
  isPremium: boolean;
  createdAt: string;
  timezone?: string | null;
  country?: string;
  flag?: string;
  casesPlayed: number;
  hasFcmToken: boolean;
}

export interface CampaignUsersResponse {
  users: CampaignUser[];
  summary: {
    total: number;
    withToken: number;
  };
  pagination: {
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface CampaignSendResponse {
  success: boolean;
  matchedUsers: number;
  attempted: number;
  successCount: number;
  failureCount: number;
  invalidTokensRemoved: number;
}

export type TimelineEventType = 'screen' | 'case' | 'quiz' | 'paywall' | 'account' | 'notification';
export type TimelineEventStatus = 'completed' | 'in_progress' | 'correct' | 'incorrect' | 'cancelled' | 'viewed';

export interface TimelineEvent {
  id: string;
  source?: 'bigquery' | 'mongodb';
  type: TimelineEventType;
  eventName?: string;
  title: string;
  subtitle?: string;
  status: TimelineEventStatus;
  timestamp: string;
  sessionId?: string | null;
  duration?: string | null;
  durationSeconds?: number | null;
  score?: number;
  metadata?: {
    screenName?: string;
    caseId?: string;
    quizId?: string;
    categoryId?: string;
    departmentId?: string;
    trigger?: string;
    surface?: string;
    packageId?: string;
    productId?: string;
    selectedCount?: number;
    isCorrect?: boolean;
    isPremium?: boolean;
    os?: string;
    deviceModel?: string;
    country?: string;
    city?: string;
    flag?: string;
    gender?: string;
    platform?: string;
    selections?: any;
    points?: any;
    status?: string;
  };
}

export interface UserSession {
  sessionNumber: number;
  sessionId: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  durationFormatted: string;
  totalEvents: number;
  events: TimelineEvent[];
}

export interface UserTimelineResponse {
  user: {
    _id: string;
    name: string;
    email: string;
    gender: string;
    platform: string;
    isPremium: boolean;
    hasFcmToken: boolean;
    timezone: string | null;
    country?: string;
    flag?: string;
    createdAt: string;
  };
  stats: {
    totalActivities: number;
    totalSessions: number;
    casesPlayed: number;
    casesCompleted: number;
    quizzesAttempted: number;
    quizAccuracy: string;
    paywallsSeen: number;
    totalPlaytimeMinutes: number;
  };
  sessions: UserSession[];
  timeline: TimelineEvent[];
}

export type JoinGranularity = 'day' | 'week' | 'month' | 'year';

export interface JoinPeriodBucket {
  key: string;
  label: string;
  start: string;
  end: string;
  count: number;
  partial: boolean;
}

export interface JoinPeriodResponse {
  granularity: Exclude<JoinGranularity, 'day'>;
  startDate: string;
  endDate: string;
  data: JoinPeriodBucket[];
}
