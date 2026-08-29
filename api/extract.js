// Vercel Serverless Function: /api/extract
// This replaces the Express backend for the Gemini AI receipt scanning.
// Deployed automatically by Vercel when the project is pushed to GitHub.

const { GoogleGenerativeAI } = require('@google/generative-ai');
const admin = require('firebase-admin');

// Decoded image payloads over this size are rejected before reaching Gemini.
// The client compresses to roughly 100KB, so this is generous headroom.
const MAX_PAYLOAD_BYTES = 1.5 * 1024 * 1024;

// Guarded so repeated invocations on a warm serverless instance don't re-init.
if (!admin.apps.length && process.env.FIREBASE_SERVICE_ACCOUNT_B64) {
  admin.initializeApp({
    credential: admin.credential.cert(
      JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_B64, 'base64').toString('utf8'))
    ),
  });
}

// Helper: convert a Node.js readable stream to a Buffer in case Vercel doesn't parse body
async function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', chunk => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

function getAllowedOrigins() {
  return (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
}

function getTodayUTC() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

async function isUnderQuota(uid, limit) {
  const snap = await admin.firestore().collection('_quotas').doc(uid).get();
  const data = snap.exists ? snap.data() : null;
  const count = data && data.day === getTodayUTC() ? data.count : 0;
  return count < limit;
}

// Transactional so concurrent requests from the same uid can't both read a
// stale count and both write past the limit.
async function incrementQuota(uid) {
  const ref = admin.firestore().collection('_quotas').doc(uid);
  const today = getTodayUTC();

  await admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : null;
    const count = data && data.day === today ? data.count : 0;
    tx.set(ref, { day: today, count: count + 1 });
  });
}

module.exports = async function handler(req, res) {
  const allowedOrigins = getAllowedOrigins();
  const origin = req.headers.origin;
  const isAllowedOrigin = !!origin && allowedOrigins.includes(origin);

  res.setHeader('Vary', 'Origin');
  if (isAllowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (!isAllowedOrigin) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    if (!process.env.GEMINI_API_KEY) {
      console.error("GEMINI_API_KEY is missing in the environment");
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server/Vercel.' });
    }

    if (!process.env.FIREBASE_SERVICE_ACCOUNT_B64) {
      console.error("FIREBASE_SERVICE_ACCOUNT_B64 is missing in the environment");
      return res.status(500).json({ error: 'FIREBASE_SERVICE_ACCOUNT_B64 is not configured on the server/Vercel.' });
    }

    // --- Auth: require and verify a Firebase ID token. Fail closed. ---
    const authHeader = req.headers.authorization || '';
    const bearerMatch = authHeader.match(/^Bearer (.+)$/);
    if (!bearerMatch) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    let decodedToken;
    try {
      decodedToken = await admin.auth().verifyIdToken(bearerMatch[1]);
    } catch (err) {
      console.error('Token verification failed:', err.message);
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const uid = decodedToken.uid;
    const isAnonymous = decodedToken.firebase?.sign_in_provider === 'anonymous';
    const limit = isAnonymous
      ? Number(process.env.QUOTA_ANON_PER_DAY || 10)
      : Number(process.env.QUOTA_USER_PER_DAY || 50);

    // --- Quota: enforced before ever calling Gemini. ---
    const withinQuota = await isUnderQuota(uid, limit);
    if (!withinQuota) {
      return res.status(429).json({ error: 'Daily scan limit reached. Try again tomorrow.' });
    }

    let fileBuffer, mimeType;
    let dataPayload = null;
    let parsedMime = 'image/jpeg';

    // Check if Vercel automatically parsed the JSON body (which is default for Vercel)
    if (typeof req.body === 'object' && req.body !== null && req.body.data) {
      dataPayload = req.body.data;
      parsedMime = req.body.mimeType || 'image/jpeg';
    } else {
      // Manually parse if body parser is off or it's running locally in raw stream mode
      const bodyStr = await streamToBuffer(req);
      if (bodyStr.length === 0) {
        return res.status(400).json({ error: 'Empty request body' });
      }
      try {
        const parsed = JSON.parse(bodyStr.toString());
        dataPayload = parsed.data;
        parsedMime = parsed.mimeType || 'image/jpeg';
      } catch (err) {
        return res.status(400).json({ error: 'Invalid JSON body' });
      }
    }

    if (!dataPayload) {
      return res.status(400).json({ error: 'No image data provided in JSON' });
    }

    fileBuffer = Buffer.from(dataPayload, 'base64');

    if (fileBuffer.length > MAX_PAYLOAD_BYTES) {
      return res.status(413).json({ error: 'Image payload too large' });
    }

    mimeType = parsedMime;

    // Normalize mime type
    if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(mimeType)) {
      mimeType = 'image/jpeg';
    }

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({
      model: 'gemini-flash-latest',
      generationConfig: { responseMimeType: "application/json" }
    });

    const prompt = `You are an expert OCR and parsing system. Extract the items from this receipt image.
Identify distinct line items.
Return ONLY a clean JSON array with objects in this exact structure:
[{"id":"item_1","name":"Pizza","price":12.50,"qty":1}]
Generate a unique string ID for each item. Ensure the price is a raw number (no currency symbols, just the number).
Exclude subtotals, tax, discounts, and tips from the items list.
Important: Absolutely NO markdown formatting around your response. Your entire response must be the JSON array only.`;

    const result = await model.generateContent([
      prompt,
      { inlineData: { data: fileBuffer.toString('base64'), mimeType } }
    ]);

    const responseText = result.response.text().trim();
    const jsonString = responseText.replace(/```json/g, '').replace(/```/g, '').trim();

    let parsedData = [];
    try {
      parsedData = JSON.parse(jsonString);
    } catch (e) {
      console.error('Failed to parse JSON from Gemini:', jsonString);
      return res.status(500).json({ error: 'Invalid response from AI model. Please try again with a clearer photo.' });
    }

    // Only spend a quota slot once Gemini has actually returned usable data.
    await incrementQuota(uid);

    res.status(200).json(parsedData);
  } catch (error) {
    console.error('Error during OCR process:', error);
    res.status(500).json({ error: error.message || 'Internal server error processing image' });
  }
};
