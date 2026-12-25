/**
 * Where the shared store (Upstash Redis) is, or null when it is not set.
 *
 * Upstash prints the names as UPSTASH_REDIS_REST_URL/TOKEN, but its console also
 * offers them without the REST. Everything that uses the store asks here: a name
 * that silently does not match leaves each instance on its own memory.
 */
export function sharedStore(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_REDIS_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.UPSTASH_REDIS_TOKEN;
  return url && token ? { url, token } : null;
}
