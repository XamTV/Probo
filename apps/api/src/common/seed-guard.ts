/**
 * Decides whether the development seed may run, and why not.
 *
 * The seed creates accounts whose password is published in the repository.
 * Refusing `NODE_ENV=production` alone was a deny-list: an unset or misspelled
 * variable let it through, against any database. This is an allow-list: the
 * seed runs only against a database on this machine — the developer's
 * container, the CI service and the acceptance script all are — and never in
 * production, whatever the address.
 *
 * Kept apart from the seed so that it can be tested: the seed itself is
 * outside the build and runs against a real database.
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function seedRefusal(env: { NODE_ENV?: string; DATABASE_URL?: string }): string | null {
  if (env.NODE_ENV === 'production') {
    return 'The seed creates accounts with a published password. Not in production.';
  }

  if (env.DATABASE_URL === undefined) return 'DATABASE_URL is not set.';

  let url: URL;
  try {
    url = new URL(env.DATABASE_URL);
  } catch {
    return 'DATABASE_URL is not a readable address.';
  }

  // node-postgres lets ?host= override the address: a local-looking URL could
  // still reach a remote server.
  if (url.searchParams.has('host') || url.searchParams.has('hostaddr')) {
    return 'DATABASE_URL sets its host in the query string; the seed reads it from the address only.';
  }

  const host = url.hostname.toLowerCase();
  if (!LOCAL_HOSTS.has(host)) {
    return `The database at "${host || 'a Unix socket'}" is not on this machine. The seed creates accounts with a published password, and only runs against localhost.`;
  }

  return null;
}
