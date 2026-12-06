import { createHmac, timingSafeEqual } from 'node:crypto';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { recordReportAck } from '@/lib/report-delivery';

export async function POST(request: Request) {
  const secret = process.env.WAHA_WEBHOOK_SECRET;
  const signature = request.headers.get('x-webhook-hmac') ?? '';
  if (!secret || !/^[a-f0-9]{128}$/i.test(signature)
      || request.headers.get('x-webhook-hmac-algorithm')?.toLowerCase() !== 'sha512') {
    return apiError('UNAUTHENTICATED', 'Invalid WAHA webhook signature.');
  }
  const raw = Buffer.from(await request.arrayBuffer());
  const expected = createHmac('sha512', secret).update(raw).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
    return apiError('UNAUTHENTICATED', 'Invalid WAHA webhook signature.');
  }
  let event;
  try { event = JSON.parse(raw.toString('utf8')); }
  catch { return apiError('VALIDATION_ERROR', 'Invalid WAHA webhook payload.'); }

  const { id, ack, fromMe } = event?.payload ?? {};
  if (event?.event !== 'message.ack' || fromMe !== true ||
      typeof event.session !== 'string' || !event.session.trim() || event.session.length > 128 ||
      typeof id !== 'string' || !id.trim() || id.length > 512 ||
      !Number.isInteger(ack) || ack < -1 || ack > 4) return apiSuccess(null);
  try {
    await recordReportAck(event.session, id.trim(), ack);
    return apiSuccess(null);
  } catch (error) {
    return handleApiError(error, { context: 'WAHA report webhook', database: true });
  }
}
