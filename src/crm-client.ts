// A small client for the Ship Guy CRM's MCP endpoint, used to read each partner's referred leads with a read-only access key.
// Speaks MCP over HTTP: JSON-RPC posts, answered as JSON or as an event stream.
import { config } from './config.js';

export class CrmError extends Error {}

export class CrmClient {
  private session: string | null = null;
  private nextId = 1;
  constructor(
    private url = config.crmMcpUrl(),
    private key = config.crmMcpKey(),
  ) {
    if (!url || !key) throw new CrmError('CRM_MCP_URL and CRM_MCP_KEY must be set.');
  }

  private async rpc(method: string, params: unknown, notify = false): Promise<any> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${this.key}`,
          ...(this.session ? { 'Mcp-Session-Id': this.session } : {}),
        },
        body: JSON.stringify(notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: this.nextId++, method, params }),
        signal: AbortSignal.timeout(120_000),
      });
      const sid = res.headers.get('mcp-session-id');
      if (sid) this.session = sid;
      if (res.status === 429 && attempt < 5) {
        await new Promise((r) => setTimeout(r, Math.min(Number(res.headers.get('retry-after') ?? 5), 60) * 1000));
        continue;
      }
      if (res.status === 401) throw new CrmError('The CRM refused the access key (revoked, expired or wrong). Make a new read-only key in the CRM under Settings > Team and security > MCP.');
      if (!res.ok && !(notify && res.status === 202)) throw new CrmError(`CRM answered ${res.status} to ${method}`);
      if (notify) return null;
      const body = await res.text();
      let msg: any;
      if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
        for (const line of body.split('\n')) if (line.startsWith('data:')) {
          const m = JSON.parse(line.slice(5));
          if (m.id !== undefined) msg = m;
        }
      } else msg = JSON.parse(body);
      if (!msg) throw new CrmError(`No answer from the CRM to ${method}`);
      if (msg.error) throw new CrmError(`CRM error on ${method}: ${msg.error.message}`);
      return msg.result;
    }
  }

  async connect() {
    await this.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'moving-portal', version: '1.0' } });
    await this.rpc('notifications/initialized', {}, true);
  }

  /** Calls a tool and returns its answer as data. Waits and retries when the CRM says one bulk read is already running. */
  async call(name: string, args: Record<string, unknown>): Promise<any> {
    for (let attempt = 0; ; attempt++) {
      const r = await this.rpc('tools/call', { name, arguments: args });
      const text = (r.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
      if (r.isError) {
        const wait = /Retry in (\d+) seconds|Try again in (\d+) seconds|Send this call again/.exec(text);
        if (wait && attempt < 8) {
          await new Promise((res) => setTimeout(res, Number(wait[1] ?? wait[2] ?? 5) * 1000));
          continue;
        }
        throw new CrmError(`${name}: ${text.slice(0, 300)}`);
      }
      // The CRM answers with the data as JSON text; structuredContent is only a fallback.
      try {
        return JSON.parse(text);
      } catch {
        if (r.structuredContent) return r.structuredContent;
        throw new CrmError(`${name}: answer was not data`);
      }
    }
  }
}
