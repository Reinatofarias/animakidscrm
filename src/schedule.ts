// Função privada chamada só pelo agendador da Vercel (Vercel Schedules), todo dia às 8h de Brasília.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { runReminders } from './reminders.ts';

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  try {
    const result = await runReminders();
    console.log('Lembretes da agenda:', JSON.stringify(result));
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
  } catch (error) {
    console.error('Lembretes da agenda falharam:', (error as Error).message);
    res.writeHead(500).end();
  }
}
