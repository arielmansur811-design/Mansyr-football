import { getMultiplayerRoomState } from '../../server/roomService';

interface ApiReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface ApiRes {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const rawCode = Array.isArray(req.query?.code) ? req.query?.code[0] : req.query?.code;
  const result = await getMultiplayerRoomState(rawCode);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(200).json({ room: result.room });
}
