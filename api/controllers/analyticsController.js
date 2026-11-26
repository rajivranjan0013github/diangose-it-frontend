import mongoose from 'mongoose';
import connectDB from '../db/connect.js';
import { sendToToken, sendToTokens, sendToTopic } from '../utils/Notification.js';
import { groupTimezonesByCountry, getCountryFromTimezone, tzToCountryMap } from '../../shared/countryMapper.js';
import { fetchUserBigQueryEvents } from '../utils/bigquery.js';

// Get the native MongoDB collections (no schemas needed, async to ensure DB connection is ready)
const getCollections = async () => {
    const conn = await connectDB();
    let db = conn.connection?.db || mongoose.connection?.db;
    if (!db && mongoose.connection.readyState === 2) {
        await new Promise((resolve) => mongoose.connection.once('open', resolve));
        db = mongoose.connection.db;
    }
    if (!db) {
        throw new Error('Database connection not established');
    }
    return {
        users: db.collection('users'),
        gameplays: db.collection('gameplays'),
        cases: db.collection('cases'),
        quizzattempts: db.collection('quizzattempts')
    };
};

const IST_OFFSET = 5.5 * 60 * 60 * 1000;
const MAX_ANALYTICS_DAYS = 365;
const MAX_PAGE_SIZE = 100;

const parseBoundedInteger = (value, fallback, min, max) => {
    if (value === undefined || value === null || value === '') return fallback;
    if (Array.isArray(value) || !/^\d+$/.test(String(value))) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isValidDateString = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year
        && date.getUTCMonth() === month - 1
        && date.getUTCDate() === day;
};

const validateDateRange = (startDate, endDate) => {
    if (!startDate && !endDate) return null;
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
        return 'startDate and endDate must be valid dates in YYYY-MM-DD format';
    }
    if (startDate > endDate) return 'startDate must be on or before endDate';
    return null;
};

const validateNotificationPayload = ({ title, body, data, imageUrl }) => {
    if (typeof title !== 'string' || !title.trim() || title.length > 200) {
        return 'Title is required and must be at most 200 characters';
    }
    if (typeof body !== 'string' || !body.trim() || body.length > 4000) {
        return 'Body is required and must be at most 4000 characters';
    }
    if (data !== undefined) {
        const isPlainObject = data !== null && typeof data === 'object' && !Array.isArray(data);
        if (!isPlainObject || Object.values(data).some(value => typeof value !== 'string')) {
            return 'Notification data must be an object containing only string values';
        }
    }
    if (imageUrl !== undefined && imageUrl !== '') {
        try {
            const parsed = new URL(imageUrl);
            if (!['http:', 'https:'].includes(parsed.protocol)) return 'Image URL must use HTTP or HTTPS';
        } catch {
            return 'Image URL must be a valid URL';
        }
    }
    return null;
};

// Helper to get date string in YYYY-MM-DD format (IST)
const getDateString = (date) => {
    const istDate = new Date(date.getTime() + IST_OFFSET);
    return istDate.toISOString().split('T')[0];
};

// Helper to get start date based on days parameter (returns UTC date corresponding to 00:00 IST)
const getStartDate = (days) => {
    const now = new Date();
    const istNow = new Date(now.getTime() + IST_OFFSET);
    istNow.setUTCHours(0, 0, 0, 0);
    istNow.setUTCDate(istNow.getUTCDate() - days);
    // Convert back to UTC for MongoDB query
    return new Date(istNow.getTime() - IST_OFFSET);
};

/**
 * GET /api/analytics/summary
 * Main dashboard summary - returns all analytics data in one call
 */
export const getSummary = async (req, res) => {
    try {
        const { days: daysParam, startDate: reqStartDate, endDate: reqEndDate } = req.query;
        const rangeError = validateDateRange(reqStartDate, reqEndDate);
        if (rangeError) return res.status(400).json({ error: rangeError });

        const parsedDays = parseBoundedInteger(daysParam, 30, 1, MAX_ANALYTICS_DAYS);
        if (parsedDays === null) {
            return res.status(400).json({ error: `days must be an integer between 1 and ${MAX_ANALYTICS_DAYS}` });
        }
        const { users, gameplays, quizzattempts } = await getCollections();

        let startDate, endDate, dateMatchFilter, isCustom = false;
        let days = parsedDays;

        if (reqStartDate && reqEndDate) {
            isCustom = true;
            startDate = new Date(`${reqStartDate}T00:00:00.000+05:30`);
            endDate = new Date(`${reqEndDate}T23:59:59.999+05:30`);
            dateMatchFilter = { $gte: startDate, $lte: endDate };
        } else {
            startDate = getStartDate(days);
            dateMatchFilter = { $gte: startDate };
        }

        const today = getDateString(new Date());

        // Run all queries in parallel for performance
        const [
            totalUsers,
            premiumUsers,
            rangePremiumUsers,
            platformCounts,
            genderCounts,
            todaySolvedCases,
            joinTrendData,
            gameplayTrendData,
            quizTrendData,
            timezoneCounts
        ] = await Promise.all([
            // Total users count
            users.countDocuments(),

            // Premium users count
            users.countDocuments({ isPremium: true }),

            // Premium users count in selected date range
            users.countDocuments({ isPremium: true, createdAt: dateMatchFilter }),

            // Platform distribution
            users.aggregate([
                { $group: { _id: '$platform', count: { $sum: 1 } } }
            ]).toArray(),

            // Gender distribution
            users.aggregate([
                { $group: { _id: '$gender', count: { $sum: 1 } } }
            ]).toArray(),

            // Today's completed cases (IST day)
            gameplays.countDocuments({
                status: 'completed',
                completedAt: {
                    $gte: getStartDate(0)
                }
            }),

            // User join trend (daily counts for the time range)
            users.aggregate([
                { $match: { createdAt: dateMatchFilter } },
                {
                    $group: {
                        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: '+05:30' } },
                        count: { $sum: 1 }
                    }
                },
                { $sort: { _id: 1 } }
            ]).toArray(),

            // Gameplay activity trend with unique users
            gameplays.aggregate([
                { $match: { startedAt: isCustom ? { $gte: startDate, $lte: endDate } : { $gte: startDate } } },
                {
                    $group: {
                        _id: { $dateToString: { format: '%Y-%m-%d', date: '$startedAt', timezone: '+05:30' } },
                        count: { $sum: 1 },
                        uniqueUsers: { $addToSet: '$userId' }
                    }
                },
                {
                    $project: {
                        _id: 1,
                        count: 1,
                        uniqueUsers: { $size: '$uniqueUsers' }
                    }
                },
                { $sort: { _id: 1 } }
            ]).toArray(),

            // Quiz activity trend (daily counts for the time range)
            quizzattempts.aggregate([
                { $match: { timestamp: isCustom ? { $gte: startDate, $lte: endDate } : { $gte: startDate } } },
                {
                    $group: {
                        _id: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp', timezone: '+05:30' } },
                        count: { $sum: 1 },
                        uniqueUsers: { $addToSet: '$userId' }
                    }
                },
                {
                    $project: {
                        _id: 1,
                        count: 1,
                        uniqueUsers: { $size: '$uniqueUsers' }
                    }
                },
                { $sort: { _id: 1 } }
            ]).toArray(),

            // Timezone distribution
            users.aggregate([
                { $match: { timezone: { $ne: null } } },
                { 
                    $group: { 
                        _id: '$timezone', 
                        count: { $sum: 1 },
                        premiumCount: { $sum: { $cond: [{ $eq: ['$isPremium', true] }, 1, 0] } }
                    } 
                }
            ]).toArray()
        ]);

        // Format platform split
        const platformSplit = [
            { name: 'Android', value: platformCounts.find(p => p._id === 'android')?.count || 0 },
            { name: 'iOS', value: platformCounts.find(p => p._id === 'ios')?.count || 0 }
        ];

        // Format gender split
        const genderSplit = [
            { name: 'Male', value: genderCounts.find(g => g._id === 'Male')?.count || 0 },
            { name: 'Female', value: genderCounts.find(g => g._id === 'Female')?.count || 0 }
        ];

        // Fill in missing dates for trends
        const joinTrend = isCustom
            ? fillMissingDateRange(joinTrendData, reqStartDate, reqEndDate)
            : fillMissingDates(joinTrendData, days);
        const gameplayTrend = isCustom
            ? fillMissingDateRangeWithUsers(gameplayTrendData, reqStartDate, reqEndDate)
            : fillMissingDatesWithUsers(gameplayTrendData, days);
        const quizTrend = isCustom
            ? fillMissingDateRangeWithUsers(quizTrendData, reqStartDate, reqEndDate)
            : fillMissingDatesWithUsers(quizTrendData, days);

        // Format timezone distribution into Country distribution (All countries)
        const timezoneDistribution = groupTimezonesByCountry(timezoneCounts, 0);

        // Calculate conversion rate
        const conversionRate = totalUsers > 0
            ? parseFloat(((premiumUsers / totalUsers) * 100).toFixed(1))
            : 0;

        // Calculate new users in selected time range
        const rangeUsers = joinTrend.reduce((sum, item) => sum + item.count, 0);

        res.json({
            totalUsers,
            rangeUsers,
            premiumUsers,
            rangePremiumUsers,
            todaySolvedCases,
            conversionRate,
            platformSplit,
            genderSplit,
            joinTrend,
            gameplayTrend,
            quizTrend,
            timezoneDistribution
        });
    } catch (error) {
        console.error('Error in getSummary:', error);
        res.status(500).json({ error: 'Failed to fetch analytics summary' });
    }
};

/**
 * GET /api/analytics/users/trend
 * User registration trend over time
 */
export const getUserTrend = async (req, res) => {
    try {
        const days = parseBoundedInteger(req.query.days, 30, 1, MAX_ANALYTICS_DAYS);
        if (days === null) {
            return res.status(400).json({ error: `days must be an integer between 1 and ${MAX_ANALYTICS_DAYS}` });
        }
        const { users } = await getCollections();
        const startDate = getStartDate(days);

        const trendData = await users.aggregate([
            { $match: { createdAt: { $gte: startDate } } },
            {
                $group: {
                    _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: '+05:30' } },
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } }
        ]).toArray();

        res.json(fillMissingDates(trendData, days));
    } catch (error) {
        console.error('Error in getUserTrend:', error);
        res.status(500).json({ error: 'Failed to fetch user trend' });
    }
};

/**
 * GET /api/analytics/gameplays/trend
 * Gameplay activity trend over time
 */
export const getGameplayTrend = async (req, res) => {
    try {
        const days = parseBoundedInteger(req.query.days, 30, 1, MAX_ANALYTICS_DAYS);
        if (days === null) {
            return res.status(400).json({ error: `days must be an integer between 1 and ${MAX_ANALYTICS_DAYS}` });
        }
        const { gameplays } = await getCollections();
        const startDate = getStartDate(days);

        const trendData = await gameplays.aggregate([
            { $match: { startedAt: { $gte: startDate } } },
            {
                $group: {
                    _id: { $dateToString: { format: '%Y-%m-%d', date: '$startedAt', timezone: '+05:30' } },
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } }
        ]).toArray();

        res.json(fillMissingDates(trendData, days));
    } catch (error) {
        console.error('Error in getGameplayTrend:', error);
        res.status(500).json({ error: 'Failed to fetch gameplay trend' });
    }
};

/**
 * GET /api/analytics/users/recent
 * Recent user registrations with pagination, search and gameplay count
 */
export const getRecentUsers = async (req, res) => {
    try {
        const page = parseBoundedInteger(req.query.page, 1, 1, 1000000);
        const limit = parseBoundedInteger(req.query.limit, 15, 1, MAX_PAGE_SIZE);
        if (page === null || limit === null) {
            return res.status(400).json({ error: `page must be positive and limit must be between 1 and ${MAX_PAGE_SIZE}` });
        }

        if ((req.query.search !== undefined && typeof req.query.search !== 'string')
            || (req.query.country !== undefined && typeof req.query.country !== 'string')) {
            return res.status(400).json({ error: 'Search and country values must be strings' });
        }
        const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
        const countryFilter = typeof req.query.country === 'string' ? req.query.country.trim() : '';
        if (search.length > 100 || countryFilter.length > 100) {
            return res.status(400).json({ error: 'Search and country values must be at most 100 characters' });
        }
        const skip = (page - 1) * limit;
        const { users, gameplays } = await getCollections();

        // Build query object
        const query = {};
        if (search) {
            const safeSearch = escapeRegex(search);
            query.$or = [
                { name: { $regex: safeSearch, $options: 'i' } },
                { email: { $regex: safeSearch, $options: 'i' } }
            ];
        }
        if (countryFilter) {
            const matchedTzs = Object.entries(tzToCountryMap)
                .filter(([tz, info]) => info.country.toLowerCase() === countryFilter.toLowerCase())
                .map(([tz]) => tz);
            if (matchedTzs.length > 0) {
                query.timezone = { $in: matchedTzs };
            } else {
                query.timezone = { $regex: escapeRegex(countryFilter), $options: 'i' };
            }
        }

        const [recentUsers, totalCount, platformStats] = await Promise.all([
            users
                .find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .project({
                    _id: 1,
                    name: 1,
                    email: 1,
                    gender: 1,
                    platform: 1,
                    isPremium: 1,
                    timezone: 1,
                    createdAt: 1
                })
                .toArray(),
            users.countDocuments(query),
            users.aggregate([
                { $match: query },
                {
                    $group: {
                        _id: null,
                        android: { $sum: { $cond: [{ $eq: [{ $toLower: '$platform' }, 'android'] }, 1, 0] } },
                        ios: { $sum: { $cond: [{ $eq: [{ $toLower: '$platform' }, 'ios'] }, 1, 0] } },
                        premium: { $sum: { $cond: [{ $eq: ['$isPremium', true] }, 1, 0] } },
                        premiumAndroid: { $sum: { $cond: [{ $and: [{ $eq: [{ $toLower: '$platform' }, 'android'] }, { $eq: ['$isPremium', true] }] }, 1, 0] } },
                        premiumIos: { $sum: { $cond: [{ $and: [{ $eq: [{ $toLower: '$platform' }, 'ios'] }, { $eq: ['$isPremium', true] }] }, 1, 0] } }
                    }
                }
            ]).toArray()
        ]);

        const statsObj = platformStats[0] || { android: 0, ios: 0, premium: 0, premiumAndroid: 0, premiumIos: 0 };

        // Get gameplay counts for each user
        const userIds = recentUsers.map(u => u._id);
        const gameplayCounts = await gameplays.aggregate([
            { $match: { userId: { $in: userIds } } },
            { $group: { _id: '$userId', count: { $sum: 1 } } }
        ]).toArray();

        // Create a map for quick lookup
        const countMap = new Map(gameplayCounts.map(g => [g._id.toString(), g.count]));

        // Add casesPlayed and country mapping to each user
        const usersWithCases = recentUsers.map(u => {
            const countryInfo = getCountryFromTimezone(u.timezone);
            return {
                ...u,
                country: countryInfo.country,
                flag: countryInfo.flag,
                casesPlayed: countMap.get(u._id.toString()) || 0
            };
        });

        const androidVal = statsObj.android || 0;
        const iosVal = statsObj.ios || 0;
        const otherVal = Math.max(0, totalCount - androidVal - iosVal);

        res.json({
            users: usersWithCases,
            pagination: {
                page,
                limit,
                total: totalCount,
                totalPages: Math.ceil(totalCount / limit)
            },
            stats: {
                android: androidVal,
                ios: iosVal,
                other: otherVal,
                premium: statsObj.premium || 0,
                premiumAndroid: statsObj.premiumAndroid || 0,
                premiumIos: statsObj.premiumIos || 0
            }
        });
    } catch (error) {
        console.error('Error in getRecentUsers:', error);
        res.status(500).json({ error: 'Failed to fetch recent users' });
    }
};

/**
 * GET /api/analytics/users/timezones
 * Timezone distribution of users
 */
export const getTimezoneDistribution = async (req, res) => {
    try {
        const { days: daysParam, startDate: reqStartDate, endDate: reqEndDate } = req.query;
        const rangeError = validateDateRange(reqStartDate, reqEndDate);
        if (rangeError) return res.status(400).json({ error: rangeError });

        const days = parseBoundedInteger(daysParam, null, 1, MAX_ANALYTICS_DAYS);
        if (daysParam !== undefined && days === null) {
            return res.status(400).json({ error: `days must be an integer between 1 and ${MAX_ANALYTICS_DAYS}` });
        }
        const { users } = await getCollections();

        const matchFilter = { timezone: { $ne: null } };
        let dateQuery = null;

        if (reqStartDate && reqEndDate) {
            const startDate = new Date(`${reqStartDate}T00:00:00.000+05:30`);
            const endDate = new Date(`${reqEndDate}T23:59:59.999+05:30`);
            dateQuery = { $gte: startDate, $lte: endDate };
            matchFilter.createdAt = dateQuery;
        } else if (days !== null) {
            dateQuery = { $gte: getStartDate(days) };
            matchFilter.createdAt = dateQuery;
        }

        const timezones = await users.aggregate([
            { $match: matchFilter },
            { 
                $group: { 
                    _id: '$timezone', 
                    count: { $sum: 1 },
                    premiumCount: { $sum: { $cond: [{ $eq: ['$isPremium', true] }, 1, 0] } },
                    androidCount: { $sum: { $cond: [{ $eq: [{ $toLower: '$platform' }, 'android'] }, 1, 0] } },
                    iosCount: { $sum: { $cond: [{ $eq: [{ $toLower: '$platform' }, 'ios'] }, 1, 0] } }
                } 
            },
            { $sort: { count: -1 } }
        ]).toArray();

        // Also compute totals for the filtered range
        const totalUsersInRange = dateQuery
            ? await users.countDocuments({ createdAt: dateQuery })
            : await users.countDocuments();
        const premiumUsersInRange = dateQuery
            ? await users.countDocuments({ isPremium: true, createdAt: dateQuery })
            : await users.countDocuments({ isPremium: true });

        const countries = groupTimezonesByCountry(timezones, 0);
        const conversionRate = totalUsersInRange > 0
            ? parseFloat(((premiumUsersInRange / totalUsersInRange) * 100).toFixed(1))
            : 0;

        res.json({
            countries,
            totalUsers: totalUsersInRange,
            premiumUsers: premiumUsersInRange,
            conversionRate,
            topMarket: countries[0] || null
        });
    } catch (error) {
        console.error('Error in getTimezoneDistribution:', error);
        res.status(500).json({ error: 'Failed to fetch timezone distribution' });
    }
};

/**
 * GET /api/analytics/users/:userId
 * Get detailed user information including gameplay history
 */
export const getUserDetails = async (req, res) => {
    try {
        const { userId } = req.params;
        const { users, gameplays } = await getCollections();

        // Validate ObjectId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ error: 'Invalid user ID' });
        }

        const objectId = new mongoose.Types.ObjectId(userId);

        // Fetch user details
        const user = await users.findOne({ _id: objectId });

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Fetch all gameplays for this user with case details
        const userGameplays = await gameplays
            .find({ userId: objectId })
            .sort({ startedAt: -1 })
            .toArray();

        // Calculate stats
        const totalGames = userGameplays.length;
        const completedGames = userGameplays.filter(g => g.status === 'completed').length;
        const inProgressGames = userGameplays.filter(g => g.status === 'in_progress').length;

        // Calculate total time played (in minutes)
        let totalTimeMinutes = 0;
        userGameplays.forEach(game => {
            if (game.startedAt && game.completedAt) {
                const duration = (new Date(game.completedAt) - new Date(game.startedAt)) / 1000 / 60;
                totalTimeMinutes += duration;
            }
        });

        // Format gameplays with readable time
        const formattedGameplays = userGameplays.map(game => {
            let duration = null;
            if (game.startedAt && game.completedAt) {
                const durationMs = new Date(game.completedAt) - new Date(game.startedAt);
                const minutes = Math.floor(durationMs / 1000 / 60);
                const seconds = Math.floor((durationMs / 1000) % 60);
                duration = `${minutes}m ${seconds}s`;
            }

            return {
                _id: game._id,
                caseId: game.caseId,
                status: game.status,
                startedAt: game.startedAt,
                completedAt: game.completedAt,
                duration,
                score: game.score || 0
            };
        });

        const countryInfo = getCountryFromTimezone(user.timezone);

        res.json({
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                gender: user.gender,
                platform: user.platform,
                isPremium: user.isPremium,
                hasFcmToken: Boolean(user.fcmToken),
                timezone: user.timezone,
                country: countryInfo.country,
                flag: countryInfo.flag,
                createdAt: user.createdAt
            },
            stats: {
                totalGames,
                completedGames,
                inProgressGames,
                totalTimeMinutes: Math.round(totalTimeMinutes)
            },
            gameplays: formattedGameplays
        });
    } catch (error) {
        console.error('Error in getUserDetails:', error);
        res.status(500).json({ error: 'Failed to fetch user details' });
    }
};

/**
 * Helper function to fill in missing dates in trend data
 */
function fillMissingDates(data, days) {
    const result = [];
    const dataMap = new Map(data.map(d => [d._id, d.count]));

    for (let i = days - 1; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = getDateString(date);
        result.push({
            date: dateStr,
            count: dataMap.get(dateStr) || 0
        });
    }

    return result;
}

/**
 * Helper function to fill in missing dates in gameplay trend data with unique users
 */
function fillMissingDatesWithUsers(data, days) {
    const result = [];
    const dataMap = new Map(data.map(d => [d._id, { count: d.count, uniqueUsers: d.uniqueUsers }]));

    for (let i = days - 1; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = getDateString(date);
        const dayData = dataMap.get(dateStr) || { count: 0, uniqueUsers: 0 };
        result.push({
            date: dateStr,
            count: dayData.count,
            uniqueUsers: dayData.uniqueUsers
        });
    }

    return result;
}

function fillMissingDateRange(data, startDateStr, endDateStr) {
    const result = [];
    const dataMap = new Map(data.map(d => [d._id, d.count]));
    const [sY, sM, sD] = startDateStr.split('-').map(Number);
    const [eY, eM, eD] = endDateStr.split('-').map(Number);
    const curr = new Date(Date.UTC(sY, sM - 1, sD));
    const end = new Date(Date.UTC(eY, eM - 1, eD));

    while (curr <= end) {
        const year = curr.getUTCFullYear();
        const month = String(curr.getUTCMonth() + 1).padStart(2, '0');
        const day = String(curr.getUTCDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;
        result.push({
            date: dateStr,
            count: dataMap.get(dateStr) || 0
        });
        curr.setUTCDate(curr.getUTCDate() + 1);
    }
    return result;
}

function fillMissingDateRangeWithUsers(data, startDateStr, endDateStr) {
    const result = [];
    const dataMap = new Map(data.map(d => [d._id, { count: d.count, uniqueUsers: d.uniqueUsers }]));
    const [sY, sM, sD] = startDateStr.split('-').map(Number);
    const [eY, eM, eD] = endDateStr.split('-').map(Number);
    const curr = new Date(Date.UTC(sY, sM - 1, sD));
    const end = new Date(Date.UTC(eY, eM - 1, eD));

    while (curr <= end) {
        const year = curr.getUTCFullYear();
        const month = String(curr.getUTCMonth() + 1).padStart(2, '0');
        const day = String(curr.getUTCDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;
        const dayData = dataMap.get(dateStr) || { count: 0, uniqueUsers: 0 };
        result.push({
            date: dateStr,
            count: dayData.count,
            uniqueUsers: dayData.uniqueUsers
        });
        curr.setUTCDate(curr.getUTCDate() + 1);
    }
    return result;
}

/**
 * POST /api/analytics/users/:userId/send-notification
 * Send a push notification to a specific user
 */
export const sendNotificationToUser = async (req, res) => {
    let usersCollection = null;
    let notificationUser = null;
    try {
        const { userId } = req.params;
        const { title, body, data, imageUrl } = req.body || {};

        const payloadError = validateNotificationPayload({ title, body, data, imageUrl });
        if (payloadError) return res.status(400).json({ error: payloadError });

        // Validate ObjectId
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ error: 'Invalid user ID' });
        }

        const objectId = new mongoose.Types.ObjectId(userId);
        const { users } = await getCollections();
        usersCollection = users;

        // Fetch user with FCM token
        const user = await users.findOne(
            { _id: objectId },
            { projection: { _id: 1, name: 1, email: 1, fcmToken: 1 } }
        );
        notificationUser = user;

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        if (!user.fcmToken) {
            return res.status(400).json({
                error: 'User does not have a registered device token',
                user: { id: user._id, name: user.name, email: user.email }
            });
        }

        // Send notification
        const response = await sendToToken(
            user.fcmToken,
            title,
            body,
            data || {},
            imageUrl
        );

        res.json({
            success: true,
            message: 'Notification sent successfully',
            user: {
                id: user._id,
                name: user.name,
                email: user.email
            },
            notification: {
                title,
                body,
                imageUrl: imageUrl || null
            },
            response
        });
    } catch (error) {
        console.error('Error in sendNotificationToUser:', error);

        const firebaseCode = error?.code || error?.errorInfo?.code;
        const isUnregistered = firebaseCode === 'messaging/registration-token-not-registered';

        if (isUnregistered && usersCollection && notificationUser?.fcmToken) {
            try {
                await usersCollection.updateOne(
                    { _id: notificationUser._id, fcmToken: notificationUser.fcmToken },
                    { $unset: { fcmToken: '' } }
                );
            } catch (cleanupError) {
                console.error('Failed to remove stale FCM token:', cleanupError);
            }
        }

        // Handle Firebase errors specifically
        if (firebaseCode?.startsWith('messaging/')) {
            return res.status(400).json({
                error: 'Failed to send notification',
                details: error.message,
                tokenInvalidated: isUnregistered
            });
        }

        res.status(500).json({ error: 'Failed to send notification to user' });
    }
};

/**
 * GET /api/analytics/cases
 * Get all cases with basic information (caseId, title, image)
 */
export const getCases = async (req, res) => {
    try {
        const { cases } = await getCollections();

        const allCases = await cases
            .find({})
            .project({
                'caseData.caseId': 1,
                'caseData.caseTitle': 1,
                'caseData.mainimage': 1,
                'caseData.caseCategory': 1,
                'caseData.steps': 1
            })
            .sort({ 'caseData.caseId': 1 })
            .toArray();

        // Format the response to extract nested data
        const formattedCases = allCases.map(c => ({
            _id: c._id,
            caseId: c.caseData?.caseId || 'N/A',
            title: c.caseData?.caseTitle || 'Untitled Case',
            imageUrl: c.caseData?.mainimage || null,
            category: c.caseData?.caseCategory || 'General',
            chiefComplaint: c.caseData?.steps?.[0]?.data?.chiefComplaint || 'N/A'
        }));

        res.json(formattedCases);
    } catch (error) {
        console.error('Error in getCases:', error);
        res.status(500).json({ error: 'Failed to fetch cases' });
    }
};

/**
 * GET /api/analytics/categories
 * Get all unique categories with case counts
 */
export const getCategories = async (req, res) => {
    try {
        const { cases } = await getCollections();

        const categories = await cases.aggregate([
            {
                $group: {
                    _id: '$caseData.caseCategory',
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } }
        ]).toArray();

        const formattedCategories = categories.map(cat => ({
            name: cat._id || 'General',
            count: cat.count
        }));

        res.json(formattedCategories);
    } catch (error) {
        console.error('Error in getCategories:', error);
        res.status(500).json({ error: 'Failed to fetch categories' });
    }
};

/**
 * GET /api/analytics/cases/category/:category
 * Get cases by category
 */
export const getCasesByCategory = async (req, res) => {
    try {
        const { category } = req.params;
        const { cases } = await getCollections();

        const categoryCases = await cases
            .find({ 'caseData.caseCategory': category })
            .project({
                'caseData.caseId': 1,
                'caseData.caseTitle': 1,
                'caseData.mainimage': 1,
                'caseData.caseCategory': 1,
                'caseData.steps': 1
            })
            .sort({ 'caseData.caseId': 1 })
            .toArray();

        const formattedCases = categoryCases.map(c => ({
            _id: c._id,
            caseId: c.caseData?.caseId || 'N/A',
            title: c.caseData?.caseTitle || 'Untitled Case',
            imageUrl: c.caseData?.mainimage || null,
            category: c.caseData?.caseCategory || 'General',
            chiefComplaint: c.caseData?.steps?.[0]?.data?.chiefComplaint || 'N/A'
        }));

        res.json(formattedCases);
    } catch (error) {
        console.error('Error in getCasesByCategory:', error);
        res.status(500).json({ error: 'Failed to fetch cases by category' });
    }
};

/**
 * POST /api/analytics/notifications/send-by-topic
 * Send a push notification to a specific topic
 */
export const sendNotificationByTopic = async (req, res) => {
    try {
        const { topic, title, body, imageUrl, data } = req.body || {};

        if (typeof topic !== 'string' || !/^[a-zA-Z0-9-_.~%]{1,900}$/.test(topic)) {
            return res.status(400).json({ error: 'Topic contains invalid characters or is too long' });
        }

        const payloadError = validateNotificationPayload({ title, body, data, imageUrl });
        if (payloadError) return res.status(400).json({ error: payloadError });

        const resp = await sendToTopic(topic, title, body, data || {}, imageUrl);

        res.json({
            success: true,
            message: 'Notification sent successfully to topic subscribers',
            response: resp
        });
    } catch (error) {
        console.error('Error in sendNotificationByTopic:', error);
        const firebaseCode = error?.code || error?.errorInfo?.code;
        const status = firebaseCode?.startsWith('messaging/') ? 400 : 500;
        res.status(status).json({
            error: 'Failed to send topic notification',
            details: error.message
        });
    }
};

/**
 * GET /api/analytics/gameplays/users-by-date/:date
 * Get all unique users who played on a specific date (IST)
 */
export const getActiveUsersByDate = async (req, res) => {
    try {
        const { date } = req.params; // Expected format: YYYY-MM-DD

        if (!isValidDateString(date)) {
            return res.status(400).json({ error: 'Invalid date. Use a real calendar date in YYYY-MM-DD format' });
        }
        const { users, gameplays } = await getCollections();

        // Parse the date in IST and convert to UTC range
        const [year, month, day] = date.split('-').map(Number);
        // IST midnight = UTC 18:30 previous day
        const istMidnight = new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - IST_OFFSET);
        const istEndOfDay = new Date(istMidnight.getTime() + 24 * 60 * 60 * 1000);

        // Get unique user IDs who played on this date
        const uniqueUserIds = await gameplays.distinct('userId', {
            startedAt: {
                $gte: istMidnight,
                $lt: istEndOfDay
            }
        });

        if (uniqueUserIds.length === 0) {
            return res.json({ date, users: [], count: 0 });
        }

        // Fetch user details for these users
        const activeUsers = await users.find({
            _id: { $in: uniqueUserIds }
        }).project({
            _id: 1,
            name: 1,
            email: 1,
            platform: 1,
            isPremium: 1,
            createdAt: 1
        }).toArray();

        // Get gameplay count for each user on this date
        const gameplayCounts = await gameplays.aggregate([
            {
                $match: {
                    userId: { $in: uniqueUserIds },
                    startedAt: { $gte: istMidnight, $lt: istEndOfDay }
                }
            },
            {
                $group: {
                    _id: '$userId',
                    gamesPlayed: { $sum: 1 }
                }
            }
        ]).toArray();

        const countMap = new Map(gameplayCounts.map(g => [g._id.toString(), g.gamesPlayed]));

        // Enrich users with their gameplay count for that day
        const enrichedUsers = activeUsers.map(u => ({
            ...u,
            gamesPlayedOnDate: countMap.get(u._id.toString()) || 0
        }));

        // Sort by games played descending
        enrichedUsers.sort((a, b) => b.gamesPlayedOnDate - a.gamesPlayedOnDate);

        res.json({
            date,
            users: enrichedUsers,
            count: enrichedUsers.length
        });
    } catch (error) {
        console.error('Error in getActiveUsersByDate:', error);
        res.status(500).json({ error: 'Failed to fetch active users for date' });
    }
};

/**
 * GET /api/analytics/quizzes/users-by-date/:date
 * Get all unique users who attempted quizzes on a specific date (IST)
 */
export const getActiveQuizUsersByDate = async (req, res) => {
    try {
        const { date } = req.params; // Expected format: YYYY-MM-DD

        if (!isValidDateString(date)) {
            return res.status(400).json({ error: 'Invalid date. Use a real calendar date in YYYY-MM-DD format' });
        }
        const { users, quizzattempts } = await getCollections();

        // Parse the date in IST and convert to UTC range
        const [year, month, day] = date.split('-').map(Number);
        // IST midnight = UTC 18:30 previous day
        const istMidnight = new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - IST_OFFSET);
        const istEndOfDay = new Date(istMidnight.getTime() + 24 * 60 * 60 * 1000);

        // Get unique user IDs who attempted quizzes on this date
        const uniqueUserIds = await quizzattempts.distinct('userId', {
            timestamp: {
                $gte: istMidnight,
                $lt: istEndOfDay
            }
        });

        if (uniqueUserIds.length === 0) {
            return res.json({ date, users: [], count: 0 });
        }

        // Fetch user details for these users
        const activeUsers = await users.find({
            _id: { $in: uniqueUserIds }
        }).project({
            _id: 1,
            name: 1,
            email: 1,
            platform: 1,
            isPremium: 1,
            createdAt: 1
        }).toArray();

        // Get quiz attempt count for each user on this date
        const attemptCounts = await quizzattempts.aggregate([
            {
                $match: {
                    userId: { $in: uniqueUserIds },
                    timestamp: { $gte: istMidnight, $lt: istEndOfDay }
                }
            },
            {
                $group: {
                    _id: '$userId',
                    gamesPlayed: { $sum: 1 } // Reuse field name gamesPlayed to match frontend expectation or map later
                }
            }
        ]).toArray();

        const countMap = new Map(attemptCounts.map(g => [g._id.toString(), g.gamesPlayed]));

        // Enrich users with their quiz attempt count for that day
        const enrichedUsers = activeUsers.map(u => ({
            ...u,
            gamesPlayedOnDate: countMap.get(u._id.toString()) || 0
        }));

        // Sort by attempts descending
        enrichedUsers.sort((a, b) => b.gamesPlayedOnDate - a.gamesPlayedOnDate);

        res.json({
            date,
            users: enrichedUsers,
            count: enrichedUsers.length
        });
    } catch (error) {
        console.error('Error in getActiveQuizUsersByDate:', error);
        res.status(500).json({ error: 'Failed to fetch active quiz users for date' });
    }
};

/**
 * GET /api/analytics/users/:userId/timeline
 * Get unified chronological activity timeline (BigQuery + MongoDB)
 */
export const getUserTimeline = async (req, res) => {
    try {
        const { userId } = req.params;
        const { users, gameplays, cases, quizzattempts } = await getCollections();

        let objectId;
        try {
            if (mongoose.Types.ObjectId.isValid(userId)) {
                objectId = new mongoose.Types.ObjectId(userId);
            }
        } catch { }

        // Find user
        const userQuery = objectId ? { $or: [{ _id: objectId }, { _id: userId }, { userId: userId }] } : { $or: [{ _id: userId }, { userId: userId }] };
        const user = await users.findOne(userQuery);

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const userObjId = user._id;
        const userStrId = user._id.toString();

        // 1. Fetch all gameplays for user
        const userGameplays = await gameplays
            .find({ $or: [{ userId: userObjId }, { userId: userStrId }] })
            .sort({ startedAt: -1 })
            .toArray();

        // 2. Fetch all quiz attempts
        let userQuizzes = [];
        if (quizzattempts) {
            userQuizzes = await quizzattempts
                .find({ $or: [{ userId: userObjId }, { userId: userStrId }] })
                .sort({ timestamp: -1 })
                .toArray();
        }

        // 3. Lookup case titles/chief complaints
        const caseIds = [...new Set(userGameplays.map(g => g.caseId).filter(Boolean))];
        const caseDocs = await cases.find({
            $or: [
                { caseId: { $in: caseIds } },
                { _id: { $in: caseIds.filter(id => mongoose.Types.ObjectId.isValid(id)).map(id => new mongoose.Types.ObjectId(id)) } }
            ]
        }).project({ caseId: 1, _id: 1, title: 1, chiefComplaint: 1, category: 1 }).toArray();

        const caseMap = new Map();
        caseDocs.forEach(c => {
            const label = c.title || c.chiefComplaint || 'Clinical Case';
            if (c.caseId) caseMap.set(String(c.caseId), { title: label, category: c.category });
            if (c._id) caseMap.set(String(c._id), { title: label, category: c.category });
        });

        // 4. Fetch BigQuery events
        let bigQueryEvents = [];
        try {
            bigQueryEvents = await fetchUserBigQueryEvents(userStrId, 90);
        } catch (bqErr) {
            console.warn('[Timeline] BigQuery query failed:', bqErr.message);
        }

        // 5. Merge into unified event timeline
        const timeline = [];

        // Add Account Creation Event
        timeline.push({
            id: `acc_${user._id}`,
            source: 'mongodb',
            type: 'account',
            eventName: 'user_registered',
            title: 'Joined Diagnose It',
            subtitle: `Account created via ${user.platform === 'android' ? 'Android' : (user.platform === 'ios' ? 'iOS' : 'Mobile')} (Google Sign-In)`,
            status: 'completed',
            timestamp: user.createdAt ? new Date(user.createdAt).toISOString() : new Date().toISOString(),
            metadata: {
                platform: user.platform,
                gender: user.gender,
                country: user.country || getCountryFromTimezone(user.timezone).country,
                flag: user.flag || getCountryFromTimezone(user.timezone).flag
            }
        });

        // Add MongoDB Gameplays
        userGameplays.forEach(g => {
            const caseInfo = (g.caseId && caseMap.get(String(g.caseId))) || { title: `Case #${g.caseId ? String(g.caseId).slice(0, 8) : 'Unknown'}`, category: 'General' };
            const isComplete = g.status === 'completed';

            let durationStr = null;
            let durationSeconds = null;
            if (g.startedAt && g.completedAt) {
                const ms = new Date(g.completedAt) - new Date(g.startedAt);
                if (ms > 0 && ms < 7200000) {
                    durationSeconds = Math.floor(ms / 1000);
                    const minutes = Math.floor(ms / 60000);
                    const seconds = Math.floor((ms % 60000) / 1000);
                    durationStr = `${minutes}m ${seconds}s`;
                }
            }

            timeline.push({
                id: `case_${g._id}`,
                source: 'mongodb',
                type: 'case',
                eventName: isComplete ? 'case_completed' : 'case_started',
                title: isComplete ? `Completed Case: ${caseInfo.title}` : `Started Case: ${caseInfo.title}`,
                subtitle: isComplete
                    ? `Score: ${g.score || 0}/100 • Duration: ${durationStr || 'N/A'} • Category: ${caseInfo.category || 'General'}`
                    : `In-progress / Dropped off • Category: ${caseInfo.category || 'General'}`,
                status: isComplete ? 'completed' : 'in_progress',
                timestamp: (isComplete && g.completedAt) ? new Date(g.completedAt).toISOString() : (g.startedAt ? new Date(g.startedAt).toISOString() : new Date().toISOString()),
                duration: durationStr,
                durationSeconds,
                score: g.score || 0,
                metadata: {
                    caseId: g.caseId,
                    category: caseInfo.category,
                    selections: g.selections || null,
                    points: g.points || null,
                    status: g.status
                }
            });
        });

        // Add MongoDB Quiz Attempts
        userQuizzes.forEach(q => {
            const timestamp = q.timestamp || q.createdAt || new Date().toISOString();
            timeline.push({
                id: `quiz_${q._id}`,
                source: 'mongodb',
                type: 'quiz',
                eventName: 'quiz_answer_submitted',
                title: q.isCorrect ? 'Quiz Answer: Correct' : 'Quiz Answer: Incorrect',
                subtitle: `Selected Option #${(typeof q.selectedOption === 'number' ? q.selectedOption + 1 : 'N/A')}`,
                status: q.isCorrect ? 'correct' : 'incorrect',
                timestamp: new Date(timestamp).toISOString(),
                metadata: {
                    quizId: q.quizId,
                    selectedOption: q.selectedOption,
                    isCorrect: q.isCorrect
                }
            });
        });

        // Add BigQuery Screen Views, Paywall impressions, and Micro-clicks
        bigQueryEvents.forEach(bqEvt => {
            // Avoid duplicate completed case / quiz logs if already covered by MongoDB
            if (bqEvt.eventName === 'case_completed' || bqEvt.eventName === 'case_submitted') {
                return;
            }
            if (bqEvt.eventName === 'quiz_answer_submitted' && userQuizzes.length > 0) {
                return;
            }

            // If BigQuery event has caseId, enrich title
            if (bqEvt.metadata?.caseId && caseMap.has(String(bqEvt.metadata.caseId))) {
                const cInfo = caseMap.get(String(bqEvt.metadata.caseId));
                if (bqEvt.eventName === 'case_started') {
                    bqEvt.title = `Started Case: ${cInfo.title}`;
                    bqEvt.subtitle = `Category: ${cInfo.category} • Entry: ${bqEvt.metadata.entryPoint || 'Home'}`;
                }
            }

            timeline.push(bqEvt);
        });

        // Sort entire unified timeline chronologically (newest first)
        timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

        // Deduplicate rapid identical screen views within 3 seconds
        const dedupedTimeline = [];
        timeline.forEach((evt) => {
            if (dedupedTimeline.length === 0) {
                dedupedTimeline.push(evt);
                return;
            }
            const last = dedupedTimeline[dedupedTimeline.length - 1];
            const isSameScreen = evt.type === 'screen' && last.type === 'screen' && evt.title === last.title;
            const diffSeconds = Math.abs(new Date(evt.timestamp).getTime() - new Date(last.timestamp).getTime()) / 1000;
            if (isSameScreen && diffSeconds < 3) {
                return; // Skip duplicate screen trigger
            }
            dedupedTimeline.push(evt);
        });

        // 6. Group into Sessions (events within 30 min of each other)
        const sessions = [];
        let currentSessionEvents = [];

        // Process in chronological ascending order for session grouping
        const chronological = [...dedupedTimeline].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

        chronological.forEach((evt) => {
            if (currentSessionEvents.length === 0) {
                currentSessionEvents.push(evt);
            } else {
                const prevEvt = currentSessionEvents[currentSessionEvents.length - 1];
                const diffMinutes = (new Date(evt.timestamp).getTime() - new Date(prevEvt.timestamp).getTime()) / 60000;

                if (diffMinutes <= 30 && (!evt.sessionId || !prevEvt.sessionId || evt.sessionId === prevEvt.sessionId)) {
                    currentSessionEvents.push(evt);
                } else {
                    // Close previous session
                    sessions.push(createSessionObj(currentSessionEvents, sessions.length + 1));
                    currentSessionEvents = [evt];
                }
            }
        });

        if (currentSessionEvents.length > 0) {
            sessions.push(createSessionObj(currentSessionEvents, sessions.length + 1));
        }

        // Reverse sessions to show newest first
        sessions.reverse();

        // 7. Calculate Stats
        const completedCasesCount = userGameplays.filter(g => g.status === 'completed').length;
        const totalCasesCount = userGameplays.length;
        const quizzesAttemptedCount = userQuizzes.length || timeline.filter(t => t.type === 'quiz').length;
        const correctQuizzesCount = userQuizzes.filter(q => q.isCorrect).length;
        const quizAccuracy = quizzesAttemptedCount > 0 ? `${Math.round((correctQuizzesCount / quizzesAttemptedCount) * 100)}%` : 'N/A';
        const paywallsSeenCount = timeline.filter(t => t.type === 'paywall').length;
        const totalPlaytimeMinutes = Math.round(
            userGameplays.reduce((sum, g) => {
                if (g.startedAt && g.completedAt) {
                    const diff = (new Date(g.completedAt) - new Date(g.startedAt)) / 60000;
                    return sum + (diff > 0 && diff < 120 ? diff : 0);
                }
                return sum;
            }, 0)
        );

        const countryInfo = getCountryFromTimezone(user.timezone);

        res.json({
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                gender: user.gender,
                platform: user.platform,
                isPremium: user.isPremium,
                hasFcmToken: Boolean(user.fcmToken),
                timezone: user.timezone,
                country: user.country || countryInfo.country,
                flag: user.flag || countryInfo.flag,
                createdAt: user.createdAt
            },
            stats: {
                totalActivities: dedupedTimeline.length,
                totalSessions: sessions.length,
                casesPlayed: totalCasesCount,
                casesCompleted: completedCasesCount,
                quizzesAttempted: quizzesAttemptedCount,
                quizAccuracy,
                paywallsSeen: paywallsSeenCount,
                totalPlaytimeMinutes
            },
            sessions,
            timeline: dedupedTimeline
        });
    } catch (error) {
        console.error('Error in getUserTimeline:', error);
        res.status(500).json({ error: 'Failed to fetch user timeline' });
    }
};

function createSessionObj(events, sessionIndex) {
    const startTime = events[0].timestamp;
    const endTime = events[events.length - 1].timestamp;
    const durationMs = new Date(endTime).getTime() - new Date(startTime).getTime();
    const durationMinutes = Math.max(1, Math.round(durationMs / 60000));

    return {
        sessionNumber: sessionIndex,
        sessionId: events[0].sessionId || `sess_${sessionIndex}`,
        startTime,
        endTime,
        durationMinutes,
        durationFormatted: durationMinutes < 60 ? `${durationMinutes}m` : `${Math.floor(durationMinutes / 60)}h ${durationMinutes % 60}m`,
        totalEvents: events.length,
        events: [...events].reverse() // newest event first inside session
    };
}

// ---- User joins grouped by week / month / year ----
const JOIN_GRANULARITIES = ['week', 'month', 'year'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parseDay = (ds) => new Date(`${ds}T00:00:00Z`);
const formatDay = (d) => d.toISOString().split('T')[0];
const addDays = (ds, n) => {
    const d = parseDay(ds);
    d.setUTCDate(d.getUTCDate() + n);
    return formatDay(d);
};

// Same format as MongoDB's '%G-W%V' (ISO week, Monday start)
const isoWeekKey = (ds) => {
    const d = parseDay(ds);
    const dayNum = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - dayNum + 3); // Thursday of this week
    const year = d.getUTCFullYear();
    const firstThursday = new Date(Date.UTC(year, 0, 4));
    firstThursday.setUTCDate(firstThursday.getUTCDate() - ((firstThursday.getUTCDay() + 6) % 7) + 3);
    const week = 1 + Math.round((d - firstThursday) / (7 * 864e5));
    return `${year}-W${String(week).padStart(2, '0')}`;
};

const bucketKey = (ds, granularity) => {
    if (granularity === 'week') return isoWeekKey(ds);
    if (granularity === 'month') return ds.slice(0, 7);
    return ds.slice(0, 4);
};

const bucketLabel = (startDs, granularity) => {
    const [y, m, d] = startDs.split('-').map(Number);
    if (granularity === 'week') return `${MONTH_NAMES[m - 1]} ${d}, ${y}`;
    if (granularity === 'month') return `${MONTH_NAMES[m - 1]} ${y}`;
    return String(y);
};

/**
 * GET /api/analytics/users/joins?granularity=week|month|year[&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD]
 * User joins grouped into weekly, monthly or yearly buckets (IST).
 * Without a date range: week = last 12 weeks, month = last 12 months, year = all time.
 */
export const getUserJoinsByPeriod = async (req, res) => {
    try {
        const { granularity, startDate: reqStartDate, endDate: reqEndDate } = req.query;
        if (!JOIN_GRANULARITIES.includes(granularity)) {
            return res.status(400).json({ error: `granularity must be one of: ${JOIN_GRANULARITIES.join(', ')}` });
        }
        const rangeError = validateDateRange(reqStartDate, reqEndDate);
        if (rangeError) return res.status(400).json({ error: rangeError });

        const { users } = await getCollections();
        const today = getDateString(new Date());
        let startDs, endDs;

        if (reqStartDate && reqEndDate) {
            startDs = reqStartDate;
            endDs = reqEndDate > today ? today : reqEndDate;
            if (startDs > endDs) startDs = endDs;
        } else {
            endDs = today;
            if (granularity === 'week') {
                const dayNum = (parseDay(today).getUTCDay() + 6) % 7;
                startDs = addDays(today, -dayNum - 7 * 11);
            } else if (granularity === 'month') {
                const d = parseDay(`${today.slice(0, 7)}-01`);
                d.setUTCMonth(d.getUTCMonth() - 11);
                startDs = formatDay(d);
            } else {
                const first = await users.find({ createdAt: { $type: 'date' } }, { projection: { createdAt: 1 } })
                    .sort({ createdAt: 1 }).limit(1).toArray();
                startDs = first[0]?.createdAt ? getDateString(first[0].createdAt) : today;
            }
        }

        const format = granularity === 'week' ? '%G-W%V' : granularity === 'month' ? '%Y-%m' : '%Y';
        const rows = await users.aggregate([
            {
                $match: {
                    createdAt: {
                        $gte: new Date(`${startDs}T00:00:00.000+05:30`),
                        $lte: new Date(`${endDs}T23:59:59.999+05:30`)
                    }
                }
            },
            {
                $group: {
                    _id: { $dateToString: { format, date: '$createdAt', timezone: '+05:30' } },
                    count: { $sum: 1 }
                }
            }
        ]).toArray();
        const counts = new Map(rows.map(r => [r._id, r.count]));

        // Build every bucket in the range (including empty ones), clipped to the range
        const buckets = [];
        let current = null;
        for (let ds = startDs; ds <= endDs; ds = addDays(ds, 1)) {
            const key = bucketKey(ds, granularity);
            if (!current || current.key !== key) {
                current = { key, start: ds, end: ds, days: 0 };
                buckets.push(current);
            }
            current.end = ds;
            current.days += 1;
        }

        const fullLength = (b) => {
            if (granularity === 'week') return 7;
            const [y, m] = b.start.split('-').map(Number);
            if (granularity === 'month') return new Date(Date.UTC(y, m, 0)).getUTCDate();
            return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
        };

        res.json({
            granularity,
            startDate: startDs,
            endDate: endDs,
            data: buckets.map(b => ({
                key: b.key,
                label: bucketLabel(b.start, granularity),
                start: b.start,
                end: b.end,
                count: counts.get(b.key) || 0,
                partial: b.days < fullLength(b)
            }))
        });
    } catch (error) {
        console.error('Error in getUserJoinsByPeriod:', error);
        res.status(500).json({ error: 'Failed to fetch user joins' });
    }
};
