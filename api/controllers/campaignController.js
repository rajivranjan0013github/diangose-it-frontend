import mongoose from 'mongoose';
import connectDB from '../db/connect.js';
import { sendToTokens } from '../utils/Notification.js';
import { getCountryFromTimezone, tzToCountryMap } from '../../shared/countryMapper.js';

const MAX_PAGE_SIZE = 100;
const MAX_CAMPAIGN_RECIPIENTS = 5000;
const IST_OFFSET = 5.5 * 60 * 60 * 1000;

const getCollections = async () => {
    const connection = await connectDB();
    const db = connection.connection?.db || mongoose.connection?.db;
    if (!db) throw new Error('Database connection not established');
    return {
        users: db.collection('users'),
    };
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

const parseOptionalInteger = (value, name, max = 100000) => {
    if (value === undefined || value === null || value === '') return { value: null };
    if (!/^\d+$/.test(String(value))) return { error: `${name} must be a non-negative integer` };
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > max) {
        return { error: `${name} must be between 0 and ${max}` };
    }
    return { value: parsed };
};

const parseCampaignFilters = (source = {}) => {
    const startDate = source.startDate || '';
    const endDate = source.endDate || '';
    const premium = source.premium === undefined || source.premium === '' ? 'all' : String(source.premium);
    const search = source.search === undefined ? '' : source.search;
    const rawCountries = source.countries ?? source.country ?? [];
    const countries = rawCountries === '' ? [] : (Array.isArray(rawCountries) ? rawCountries : [rawCountries]);

    if (typeof startDate !== 'string' || typeof endDate !== 'string') {
        return { error: 'Date filters must be strings' };
    }
    if (Boolean(startDate) !== Boolean(endDate)) {
        return { error: 'Both start date and end date are required when filtering by date' };
    }
    if (startDate && (!isValidDateString(startDate) || !isValidDateString(endDate))) {
        return { error: 'Dates must be real calendar dates in YYYY-MM-DD format' };
    }
    if (startDate && startDate > endDate) {
        return { error: 'Start date must be on or before end date' };
    }
    const today = new Date(Date.now() + IST_OFFSET).toISOString().split('T')[0];
    if (endDate && endDate > today) {
        return { error: 'Future dates cannot be selected' };
    }
    if (!['all', 'true', 'false'].includes(premium)) {
        return { error: 'Premium filter must be all, true, or false' };
    }
    if (typeof search !== 'string' || search.length > 100) {
        return { error: 'Search must be a string of at most 100 characters' };
    }
    if (countries.length > 50 || countries.some(country => typeof country !== 'string' || !country.trim() || country.length > 100)) {
        return { error: 'Select at most 50 valid countries' };
    }

    const minResult = parseOptionalInteger(source.minCases, 'Minimum cases');
    if (minResult.error) return minResult;
    const maxResult = parseOptionalInteger(source.maxCases, 'Maximum cases');
    if (maxResult.error) return maxResult;
    if (minResult.value !== null && maxResult.value !== null && minResult.value > maxResult.value) {
        return { error: 'Minimum cases cannot exceed maximum cases' };
    }

    return {
        filters: {
            startDate,
            endDate,
            premium,
            minCases: minResult.value,
            maxCases: maxResult.value,
            search: search.trim(),
            countries: [...new Set(countries.map(country => country.trim()))],
        },
    };
};

const buildFilteredUserStages = (filters) => {
    const userMatch = {};

    if (filters.startDate) {
        userMatch.createdAt = {
            $gte: new Date(`${filters.startDate}T00:00:00.000+05:30`),
            $lte: new Date(`${filters.endDate}T23:59:59.999+05:30`),
        };
    }
    if (filters.premium === 'true') userMatch.isPremium = true;
    if (filters.premium === 'false') userMatch.isPremium = { $ne: true };
    if (filters.search) {
        const safeSearch = escapeRegex(filters.search);
        userMatch.$or = [
            { name: { $regex: safeSearch, $options: 'i' } },
            { email: { $regex: safeSearch, $options: 'i' } },
        ];
    }
    if (filters.countries.length > 0) {
        const selectedCountries = new Set(filters.countries.map(country => country.toLowerCase()));
        const mappedTimezones = Object.entries(tzToCountryMap)
            .filter(([, info]) => selectedCountries.has(info.country.toLowerCase()))
            .map(([timezone]) => timezone);
        const mappedCountries = new Set(
            Object.values(tzToCountryMap)
                .filter(info => selectedCountries.has(info.country.toLowerCase()))
                .map(info => info.country.toLowerCase())
        );
        const countryConditions = [];
        if (mappedTimezones.length > 0) countryConditions.push({ timezone: { $in: mappedTimezones } });
        if (selectedCountries.has('utc / global')) countryConditions.push({ timezone: { $in: ['UTC', null] } });

        for (const country of filters.countries) {
            if (mappedCountries.has(country.toLowerCase()) || country.toLowerCase() === 'utc / global') continue;
            const citySuffix = escapeRegex(country.replace(/ /g, '_'));
            countryConditions.push({ timezone: { $regex: `(^|/)${citySuffix}$`, $options: 'i' } });
        }
        userMatch.$and = [{ $or: countryConditions }];
    }

    const caseMatch = {};
    if (filters.minCases !== null) caseMatch.$gte = filters.minCases;
    if (filters.maxCases !== null) caseMatch.$lte = filters.maxCases;

    const stages = [
        { $match: userMatch },
        {
            $lookup: {
                from: 'gameplays',
                let: { userId: '$_id' },
                pipeline: [
                    { $match: { $expr: { $eq: ['$userId', '$$userId'] } } },
                    { $count: 'count' },
                ],
                as: 'gameplayStats',
            },
        },
        {
            $set: {
                casesPlayed: { $ifNull: [{ $arrayElemAt: ['$gameplayStats.count', 0] }, 0] },
            },
        },
        { $unset: 'gameplayStats' },
    ];

    if (Object.keys(caseMatch).length > 0) stages.push({ $match: { casesPlayed: caseMatch } });
    return stages;
};

const hasTokenExpression = {
    $and: [
        { $eq: [{ $type: '$fcmToken' }, 'string'] },
        { $ne: ['$fcmToken', ''] },
    ],
};

const validateNotification = ({ title, body, data, imageUrl }) => {
    if (typeof title !== 'string' || !title.trim() || title.length > 200) {
        return 'Title is required and must be at most 200 characters';
    }
    if (typeof body !== 'string' || !body.trim() || body.length > 4000) {
        return 'Body is required and must be at most 4000 characters';
    }
    if (data !== undefined) {
        const isObject = data !== null && typeof data === 'object' && !Array.isArray(data);
        if (!isObject || Object.values(data).some(value => typeof value !== 'string')) {
            return 'Notification data must be an object containing only string values';
        }
    }
    if (imageUrl) {
        try {
            const parsed = new URL(imageUrl);
            if (!['http:', 'https:'].includes(parsed.protocol)) return 'Image URL must use HTTP or HTTPS';
        } catch {
            return 'Image URL must be valid';
        }
    }
    return null;
};

export const getCampaignUsers = async (req, res) => {
    try {
        const parsed = parseCampaignFilters(req.query);
        if (parsed.error) return res.status(400).json({ error: parsed.error });

        const pageResult = parseOptionalInteger(req.query.page ?? '1', 'Page', 1000000);
        const limitResult = parseOptionalInteger(req.query.limit ?? '20', 'Limit', MAX_PAGE_SIZE);
        if (pageResult.error || limitResult.error || pageResult.value < 1 || limitResult.value < 1) {
            return res.status(400).json({ error: `Page must be positive and limit must be between 1 and ${MAX_PAGE_SIZE}` });
        }

        const page = pageResult.value;
        const limit = limitResult.value;
        const { users } = await getCollections();
        const [result] = await users.aggregate([
            ...buildFilteredUserStages(parsed.filters),
            {
                $facet: {
                    users: [
                        { $sort: { createdAt: -1 } },
                        { $skip: (page - 1) * limit },
                        { $limit: limit },
                        {
                            $project: {
                                _id: 1,
                                name: 1,
                                email: 1,
                                platform: 1,
                                isPremium: 1,
                                createdAt: 1,
                                timezone: 1,
                                casesPlayed: 1,
                                hasFcmToken: hasTokenExpression,
                            },
                        },
                    ],
                    summary: [
                        {
                            $group: {
                                _id: null,
                                total: { $sum: 1 },
                                withToken: { $sum: { $cond: [hasTokenExpression, 1, 0] } },
                            },
                        },
                    ],
                },
            },
        ]).toArray();

        const summary = result?.summary?.[0] || { total: 0, withToken: 0 };
        const campaignUsers = (result?.users || []).map(user => {
            const country = getCountryFromTimezone(user.timezone);
            return { ...user, country: country.country, flag: country.flag };
        });

        res.json({
            users: campaignUsers,
            summary: { total: summary.total, withToken: summary.withToken },
            pagination: {
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(summary.total / limit)),
            },
            filters: parsed.filters,
        });
    } catch (error) {
        console.error('Error in getCampaignUsers:', error);
        res.status(500).json({ error: 'Failed to fetch filtered users' });
    }
};

export const sendCampaignNotification = async (req, res) => {
    try {
        const { filters: rawFilters = {}, title, body, data, imageUrl } = req.body || {};
        const parsed = parseCampaignFilters(rawFilters);
        if (parsed.error) return res.status(400).json({ error: parsed.error });

        const notificationError = validateNotification({ title, body, data, imageUrl });
        if (notificationError) return res.status(400).json({ error: notificationError });

        const { users } = await getCollections();
        const [result] = await users.aggregate([
            ...buildFilteredUserStages(parsed.filters),
            {
                $facet: {
                    recipients: [
                        { $match: { fcmToken: { $type: 'string', $ne: '' } } },
                        { $limit: MAX_CAMPAIGN_RECIPIENTS + 1 },
                        { $project: { _id: 1, fcmToken: 1 } },
                    ],
                    summary: [
                        {
                            $group: {
                                _id: null,
                                total: { $sum: 1 },
                                withToken: { $sum: { $cond: [hasTokenExpression, 1, 0] } },
                            },
                        },
                    ],
                },
            },
        ]).toArray();

        const summary = result?.summary?.[0] || { total: 0, withToken: 0 };
        const recipients = result?.recipients || [];

        if (summary.withToken > MAX_CAMPAIGN_RECIPIENTS) {
            return res.status(400).json({
                error: `Campaign has ${summary.withToken} eligible recipients; narrow the filters below ${MAX_CAMPAIGN_RECIPIENTS}`,
            });
        }
        if (recipients.length === 0) {
            return res.status(400).json({ error: 'No matching users have an FCM token' });
        }

        let successCount = 0;
        let failureCount = 0;
        const invalidTokens = [];

        for (let index = 0; index < recipients.length; index += 500) {
            const tokens = recipients.slice(index, index + 500).map(recipient => recipient.fcmToken);
            const batch = await sendToTokens(tokens, title.trim(), body.trim(), data || {}, imageUrl || undefined);
            successCount += batch.successCount;
            failureCount += batch.failureCount;
            invalidTokens.push(...batch.invalidTokens);
        }

        if (invalidTokens.length > 0) {
            await users.updateMany(
                { fcmToken: { $in: invalidTokens } },
                { $unset: { fcmToken: '' } }
            );
        }

        res.json({
            success: true,
            matchedUsers: summary.total,
            attempted: recipients.length,
            successCount,
            failureCount,
            invalidTokensRemoved: invalidTokens.length,
        });
    } catch (error) {
        console.error('Error in sendCampaignNotification:', error);
        const firebaseCode = error?.code || error?.errorInfo?.code;
        res.status(firebaseCode?.startsWith('messaging/') ? 400 : 500).json({
            error: 'Failed to send campaign notification',
            details: error.message,
        });
    }
};
