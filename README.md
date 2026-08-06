# Diagnose It Analytics Dashboard

React/Vite frontend with an Express API deployed through Vercel serverless functions.

## Local Development

Install dependencies:

```bash
npm install
```

Run the full app locally with Vercel routing:

```bash
npm run dev:vercel
```

This is the recommended local command because it matches the deployed route shape:

```txt
/api/analytics/... -> api/index.js
```

The Vercel CLI will print the local URL, usually:

```txt
http://localhost:3000
```

You can test the backend directly:

```bash
curl http://localhost:3000/api/analytics/summary \
  -H "X-Admin-Password: your_admin_password"
```

Frontend-only development is still available:

```bash
npm run dev:frontend
```

Use frontend-only mode when you do not need the local API.

Run the same type check enforced by production builds:

```bash
npm run typecheck
```

## Environment Variables

Create a local `.env` file with:

```env
MONGODB_URI=your_mongodb_connection_string
ADMIN_PASSWORD=your_admin_password
FIREBASE_SERVICE_ACCOUNT=your_firebase_service_account_json
```

Add the same production values in the Vercel project dashboard before deploying.

## Deployment

Deploy to production:

```bash
npm run deploy
```

Vercel builds the Vite frontend and routes `/api/*` requests to the Express app exported from `api/index.js`.
