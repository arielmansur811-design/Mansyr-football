import { joinMultiplayerRoom } from '../../server/roomService';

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
    const result = await joinMultiplayerRoom({
      code: body.code,
      playerName: body.playerName,
      avatar: body.avatar,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(200).json({
      room: result.room,
      playerId: result.playerId,
      memberToken: result.memberToken,
    });
  } catch {
    res.status(500).json({ error: 'Gagal bergabung ke room multiplayer.' });
  }
}
