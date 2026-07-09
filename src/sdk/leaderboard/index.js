import { createClient, notifyGameScore } from '@seaverse/dataservice';

const LEADERBOARD_COLLECTION = 'leaderboard';
const LOG_PREFIX = '[SeaVerse Leaderboard]';

let clientPromise = null;
let submitInFlight = false;

function getClient() {
  if (!clientPromise) {
    console.info(LOG_PREFIX + ' initializing dataservice client');
    clientPromise = createClient({});
  }
  return clientPromise;
}

async function submitLeaderboardValue(value, playerName, extraPayload = {}) {
  const numericScore = Number(value);
  const highestScore = Math.floor(Number.isFinite(numericScore) ? numericScore : 0);
  const notifiedScore = Math.max(0, highestScore);
  let didStartSubmit = false;

  try {
    if (submitInFlight) {
      console.info(LOG_PREFIX + ' skipped duplicate in-flight submit', { score: value });
      return;
    }

    if (!Number.isFinite(highestScore) || highestScore <= 0) {
      console.info(LOG_PREFIX + ' skipped non-positive score', { score: value });
      return;
    }
    submitInFlight = true;
    didStartSubmit = true;

    const payload = {
      highest_score: highestScore,
      submitted_at: new Date().toISOString(),
      ...extraPayload,
    };
    if (typeof playerName === 'string' && playerName.trim()) {
      payload.player_name = playerName.trim().slice(0, 40);
    }

    const client = await getClient();
    const collection = client.userData.collection(LEADERBOARD_COLLECTION);
    const rows = await collection.select().limit(1).execute();
    const existing = rows[0];
    const previous = Number(existing?.data?.highest_score || 0);

    if (existing && previous >= highestScore) {
      console.info(LOG_PREFIX + ' existing score is higher or equal', { previous, next: highestScore });
      return;
    }

    await collection.upsert(payload);
    console.info(LOG_PREFIX + ' upserted leaderboard score', { previous, next: highestScore });
    try {
      notifyGameScore(notifiedScore);
    } catch (error) {
      console.warn(LOG_PREFIX + ' game score notification failed', error);
    }
  } catch (error) {
    console.warn(LOG_PREFIX + ' dataservice submit failed', error);
  } finally {
    if (didStartSubmit) {
      submitInFlight = false;
    }
  }
}

export async function submitLeaderboardScore(finalScore, playerName) {
  return submitLeaderboardValue(finalScore, playerName);
}

export async function submitLeaderboardLevel(clearedLevel, playerName) {
  const numericLevel = Number(clearedLevel);
  const highestLevel = Math.floor(Number.isFinite(numericLevel) ? numericLevel : 0);
  return submitLeaderboardValue(clearedLevel, playerName, {
    metric_type: 'level',
    highest_level: highestLevel,
  });
}

export default submitLeaderboardScore;
