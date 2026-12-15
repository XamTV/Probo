import { seedRefusal } from './seed-guard';

describe('seedRefusal', () => {
  const local = 'postgresql://probo:probo@localhost:5433/probo?schema=public';

  it.each([
    local,
    'postgresql://probo:probo@127.0.0.1:5433/probo',
    'postgresql://probo:probo@[::1]:5433/probo',
    'postgres://probo:probo@LOCALHOST:5433/probo',
  ])('lets the seed run against a database on this machine: %s', (url) => {
    expect(seedRefusal({ DATABASE_URL: url })).toBeNull();
  });

  it.each([
    'postgresql://probo:secret@db.probo.example:5432/probo',
    'postgresql://probo:secret@51.15.0.12:5432/probo',
    'postgresql://probo:secret@10.0.0.5:5432/probo',
    'postgresql://probo:secret@localhost.attacker.example:5432/probo',
    'postgresql://probo:secret@postgres:5432/probo',
  ])('refuses a database that is not on this machine: %s', (url) => {
    expect(seedRefusal({ DATABASE_URL: url })).toMatch(/not on this machine/);
  });

  it('refuses a local address whose query string points the driver elsewhere', () => {
    // node-postgres honours ?host=, which overrides the authority part.
    const url = 'postgresql://probo:secret@localhost:5432/probo?host=db.probo.example';
    expect(seedRefusal({ DATABASE_URL: url })).toMatch(/host/);
  });

  it('refuses a Unix socket, whose host it cannot read', () => {
    expect(seedRefusal({ DATABASE_URL: 'postgresql:///probo' })).toMatch(/not on this machine/);
  });

  it('refuses production even on a local database', () => {
    expect(seedRefusal({ NODE_ENV: 'production', DATABASE_URL: local })).toMatch(/production/);
  });

  it('refuses a missing or unreadable address', () => {
    expect(seedRefusal({})).toMatch(/DATABASE_URL/);
    expect(seedRefusal({ DATABASE_URL: 'not a url' })).toMatch(/DATABASE_URL/);
  });
});
