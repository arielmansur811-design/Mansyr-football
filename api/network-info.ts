export default function handler(
  req: { headers?: Record<string, string | string[] | undefined> },
  res: {
    status: (code: number) => { json: (body: unknown) => void };
  },
) {
  const rawHost =
    (req.headers?.['x-forwarded-host'] as string | undefined) ||
    (req.headers?.host as string | undefined) ||
    '';
  const host = String(rawHost).split(',')[0].trim();
  const originUrl = host ? `https://${host}` : '';

  res.status(200).json({
    port: 443,
    localIps: [],
    primaryLanIp: null,
    lanUrl: null,
    originUrl,
    preferredControllerBase: originUrl,
    wsSupported: false,
    isProduction: true,
  });
}
