/**
 * ClawdRouter — URL utilities
 *
 * Tiny dependency-free helpers for joining and parsing the
 * `https://x402.wtf/...` style URLs the router talks to.
 */

export function joinUrl(base: string, path: string): string {
  const cleanedBase = (base ?? '').replace(/\/+$/, '');
  const cleanedPath = (path ?? '').replace(/^\/+/, '');
  if (!cleanedBase) return `/${cleanedPath}`;
  return `${cleanedBase}/${cleanedPath}`;
}

/** Mask every `key=…&secret=…&token=…` value with a short redaction. */
export function redactUrlSecrets(value: string): string {
  return value.replace(
    /(key|api[-_]?key|secret|token|password|signature)=([^&\s]+)/gi,
    (_match, name: string, secret: string) => {
      const prefix = secret.slice(0, 2);
      const tail = secret.slice(-2);
      return `${name}=${prefix}…${tail}`;
    },
  );
}
