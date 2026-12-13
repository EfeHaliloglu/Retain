/**
 * Küçük günlükçü. Kural (README "Gizli değerler"): token ve API anahtarı günlüğe girmez; bu yüzden
 * her ileti `redact`ten geçer. Üretim sürümünde yalnızca `warn` ve `error` yazılır.
 * Son iletiler bellekte tutulur (`recent`), Ayarlar'dan "Tanı bilgisi" olarak paylaşılabilir.
 */

export type Level = 'debug' | 'info' | 'warn' | 'error';

const ORDER: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };
const MAX_RECENT = 200;

const SECRETS: RegExp[] = [
  /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi,
  /("?token"?\s*[:=]\s*"?)[A-Za-z0-9._~+/=-]{12,}/gi,
  /(sk-ant-)[A-Za-z0-9_-]+/g,
  /(gsk_)[A-Za-z0-9]+/g,
  /(AIza)[A-Za-z0-9_-]{20,}/g,
];

export function redact(text: string): string {
  return SECRETS.reduce((s, re) => s.replace(re, '$1***'), text);
}

type Entry = { at: number; level: Level; scope: string; message: string };
const recentEntries: Entry[] = [];

let minLevel: Level = typeof __DEV__ !== 'undefined' && __DEV__ ? 'debug' : 'warn';

export function setLogLevel(level: Level): void {
  minLevel = level;
}

function format(args: unknown[]): string {
  return args
    .map((a) => {
      if (a instanceof Error) return `${a.name}: ${a.message}`;
      if (typeof a === 'string') return a;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(' ');
}

function write(level: Level, scope: string, args: unknown[]): void {
  const message = redact(format(args));
  recentEntries.push({ at: Date.now(), level, scope, message });
  if (recentEntries.length > MAX_RECENT) recentEntries.shift();
  if (ORDER[level] < ORDER[minLevel]) return;
  const line = `[${scope}] ${message}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function createLogger(scope: string) {
  return {
    debug: (...a: unknown[]) => write('debug', scope, a),
    info: (...a: unknown[]) => write('info', scope, a),
    warn: (...a: unknown[]) => write('warn', scope, a),
    error: (...a: unknown[]) => write('error', scope, a),
  };
}

export function recent(): readonly Entry[] {
  return recentEntries;
}
