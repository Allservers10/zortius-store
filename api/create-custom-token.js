import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function initAdmin() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw);
    return initializeApp({ credential: cert(sa) });
  } catch (e) {
    console.error('FIREBASE_SERVICE_ACCOUNT_JSON invalid', e);
    return null;
  }
}

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  const allowed = [
    'https://www.zortius.com',
    'https://zortius.com',
    'https://studios.zortius.com',
    'http://localhost:5173',
    'http://localhost:3000',
  ];
  if (allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (!initAdmin()) {
    return res.status(503).json({
      error: 'Shared login not configured',
      hint: 'Add FIREBASE_SERVICE_ACCOUNT_JSON in Vercel to sync login across www and studios.',
    });
  }

  try {
    const { idToken } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      return res.status(400).json({ error: 'idToken required' });
    }
    const auth = getAuth();
    const decoded = await auth.verifyIdToken(idToken);
    const token = await auth.createCustomToken(decoded.uid, {
      email: decoded.email || null,
    });
    return res.status(200).json({ token, uid: decoded.uid, email: decoded.email || null });
  } catch (e) {
    console.error(e);
    return res.status(401).json({ error: e.message || 'Invalid token' });
  }
}