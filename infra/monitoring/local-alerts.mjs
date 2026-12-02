import { createServer } from 'node:http';

createServer(async (request, response) => {
  if (request.method !== 'POST' || request.url !== '/alerts') { response.writeHead(404).end(); return; }
  try {
    let input = '', bytes = 0;
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > 65536) { response.writeHead(413).end(); return; }
      input += chunk.toString('utf8');
    }
    const body = JSON.parse(input);
    for (const alert of (Array.isArray(body.alerts) ? body.alerts : []).slice(0, 100)) {
      const name = alert.labels?.alertname;
      if (/^NFTicket[A-Za-z]{1,60}$/.test(name) && ['firing', 'resolved'].includes(alert.status)) {
        console.log(JSON.stringify({ service: 'nfticket-alert-receiver', timestamp: new Date().toISOString(), name, status: alert.status }));
      }
    }
    response.writeHead(204).end();
  } catch { response.writeHead(400).end(); }
}).listen(Number(process.env.NFTICKET_ALERT_PORT ?? 8080), process.env.NFTICKET_ALERT_BIND_HOST ?? '0.0.0.0');
