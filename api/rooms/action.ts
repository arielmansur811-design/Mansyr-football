import { performRoomAction } from '../../server/roomService';

interface ApiReq {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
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

  const authHeader = String(req.headers?.authorization ?? req.headers?.Authorization ?? '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const result = await performRoomAction({
    code: body.code,
    playerId: body.playerId,
    memberToken: token,
    action: body.action,
    payload: (body.payload && typeof body.payload === 'object' ? body.payload : {}) as Record<string, unknown>,
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(200).json({ room: result.room, deleted: Boolean(result.deleted) });
}
