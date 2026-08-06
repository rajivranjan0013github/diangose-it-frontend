import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { timingSafeEqual } from 'node:crypto';
import connectDB from './db/connect.js';
import analyticsRoutes from './routes/analytics.js';
import { createRateLimit } from './middleware/rateLimit.js';

const app = express();
app.set('trust proxy', 1);

// Middleware
app.use(cors({
    origin: process.env.FRONTEND_URL || '*',
    credentials: true
}));
app.use(express.json());

// Liveness must not depend on authentication or MongoDB availability.
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

const apiRateLimit = createRateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
});

app.use('/api', apiRateLimit);

// Authenticate before performing database work. Missing configuration fails closed.
app.use('/api', (req, res, next) => {
    const adminPassword = process.env.ADMIN_PASSWORD;
    const providedPassword = req.headers['x-admin-password'];

    if (!adminPassword) {
        console.error('ADMIN_PASSWORD is not configured');
        return res.status(503).json({ error: 'Server authentication is not configured' });
    }

    if (typeof providedPassword !== 'string') {
        return res.status(401).json({ error: 'Unauthorized: Invalid admin password' });
    }

    const expected = Buffer.from(adminPassword);
    const provided = Buffer.from(providedPassword);
    const matches = expected.length === provided.length && timingSafeEqual(expected, provided);

    if (!matches) {
        return res.status(401).json({ error: 'Unauthorized: Invalid admin password' });
    }

    next();
});

// Ensure DB is connected only after authentication succeeds.
app.use('/api', async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (error) {
        console.error('DB connection middleware error:', error);
        res.status(500).json({ error: 'Database connection failed' });
    }
});

// Routes
app.use('/api/analytics', analyticsRoutes);

if (!process.env.VERCEL) {
    const PORT = process.env.PORT || 5050;
    app.listen(PORT, () => {
        console.log(`Server listening on http://localhost:${PORT}`);
    });
}

export default app;
