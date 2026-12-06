import sharp from 'sharp';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { requireActivePermission } from '@/lib/require-active-permission';

type WahaRequest = (path: string, body?: object) => Promise<Response>;

function testPhone() {
  const phone = process.env.WAHA_TEST_PHONE?.trim().replace(/^\+/, '');
  return phone && /^[1-9][0-9]{6,14}$/.test(phone) ? phone : null;
}

async function runWaha(action: (session: string, request: WahaRequest) => Promise<Response>) {
  const denied = await requireActivePermission('whatsapp:manage', {
    unauthenticated: 'Sign in again to access WhatsApp settings.',
    forbidden: 'You do not have permission to manage WhatsApp.',
  });
  if (denied) return denied;

  const url = process.env.WAHA_BASE_URL;
  const key = process.env.WAHA_API_KEY;
  const base = url && URL.canParse(url) ? new URL(url) : null;
  if (!base || !key || !['http:', 'https:'].includes(base.protocol) ||
      base.username || base.password || base.search || base.hash) {
    return apiError('INTERNAL_ERROR', 'Configure the WAHA server URL and API key.');
  }

  const session = process.env.WAHA_SESSION?.trim() || 'default';
  return action(session, (path, body) => fetch(base.href.replace(/\/$/, '') + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Api-Key': key, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  }));
}

async function run(action: () => Promise<Response>) {
  const response = await action().catch((error) => handleApiError(error, {
    context: 'WAHA WhatsApp settings',
    message: 'The WhatsApp request could not be completed. Check the WAHA connection.',
    database: true,
  }));
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function readStatus(session: string, request: WahaRequest): Promise<string | null> {
  const response = await request('/api/sessions/' + encodeURIComponent(session));
  if (response.status === 404) return 'NOT_CREATED';
  if (!response.ok) return null;
  const { status } = await response.json();
  if (status === 'SCAN_QR') return 'SCAN_QR_CODE';
  return typeof status === 'string' ? status : null;
}

export async function GET() {
  return run(() => runWaha(async (session, request) => {
    const status = await readStatus(session, request);
    if (!status) return apiError('INTERNAL_ERROR', 'WAHA could not read the session. Check the server settings.');
    const allowTest = Boolean(testPhone());
    if (status !== 'SCAN_QR_CODE') return apiSuccess({ status, allowTest });

    const qr = await request('/api/' + encodeURIComponent(session) + '/auth/qr?format=image');
    // The session can finish pairing while WAHA is fetching the QR.
    if (!qr.ok) return apiSuccess({ status, allowTest });
    const { mimetype, data } = await qr.json();
    const qrImage = mimetype === 'image/png' && typeof data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(data)
      ? 'data:image/png;base64,' + data
      : undefined;
    return apiSuccess({ status, allowTest, qrImage });
  }));
}

export async function POST(input: Request) {
  return run(() => runWaha(async (session, request) => {
    const site = input.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') {
      return apiError('FORBIDDEN', 'Open WhatsApp settings to run this action.');
    }
    if (input.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return apiError('VALIDATION_ERROR', 'A JSON request is required.');
    }

    const body = await input.json().catch(() => null);
    const action = body?.action;
    if (action !== 'connect' && action !== 'text' && action !== 'webp' && action !== 'jpeg') {
      return apiError('VALIDATION_ERROR', 'Invalid WhatsApp action.');
    }

    const status = await readStatus(session, request);
    if (!status) return apiError('INTERNAL_ERROR', 'WAHA could not read the session. Check the server settings.');
    if (action === 'connect') {
      if (['WORKING', 'SCAN_QR_CODE', 'STARTING'].includes(status)) return apiSuccess({ status });
      const path = '/api/sessions/' + encodeURIComponent(session);
      const result = status === 'NOT_CREATED'
        ? await request('/api/sessions', { name: session, start: true })
        : await request(path + (status === 'FAILED' ? '/restart' : '/start'), {});
      if (!result.ok) return apiError('INTERNAL_ERROR', 'WAHA could not start the session.');
      return apiSuccess({ status: 'STARTING' });
    }

    const phone = testPhone();
    if (!phone) return apiError('VALIDATION_ERROR', 'Configure an internal WAHA test phone number.');
    if (status !== 'WORKING') return apiError('CONFLICT', 'Connect WhatsApp before sending a test.');

    const recipient = { session, chatId: phone + '@c.us' };
    const text = '[Uji internal] Laporan belajar Sahabat Tumbuh.';
    const send = async () => {
      if (action === 'text') return request('/api/sendText', { ...recipient, text });
      const image = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#059669' } })
        .toFormat(action).toBuffer();
      return request('/api/sendImage', {
        ...recipient,
        file: { mimetype: 'image/' + action, filename: 'uji-whatsapp.' + action, data: image.toString('base64') },
        caption: text,
      });
    };
    const result = await send().catch(() => null);
    const sent = result?.ok ? await result.json().catch(() => null) : null;
    if (typeof sent?.id !== 'string' || !sent.id.trim()) {
      return apiError('INTERNAL_ERROR', 'Delivery could not be confirmed. Check the test chat before sending again.');
    }
    return apiSuccess({ messageId: sent.id });
  }));
}
