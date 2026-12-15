import crypto from 'crypto';

interface ApiReq {
  method?: string;
  query?: Record<string, unknown>;
}

interface ApiRes {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const ablyKey = process.env.ABLY_API_KEY?.trim() || '';
  if (ablyKey && ablyKey.includes(':')) {
    const [keyName, keySecret] = ablyKey.split(':');
    const clientId = String(
      (Array.isArray(req.query?.clientId) ? req.query?.clientId[0] : req.query?.clientId) ||
        `fl26-${crypto.randomBytes(6).toString('hex')}`,
    ).slice(0, 48);

    const timestamp = Date.now();
    const nonce = crypto.randomBytes(8).toString('hex');
    const ttl = 3600 * 1000;
    const capability = JSON.stringify({ 'fl26-mp-*': ['publish', 'subscribe', 'presence'] });

    const signText = [keyName, ttl, capability, clientId, timestamp, nonce].join('\n') + '\n';
    const mac = crypto.createHmac('sha256', keySecret).update(signText).digest('base64');

    try {
      const tokenRes = await fetch(`https://rest.ably.io/keys/${encodeURIComponent(keyName)}/requestToken`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyName,
          ttl,
          capability,
          clientId,
          timestamp,
          nonce,
          mac,
        }),
      });
      if (tokenRes.ok) {
        const tokenDetails = (await tokenRes.json()) as { token?: string };
        if (tokenDetails?.token) {
          res.status(200).json({
            provider: 'ably',
            token: tokenDetails.token,
            clientId,
          });
          return;
        }
      }
    } catch {
      // Fall through to built-in WSS provider
    }
  }

  const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  res.status(200).json({
    provider: isVercel ? 'cloud-wss' : 'ws',
    brokers: [
      'wss://broker.emqx.io:8084/mqtt',
      'wss://broker.hivemq.com:8884/mqtt',
    ],
  });
}
