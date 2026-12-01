import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

/**
 * 独立 Webhook 验签接收端示例（适用于游戏客户端 / 自建游戏后端 / Obsidian Bridge）
 * 使用 X-RoleCard-Timestamp 和原始请求正文验证 X-RoleCard-Signature。
 */
export function verifyRoleCardWebhook(rawBody, signatureHeader, secret, timestamp) {
  if (!timestamp || !signatureHeader?.trim().startsWith('sha256=')) {
    return false;
  }
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  const provided = signatureHeader.trim().slice('sha256='.length);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.WEBHOOK_PORT || 4010);
  const secret = process.env.ROLECARD_WEBHOOK_SECRET || '';
  if (!secret) {
    console.error('请设置环境变量 ROLECARD_WEBHOOK_SECRET');
    process.exit(1);
  }

  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const sig = req.headers['x-rolecard-signature'];
      const timestamp = req.headers['x-rolecard-timestamp'];
      if (typeof sig !== 'string' || typeof timestamp !== 'string' ||
          !verifyRoleCardWebhook(rawBody, sig, secret, timestamp)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'INVALID_SIGNATURE' }));
        return;
      }
      let event;
      try {
        event = JSON.parse(rawBody);
      } catch {
        event = null;
      }
      if (!event || typeof event.eventType !== 'string' ||
          typeof event.targetId !== 'string' || !Number.isInteger(event.cursor)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'INVALID_EVENT' }));
        return;
      }
      console.info('[RoleCard Webhook]', event.eventType, event.targetId, `cursor=${event.cursor}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });

  server.listen(port, '127.0.0.1', () => {
    console.info(`RoleCard Webhook Bridge listening on http://127.0.0.1:${port}`);
  });
}
