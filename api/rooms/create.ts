import { createMultiplayerRoom } from '../../server/roomService';

interface ApiReq {
  method?: string;
  body?: Record<string, unknown>;
}

interface ApiRes {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const created = await createMultiplayerRoom({
      playerName: body.playerName,
      avatar: body.avatar,
      homeTeam: body.homeTeam,
      awayTeam: body.awayTeam,
      settings: body.settings,
    });
    res.status(200).json(created);
  } catch {
    res.status(500).json({ error: 'Gagal membuat room multiplayer.' });
  }
}
