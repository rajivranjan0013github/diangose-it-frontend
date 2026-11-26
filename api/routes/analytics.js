import express from 'express';
import {
    getSummary,
    getUserTrend,
    getUserJoinsByPeriod,
    getGameplayTrend,
    getRecentUsers,
    getTimezoneDistribution,
    getUserDetails,
    getUserTimeline,
    sendNotificationToUser,
    sendNotificationByTopic,
    getCases,
    getCategories,
    getCasesByCategory,
    getActiveUsersByDate,
    getActiveQuizUsersByDate
} from '../controllers/analyticsController.js';
import { createRateLimit } from '../middleware/rateLimit.js';
import { getCampaignUsers, sendCampaignNotification } from '../controllers/campaignController.js';

const router = express.Router();
const notificationRateLimit = createRateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: 'Too many notification requests. Please try again later.',
});
const campaignRateLimit = createRateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: 'Too many campaign sends. Please try again later.',
});

// Main dashboard summary - all data in one call
router.get('/summary', getSummary);

// User join trend over time
router.get('/users/trend', getUserTrend);

// User joins grouped by week / month / year
router.get('/users/joins', getUserJoinsByPeriod);

// Gameplay activity trend
router.get('/gameplays/trend', getGameplayTrend);

// Get active users by date (for clicking on chart bars)
router.get('/gameplays/users-by-date/:date', getActiveUsersByDate);

// Get active quiz users by date
router.get('/quizzes/users-by-date/:date', getActiveQuizUsersByDate);

// Recent user registrations
router.get('/users/recent', getRecentUsers);

// Timezone distribution
router.get('/users/timezones', getTimezoneDistribution);

// Send a push notification to a specific user
router.post('/users/:userId/send-notification', notificationRateLimit, sendNotificationToUser);

// Send a push notification to topic subscribers
router.post('/notifications/send-by-topic', notificationRateLimit, sendNotificationByTopic);

// Preview users matching notification campaign filters
router.get('/campaigns/users', getCampaignUsers);

// Send a notification to all token-bearing users matching campaign filters
router.post('/campaigns/send-notification', campaignRateLimit, sendCampaignNotification);

// Get specific user details with gameplay history
router.get('/users/:userId', getUserDetails);

// Get complete chronological user activity timeline (Hybrid BigQuery + MongoDB)
router.get('/users/:userId/timeline', getUserTimeline);

// Get all cases
router.get('/cases', getCases);

// Get all categories
router.get('/categories', getCategories);

// Get cases by category
router.get('/cases/category/:category', getCasesByCategory);

export default router;
