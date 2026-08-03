import mongoose from 'mongoose';
import dns from 'node:dns/promises';

let cachedConnection = null;
let cachedConnectionPromise = null;

const READY_STATE_LABELS = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
};

const getMongoUriInfo = (uri) => {
    if (!uri) {
        return {
            exists: false,
            protocol: null,
            host: null,
            database: null,
            hasCredentials: false,
        };
    }

    try {
        const parsed = new URL(uri);
        return {
            exists: true,
            protocol: parsed.protocol.replace(':', ''),
            host: parsed.hostname,
            database: parsed.pathname.replace('/', '') || '(none)',
            hasCredentials: Boolean(parsed.username || parsed.password),
        };
    } catch (error) {
        return {
            exists: true,
            protocol: '(invalid URI)',
            host: '(invalid URI)',
            database: '(unknown)',
            hasCredentials: false,
        };
    }
};

const logSrvRecords = async (host) => {
    if (!host) return;

    const srvHost = `_mongodb._tcp.${host}`;

    try {
        const records = await dns.resolveSrv(srvHost);
        console.log('[MongoDB] SRV lookup succeeded:', {
            srvHost,
            records: records.map((record) => ({
                name: record.name,
                port: record.port,
                priority: record.priority,
                weight: record.weight,
            })),
        });
    } catch (error) {
        console.error('[MongoDB] SRV lookup failed:', {
            srvHost,
            code: error.code,
            message: error.message,
        });
    }
};

mongoose.connection.on('connected', () => {
    console.log('[MongoDB] Mongoose connected');
});

mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Mongoose disconnected');
    cachedConnection = null;
});

mongoose.connection.on('error', (error) => {
    console.error('[MongoDB] Mongoose connection event error:', {
        name: error.name,
        code: error.code,
        message: error.message,
    });
});

const connectDB = async () => {
    if (cachedConnection && mongoose.connection.readyState === 1) {
        console.log('[MongoDB] Using cached connection');
        return cachedConnection;
    }

    if (cachedConnectionPromise) {
        console.log('[MongoDB] Waiting for existing connection attempt');
        return cachedConnectionPromise;
    }

    const uri = process.env.MONGODB_URI;
    const uriInfo = getMongoUriInfo(uri);
    const readyState = mongoose.connection.readyState;
    const startedAt = Date.now();

    console.log('[MongoDB] Connection attempt starting:', {
        uri: uriInfo,
        readyState: READY_STATE_LABELS[readyState] || readyState,
        nodeEnv: process.env.NODE_ENV || '(not set)',
    });

    if (!uri) {
        throw new Error('MONGODB_URI is not set');
    }

    if (uriInfo.protocol === 'mongodb+srv') {
        await logSrvRecords(uriInfo.host);
    }

    try {
        cachedConnectionPromise = mongoose.connect(uri, {
            serverSelectionTimeoutMS: 10000,
        });

        const conn = await cachedConnectionPromise;
        cachedConnection = conn;

        console.log('[MongoDB] Connection attempt succeeded:', {
            host: conn.connection.host,
            name: conn.connection.name,
            readyState: READY_STATE_LABELS[conn.connection.readyState] || conn.connection.readyState,
            elapsedMs: Date.now() - startedAt,
        });

        return conn;
    } catch (error) {
        console.error('[MongoDB] Connection attempt failed:', {
            name: error.name,
            code: error.code,
            reason: error.reason?.message,
            message: error.message,
            elapsedMs: Date.now() - startedAt,
        });
        throw error;
    } finally {
        cachedConnectionPromise = null;
    }
};

export default connectDB;
