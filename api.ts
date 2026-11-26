import { AnalyticsSummary, User, UserDetails, UserTimelineResponse, Case, Category, SendNotificationRequest, DemographyData, CampaignFilters, CampaignUsersResponse, CampaignSendResponse, JoinGranularity, JoinPeriodResponse } from './types';

const API_URL = '/api/analytics';

// Internal helper to get the admin password from localStorage
const getAdminPassword = () => {
    return localStorage.getItem('admin_password') || '';
};

// Internal fetch wrapper that includes the security header
const secureFetch = async (url: string, options: RequestInit = {}) => {
    const headers = {
        ...options.headers,
        'X-Admin-Password': getAdminPassword(),
    };

    const response = await fetch(url, { ...options, headers });

    // If we get an unauthorized error, we might want to clear the password
    if (response.status === 401) {
        localStorage.removeItem('admin_password');
        window.dispatchEvent(new Event('admin-unauthorized'));
        throw new Error('Unauthorized');
    }

    return response;
};

export type DateRangeParam = number | { startDate: string; endDate: string };

export const fetchSummary = async (daysOrRange: DateRangeParam): Promise<AnalyticsSummary> => {
    let url = `${API_URL}/summary`;
    if (typeof daysOrRange === 'number') {
        url += `?days=${daysOrRange}`;
    } else if (daysOrRange && typeof daysOrRange === 'object' && daysOrRange.startDate && daysOrRange.endDate) {
        url += `?startDate=${daysOrRange.startDate}&endDate=${daysOrRange.endDate}`;
    }
    const response = await secureFetch(url);
    if (!response.ok) {
        throw new Error('Failed to fetch summary');
    }
    return response.json();
};

export const fetchUserTrend = async (days: number) => {
    const response = await secureFetch(`${API_URL}/users/trend?days=${days}`);
    if (!response.ok) {
        throw new Error('Failed to fetch user trend');
    }
    return response.json();
};

export const fetchUserJoinsByPeriod = async (
    granularity: Exclude<JoinGranularity, 'day'>,
    range?: { startDate: string; endDate: string }
): Promise<JoinPeriodResponse> => {
    const params = new URLSearchParams({ granularity });
    if (range?.startDate && range?.endDate) {
        params.set('startDate', range.startDate);
        params.set('endDate', range.endDate);
    }
    const response = await secureFetch(`${API_URL}/users/joins?${params.toString()}`);
    if (!response.ok) {
        throw new Error('Failed to fetch user joins');
    }
    return response.json();
};

export const fetchGameplayTrend = async (days: number) => {
    const response = await secureFetch(`${API_URL}/gameplays/trend?days=${days}`);
    if (!response.ok) {
        throw new Error('Failed to fetch gameplay trend');
    }
    return response.json();
};

export const fetchRecentUsers = async (limit: number = 10): Promise<User[]> => {
    const response = await secureFetch(`${API_URL}/users/recent?limit=${limit}`);
    if (!response.ok) {
        throw new Error('Failed to fetch recent users');
    }
    const data = await response.json();
    return Array.isArray(data) ? data : data.users;
};

export interface PaginatedUsersResponse {
    users: User[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
    stats?: {
        android: number;
        ios: number;
        other: number;
        premium: number;
        premiumAndroid: number;
        premiumIos: number;
    };
}

export const fetchPaginatedUsers = async (page: number = 1, limit: number = 10, search: string = '', country: string = ''): Promise<PaginatedUsersResponse> => {
    let url = `${API_URL}/users/recent?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`;
    if (country) {
        url += `&country=${encodeURIComponent(country)}`;
    }
    const response = await secureFetch(url);
    if (!response.ok) {
        throw new Error('Failed to fetch users');
    }
    return response.json();
};

export const fetchTimezones = async () => {
    const response = await secureFetch(`${API_URL}/users/timezones`);
    if (!response.ok) {
        throw new Error('Failed to fetch timezones');
    }
    return response.json();
};

export const fetchUserDetails = async (userId: string): Promise<UserDetails> => {
    const response = await secureFetch(`${API_URL}/users/${userId}`);
    if (!response.ok) {
        throw new Error('Failed to fetch user details');
    }
    return response.json();
};

export const fetchUserTimeline = async (userId: string): Promise<UserTimelineResponse> => {
    const response = await secureFetch(`${API_URL}/users/${userId}/timeline`);
    if (!response.ok) {
        throw new Error('Failed to fetch user timeline');
    }
    return response.json();
};

export const sendNotification = async (userId: string, notification: SendNotificationRequest) => {
    const response = await secureFetch(`${API_URL}/users/${userId}/send-notification`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(notification),
    });
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.details ? `${error.error}: ${error.details}` : (error.error || 'Failed to send notification'));
    }
    return response.json();
};

export const sendNotificationByTopic = async (topic: string, notification: SendNotificationRequest) => {
    const response = await secureFetch(`${API_URL}/notifications/send-by-topic`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            topic,
            ...notification
        }),
    });
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.details ? `${error.error}: ${error.details}` : (error.error || 'Failed to send notification'));
    }
    return response.json();
};

export const fetchCases = async (): Promise<Case[]> => {
    const response = await secureFetch(`${API_URL}/cases`);
    if (!response.ok) {
        throw new Error('Failed to fetch cases');
    }
    return response.json();
};

export const fetchCategories = async (): Promise<Category[]> => {
    const response = await secureFetch(`${API_URL}/categories`);
    if (!response.ok) {
        throw new Error('Failed to fetch categories');
    }
    return response.json();
};

export const fetchCasesByCategory = async (category: string): Promise<Case[]> => {
    const response = await secureFetch(`${API_URL}/cases/category/${encodeURIComponent(category)}`);
    if (!response.ok) {
        throw new Error('Failed to fetch cases by category');
    }
    return response.json();
};

export interface ActiveUsersByDateResponse {
    date: string;
    users: Array<{
        _id: string;
        name: string;
        email: string;
        platform: string;
        isPremium: boolean;
        createdAt: string;
        gamesPlayedOnDate: number;
    }>;
    count: number;
}

export const fetchActiveUsersByDate = async (date: string): Promise<ActiveUsersByDateResponse> => {
    const response = await secureFetch(`${API_URL}/gameplays/users-by-date/${date}`);
    if (!response.ok) {
        throw new Error('Failed to fetch active users for date');
    }
    return response.json();
};

export const fetchActiveQuizUsersByDate = async (date: string): Promise<ActiveUsersByDateResponse> => {
    const response = await secureFetch(`${API_URL}/quizzes/users-by-date/${date}`);
    if (!response.ok) {
        throw new Error('Failed to fetch active quiz users for date');
    }
    return response.json();
};

export const fetchDemographyData = async (range?: DateRangeParam): Promise<DemographyData> => {
    let url = `${API_URL}/users/timezones`;
    if (typeof range === 'number' && range > 0) {
        url += `?days=${range}`;
    } else if (range && typeof range === 'object' && range.startDate && range.endDate) {
        url += `?startDate=${range.startDate}&endDate=${range.endDate}`;
    }
    const response = await secureFetch(url);
    if (!response.ok) {
        throw new Error('Failed to fetch demography data');
    }
    return response.json();
};

const campaignFilterParams = (filters: CampaignFilters) => {
    const params = new URLSearchParams();
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.premium !== 'all') params.set('premium', filters.premium);
    if (filters.minCases) params.set('minCases', filters.minCases);
    if (filters.maxCases) params.set('maxCases', filters.maxCases);
    if (filters.search.trim()) params.set('search', filters.search.trim());
    filters.countries.forEach(country => params.append('country', country));
    return params;
};

export const fetchCampaignUsers = async (
    filters: CampaignFilters,
    page = 1,
    limit = 20
): Promise<CampaignUsersResponse> => {
    const params = campaignFilterParams(filters);
    params.set('page', String(page));
    params.set('limit', String(limit));
    const response = await secureFetch(`${API_URL}/campaigns/users?${params.toString()}`);
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Failed to fetch campaign users');
    }
    return response.json();
};

export const sendCampaignNotification = async (
    filters: CampaignFilters,
    notification: SendNotificationRequest
): Promise<CampaignSendResponse> => {
    const response = await secureFetch(`${API_URL}/campaigns/send-notification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters, ...notification }),
    });
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.details ? `${error.error}: ${error.details}` : (error.error || 'Failed to send campaign'));
    }
    return response.json();
};

export const formatJoinedDate = (dateString: string | Date): string => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'N/A';

    const now = new Date();
    const diffInMs = now.getTime() - date.getTime();

    // Within the last 24 hours
    if (diffInMs >= 0 && diffInMs < 24 * 60 * 60 * 1000) {
        const diffInSeconds = Math.floor(diffInMs / 1000);
        const diffInMinutes = Math.floor(diffInSeconds / 60);
        const diffInHours = Math.floor(diffInMinutes / 60);

        if (diffInSeconds < 60) {
            return 'Just now';
        } else if (diffInMinutes < 60) {
            return `${diffInMinutes} min${diffInMinutes > 1 ? 's' : ''} ago`;
        } else {
            return `${diffInHours} hour${diffInHours > 1 ? 's' : ''} ago`;
        }
    }

    // After 24 hours: show existing formatted timestamp (e.g. Aug 3, 01:31 AM)
    return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    });
};
