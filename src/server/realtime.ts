import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { resolveUserFromToken } from '../middleware/auth.ts';

const userSockets = new Map<number, Set<WebSocket>>();

export function getOnlineUserIds(): number[] {
  return Array.from(userSockets.entries())
    .filter(([, set]) => set.size > 0)
    .map(([userId]) => userId);
}

export function isUserConnectedWs(userId: number): boolean {
  return (userSockets.get(userId)?.size ?? 0) > 0;
}

export function sendToUser(userId: number, event: string, payload: unknown): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const serialized = JSON.stringify({ event, payload, timestamp: Date.now() });
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

export function sendToUsers(userIds: number[], event: string, payload: unknown): void {
  const unique = new Set(userIds);
  for (const uid of unique) {
    sendToUser(uid, event, payload);
  }
}

export function attachWebSocketServer(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    try {
      const url = new URL(req.url ?? '/ws', 'http://localhost:3000');
      const token = url.searchParams.get('token')?.trim() ?? '';
      if (!token) {
        ws.close(4001, 'Missing authentication token');
        return;
      }

      const authUser = await resolveUserFromToken(token);
      if (!authUser || authUser.status === 'banned' || authUser.status === 'suspended') {
        ws.close(4003, 'Unauthorized');
        return;
      }

      const userId = authUser.id;
      if (!userSockets.has(userId)) {
        userSockets.set(userId, new Set());
      }
      userSockets.get(userId)!.add(ws);

      ws.send(JSON.stringify({ event: 'connected', payload: { userId } }));

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as {
            event?: string;
            targetUserId?: number;
            conversationId?: number;
            payload?: Record<string, unknown>;
          };

          if (!msg.event) return;

          if (msg.event === 'typing' && msg.targetUserId) {
            sendToUser(msg.targetUserId, 'typing', {
              fromUserId: userId,
              conversationId: msg.conversationId,
              isTyping: Boolean(msg.payload?.['isTyping']),
            });
          } else if (
            (msg.event === 'call:offer' ||
              msg.event === 'call:answer' ||
              msg.event === 'call:ice' ||
              msg.event === 'call:end' ||
              msg.event === 'call:reject') &&
            msg.targetUserId
          ) {
            sendToUser(msg.targetUserId, msg.event, {
              fromUserId: userId,
              conversationId: msg.conversationId,
              ...(msg.payload ?? {}),
            });
          }
        } catch {
          // Ignore malformed client frames
        }
      });

      ws.on('close', () => {
        const set = userSockets.get(userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            userSockets.delete(userId);
          }
        }
      });
    } catch {
      ws.close(4011, 'Server error');
    }
  });

  return wss;
}
