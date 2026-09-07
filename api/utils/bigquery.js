import 'dotenv/config';
import { BigQuery } from '@google-cloud/bigquery';

let bigQueryClient = null;
let bigQueryInitError = null;
let lastBigQueryErrorTime = 0;
const BIGQUERY_ERROR_COOLDOWN_MS = 60 * 1000; // 1 minute cooldown on permission failure

function getCredentials() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      let raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
        raw = raw.slice(1, -1);
      }
      const sa = JSON.parse(raw);
      if (sa.private_key) {
        sa.private_key = sa.private_key.replace(/\\n/g, '\n');
      }
      return sa;
    } catch (err) {
      console.warn('[BigQuery] Error parsing FIREBASE_SERVICE_ACCOUNT:', err.message);
    }
  }
  return null;
}

function getBigQueryClient() {
  if (bigQueryClient) return bigQueryClient;
  if (bigQueryInitError) return null;

  // Don't retry if in cooldown
  if (Date.now() - lastBigQueryErrorTime < BIGQUERY_ERROR_COOLDOWN_MS) {
    return null;
  }

  try {
    const creds = getCredentials();
    if (!creds) {
      bigQueryInitError = new Error('No service account credentials found for BigQuery');
      return null;
    }

    bigQueryClient = new BigQuery({
      projectId: creds.project_id || 'guess-the-disease-466023',
      credentials: creds,
      autoRetry: false,
      maxRetries: 0,
    });
    return bigQueryClient;
  } catch (error) {
    bigQueryInitError = error;
    lastBigQueryErrorTime = Date.now();
    console.warn('[BigQuery] Failed to initialize BigQuery client:', error.message);
    return null;
  }
}

/**
 * Fetch chronological user event stream from BigQuery
 * @param {string} userId - The user's MongoDB ObjectId or identifier string
 * @param {number} [days=90] - Number of days of historical events to fetch
 * @returns {Promise<Array>} List of formatted events with dwell time
 */
export async function fetchUserBigQueryEvents(userId, days = 90) {
  if (!userId) return [];

  const bq = getBigQueryClient();
  if (!bq) {
    return [];
  }

  const projectId = 'guess-the-disease-466023';
  const datasetId = process.env.BIGQUERY_DATASET_ID || 'analytics_507801289';

  const query = `
    WITH raw_events AS (
      SELECT
        TIMESTAMP_MICROS(event_timestamp) AS event_time,
        event_name,
        user_id,
        user_pseudo_id,
        (SELECT value.int_value FROM UNNEST(event_params) WHERE key = 'ga_session_id') AS session_id,
        COALESCE(
          (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'screen_name'),
          (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'firebase_screen')
        ) AS screen_name,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'case_id') AS case_id,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'daily_challenge_id') AS daily_challenge_id,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'category_id') AS category_id,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'department_id') AS department_id,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'quiz_id') AS quiz_id,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'source_type') AS source_type,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'entry_point') AS entry_point,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'trigger') AS trigger_reason,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'surface') AS surface,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'package_id') AS package_id,
        (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'product_id') AS product_id,
        (SELECT value.int_value FROM UNNEST(event_params) WHERE key = 'selected_count') AS selected_count,
        (SELECT value.int_value FROM UNNEST(event_params) WHERE key = 'seconds_remaining') AS seconds_remaining,
        COALESCE(
          (SELECT value.int_value = 1 FROM UNNEST(event_params) WHERE key = 'is_correct'),
          (SELECT value.string_value = 'true' FROM UNNEST(event_params) WHERE key = 'is_correct')
        ) AS is_correct,
        COALESCE(
          (SELECT value.int_value = 1 FROM UNNEST(event_params) WHERE key = 'is_premium'),
          (SELECT value.string_value = 'true' FROM UNNEST(event_params) WHERE key = 'is_premium')
        ) AS is_premium,
        device.operating_system AS os,
        device.mobile_model_name AS device_model,
        geo.country AS country,
        geo.city AS city
      FROM
        \`${projectId}.${datasetId}.events_*\`
      WHERE
        user_id = @userId
        AND _TABLE_SUFFIX >= FORMAT_DATE('%Y%m%d', DATE_SUB(CURRENT_DATE(), INTERVAL @days DAY))
        AND event_name != 'user_engagement'
        AND NOT (
          event_name = 'screen_view'
          AND (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'screen_name') IS NULL
          AND (SELECT value.string_value FROM UNNEST(event_params) WHERE key = 'firebase_screen') IS NULL
        )
    ),
    with_dwell_time AS (
      SELECT
        *,
        TIMESTAMP_DIFF(
          LEAD(event_time) OVER (PARTITION BY session_id ORDER BY event_time),
          event_time,
          SECOND
        ) AS time_spent_seconds
      FROM
        raw_events
    )
    SELECT
      *
    FROM
      with_dwell_time
    ORDER BY
      event_time ASC;
  `;

  try {
    const queryPromise = bq.query({
      query,
      params: {
        userId: String(userId),
        days: Number(days) || 90,
      },
    });

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('BigQuery query timed out after 7000ms')), 7000)
    );

    const [rows] = await Promise.race([queryPromise, timeoutPromise]);

    return (rows || []).map((row, index) => {
      const timestamp = row.event_time?.value || row.event_time || new Date().toISOString();
      const timeSpent = typeof row.time_spent_seconds === 'number' && row.time_spent_seconds >= 0 && row.time_spent_seconds < 7200
        ? row.time_spent_seconds
        : null;

      let type = 'action';
      let title = row.event_name;
      let subtitle = '';
      let status = 'viewed';

      if (row.event_name === 'screen_view') {
        type = 'screen';
        title = `Viewed Screen: ${row.screen_name || 'Home'}`;
        subtitle = timeSpent ? `Time spent: ${formatDurationSeconds(timeSpent)}` : 'Screen transition';
        status = 'viewed';
      } else if (row.event_name.startsWith('case_') || row.event_name.startsWith('tests_') || row.event_name.startsWith('diagnosis_') || row.event_name.startsWith('treatment_') || row.event_name === 'free_case_limit_reached') {
        type = 'case';
        if (row.event_name === 'case_started') {
          title = 'Started Clinical Case';
          subtitle = `Entry: ${row.entry_point || 'home'}`;
          status = 'in_progress';
        } else if (row.event_name === 'tests_selection_changed') {
          title = 'Ordered Diagnostic Tests';
          subtitle = row.selected_count !== null ? `${row.selected_count} tests selected` : 'Changed selection';
          status = 'in_progress';
        } else if (row.event_name === 'tests_submitted') {
          title = 'Submitted Lab Tests';
          subtitle = row.selected_count !== null ? `Submitted with ${row.selected_count} tests` : 'Proceeded to Diagnosis';
          status = 'in_progress';
        } else if (row.event_name === 'diagnosis_selection_changed' || row.event_name === 'diagnosis_submitted') {
          title = 'Selected Diagnosis';
          subtitle = 'Submitted clinical diagnosis';
          status = 'in_progress';
        } else if (row.event_name === 'treatment_selection_changed') {
          title = 'Selected Treatments';
          subtitle = row.selected_count !== null ? `${row.selected_count} treatments chosen` : 'Updated treatment plan';
          status = 'in_progress';
        } else if (row.event_name === 'case_submitted') {
          title = 'Submitted Case for Evaluation';
          subtitle = 'Awaiting scoring';
          status = 'in_progress';
        } else if (row.event_name === 'case_completed') {
          title = 'Completed Case Successfully';
          subtitle = 'Earned points and evaluated';
          status = 'completed';
        } else if (row.event_name === 'case_submit_failed') {
          title = 'Case Submission Failed';
          subtitle = 'Encountered error or free limit';
          status = 'cancelled';
        } else if (row.event_name === 'case_insights_viewed') {
          title = 'Read Clinical Pearls & Insights';
          subtitle = 'Reviewed completed case guidelines';
          status = 'viewed';
        } else if (row.event_name === 'free_case_limit_reached') {
          title = 'Hit Free Case Limit';
          subtitle = 'Prompted with subscription paywall';
          status = 'cancelled';
        }
      } else if (row.event_name.startsWith('quiz_')) {
        type = 'quiz';
        if (row.event_name === 'quiz_started') {
          title = 'Started Quiz Round';
          subtitle = `Category: ${row.category_id || 'All'}`;
          status = 'in_progress';
        } else if (row.event_name === 'quiz_answer_submitted') {
          title = row.is_correct ? 'Quiz Answer: Correct' : 'Quiz Answer: Incorrect';
          subtitle = row.is_correct ? 'Answered correctly' : 'Selected wrong answer';
          status = row.is_correct ? 'correct' : 'incorrect';
        } else if (row.event_name === 'quiz_answer_submit_failed') {
          title = 'Quiz Submit Network Failed';
          subtitle = 'Failed to submit quiz attempt';
          status = 'cancelled';
        }
      } else if (row.event_name.includes('purchase') || row.event_name.includes('premium') || row.event_name.includes('lifetime_offer')) {
        type = 'paywall';
        if (row.event_name === 'premium_screen_opened') {
          title = 'Opened Premium Paywall';
          subtitle = `Trigger: ${row.trigger_reason || 'menu'}`;
          status = 'viewed';
        } else if (row.event_name === 'lifetime_offer_shown' || row.event_name === 'lifetime_offer_card_viewed') {
          title = 'Viewed Lifetime Discount Banner';
          subtitle = row.seconds_remaining ? `Offer countdown: ${row.seconds_remaining}s left` : 'Discount pop-up';
          status = 'viewed';
        } else if (row.event_name === 'lifetime_offer_card_tapped') {
          title = 'Tapped Lifetime Offer Card';
          subtitle = 'Expanded lifetime offer banner';
          status = 'viewed';
        } else if (row.event_name === 'lifetime_offer_dismissed') {
          title = 'Dismissed Lifetime Offer';
          subtitle = 'Closed banner without purchasing';
          status = 'cancelled';
        } else if (row.event_name === 'purchase_started' || row.event_name === 'lifetime_offer_purchase_started') {
          title = 'Started Store Checkout';
          subtitle = `Product: ${row.product_id || row.package_id || 'Subscription'}`;
          status = 'in_progress';
        } else if (row.event_name === 'purchase_success' || row.event_name === 'lifetime_offer_purchase_success') {
          title = 'Purchase Succeeded!';
          subtitle = `Subscribed to ${row.product_id || row.package_id || 'Premium'}`;
          status = 'completed';
        } else if (row.event_name === 'purchase_cancelled' || row.event_name === 'lifetime_offer_purchase_cancelled') {
          title = 'Cancelled Purchase in Store';
          subtitle = 'Closed Google Play / App Store checkout';
          status = 'cancelled';
        } else if (row.event_name === 'purchase_failed' || row.event_name === 'lifetime_offer_purchase_failed') {
          title = 'Purchase Transaction Failed';
          subtitle = 'Payment rejected by store';
          status = 'cancelled';
        }
      } else if (row.event_name.startsWith('notification_')) {
        type = 'notification';
        if (row.event_name === 'notification_receive') {
          title = 'Push Notification Received';
          subtitle = 'Delivered to device';
          status = 'viewed';
        } else if (row.event_name === 'notification_open') {
          title = 'Opened Push Notification';
          subtitle = 'Tapped notification banner to enter app';
          status = 'completed';
        } else if (row.event_name === 'notification_dismiss') {
          title = 'Dismissed Notification';
          subtitle = 'Swiped away notification';
          status = 'cancelled';
        }
      } else if (row.event_name === 'app_open' || row.event_name === 'session_start') {
        type = 'screen';
        title = 'App Launched / Active Session';
        subtitle = row.device_model ? `Device: ${row.device_model}` : 'User returned to app';
        status = 'viewed';
      } else if (row.event_name === 'first_open') {
        type = 'account';
        title = 'First App Launch & Installation';
        subtitle = row.country ? `From ${row.country}` : 'First time user installation';
        status = 'completed';
      }

      return {
        id: `bq_${index}_${timestamp}`,
        source: 'bigquery',
        type,
        eventName: row.event_name,
        title,
        subtitle,
        status,
        timestamp,
        sessionId: row.session_id ? String(row.session_id) : null,
        durationSeconds: timeSpent,
        duration: timeSpent ? formatDurationSeconds(timeSpent) : null,
        metadata: {
          screenName: row.screen_name,
          caseId: row.case_id,
          quizId: row.quiz_id,
          categoryId: row.category_id,
          departmentId: row.department_id,
          trigger: row.trigger_reason,
          surface: row.surface,
          packageId: row.package_id,
          productId: row.product_id,
          selectedCount: row.selected_count,
          isCorrect: row.is_correct,
          isPremium: row.is_premium,
          os: row.os,
          deviceModel: row.device_model,
          country: row.country,
          city: row.city,
        },
      };
    });
  } catch (error) {
    lastBigQueryErrorTime = Date.now();
    console.warn('[BigQuery] Error querying user events:', error.message);
    return [];
  }
}

function formatDurationSeconds(seconds) {
  if (typeof seconds !== 'number' || seconds <= 0) return null;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}
