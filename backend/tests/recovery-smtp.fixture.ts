import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import type { Socket } from 'node:net';

export async function localSmtp() {
  const sockets = new Set<Socket>();
  const rejectedRecipients = new Set<string>();
  const accepted: Array<{ to: string; content: string }> = [];
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => undefined);
    socket.setEncoding('utf8');
    socket.write('220 localhost test SMTP\r\n');
    let buffer = '';
    let recipient = '';
    let data: string[] | undefined;
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let boundary: number;
      while ((boundary = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (data) {
          if (line !== '.') {
            data.push(line);
            continue;
          }
          if (rejectedRecipients.has(recipient)) socket.write('451 Temporary test failure\r\n');
          else {
            accepted.push({ to: recipient, content: data.join('\r\n') });
            socket.write('250 Accepted\r\n');
          }
          data = undefined;
        } else if (/^(EHLO|HELO) /i.test(line))
          socket.write('250-localhost\r\n250 SIZE 1048576\r\n');
        else if (/^MAIL FROM:/i.test(line)) {
          recipient = '';
          socket.write('250 OK\r\n');
        } else if (/^RCPT TO:/i.test(line)) {
          recipient = /<([^>]*)>/.exec(line)?.[1] ?? '';
          socket.write('250 OK\r\n');
        } else if (line === 'DATA') {
          data = [];
          socket.write('354 End with a dot\r\n');
        } else if (line === 'QUIT') socket.end('221 Bye\r\n');
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    url: `smtp://127.0.0.1:${address.port}`,
    accepted,
    rejectedRecipients,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}
