import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideTransloco } from '@jsverse/transloco';
import {
  DEFAULT_LOCALE,
  type ImportBatchDetail,
  type ImportProgressEvent,
  type IngestionLimitsView,
  LOCALES,
} from '@probo/shared';
import { Subject, throwError } from 'rxjs';
import type { MockInstance } from 'vitest';

import { SharedTranslocoLoader } from '../i18n/transloco-loader';
import { ImportBatch, MAX_RECONNECTS, RECONNECT_DELAY_MS } from './import-batch';
import { ImportsService } from './imports.service';

const MB = 1024 * 1024;

const LIMITS: IngestionLimitsView = {
  maxFileSizeBytes: 20 * MB,
  maxFileCount: 4000,
  maxExtractedBytes: 4096 * MB,
  maxDecompressionRatio: 100,
  maxArchiveBytes: 3072 * MB,
};

const BATCH: ImportBatchDetail = {
  id: 'b1',
  campaignId: 'c1',
  archiveName: 'candidatures.zip',
  status: 'READING_IDENTITY',
  fileCount: 5,
  rejectedFileCount: 3,
  archiveLimit: null,
  archiveSizeBytes: null,
  extractedBytesAtAbort: null,
  observedRatio: null,
  createdAt: '2026-12-14T09:14:00.000Z',
  completedAt: '2026-12-14T09:15:00.000Z',
  rejectedEntries: [
    { path: 'dubois_marie/portfolio_hd.pdf', sizeBytes: 34.2 * MB, reason: 'FILE_TOO_LARGE' },
    { path: '../../etc/cron.d/tache', sizeBytes: 1024, reason: 'PATH_ESCAPE' },
    { path: '__MACOSX/._cv.pdf', sizeBytes: 4096, reason: 'SYSTEM_ENTRY' },
  ],
};

describe('ImportBatch', () => {
  let fixture: ComponentFixture<ImportBatch>;
  let http: HttpTestingController;
  let stream: Subject<ImportProgressEvent>;
  let progress: MockInstance<ImportsService['progress']>;

  beforeEach(async () => {
    stream = new Subject();
    await TestBed.configureTestingModule({
      imports: [ImportBatch],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTransloco({
          config: {
            availableLangs: [...LOCALES],
            defaultLang: DEFAULT_LOCALE,
            fallbackLang: DEFAULT_LOCALE,
            reRenderOnLangChange: true,
          },
          loader: SharedTranslocoLoader,
        }),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map([['id', 'b1']]) } } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    progress = vi.spyOn(TestBed.inject(ImportsService), 'progress').mockReturnValue(stream);
  });

  afterEach(() => vi.useRealTimers());

  async function render(batch: ImportBatchDetail): Promise<HTMLElement> {
    fixture = TestBed.createComponent(ImportBatch);
    http.expectOne('/api/imports/b1').flush(batch);
    http.expectOne('/api/ingestion-limits').flush(LIMITS);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (el: HTMLElement): string => (el.textContent ?? '').replace(/\s+/g, ' ');

  it('lists every refused entry with its path, size and reason (US-07)', async () => {
    const el = await render(BATCH);

    expect(fixture.componentInstance.view()).toBe('unpacked');
    expect(text(el)).toContain('dubois_marie/portfolio_hd.pdf');
    expect(text(el)).toContain('34,2 Mo');
    // The per-file ceiling is quoted from the server, not written in a key.
    expect(text(el)).toContain('Dépasse la taille maximale par fichier (20 Mo)');
    expect(text(el)).toContain('Entrée système, sans contenu exploitable');
  });

  it('highlights exactly the refusals the worker audits', async () => {
    const el = await render(BATCH);

    const rows = [...el.querySelectorAll('tbody tr')] as HTMLElement[];
    const highlighted = rows.filter((row) => row.style.backgroundColor !== '');
    expect(highlighted.map((row) => row.textContent)).toEqual([
      expect.stringContaining('../../etc/cron.d/tache'),
    ]);
    expect(text(el)).toContain('inscrits au journal d');
  });

  it('says no entry was audited when none was an incident', async () => {
    const el = await render({
      ...BATCH,
      rejectedEntries: BATCH.rejectedEntries.filter((e) => e.reason !== 'PATH_ESCAPE'),
    });

    expect(text(el)).not.toContain('inscrits au journal d');
  });

  it('follows the stream while unpacking, then reads the batch again (Q-05)', async () => {
    const el = await render({ ...BATCH, status: 'UNPACKING', rejectedEntries: [] });
    expect(fixture.componentInstance.view()).toBe('unpacking');

    stream.next({ status: 'UNPACKING', entriesSeen: 120, fileCount: 117, rejectedFileCount: 3 });
    fixture.detectChanges();
    // Label first in the markup, for screen readers; the number shows above it.
    expect(text(el)).toMatch(/entrées examinées\s*120/);

    // The stream carries counts, not the refused entries: those come from the
    // batch, read once unpacking is over.
    stream.next({ status: 'READING_IDENTITY', entriesSeen: 8, fileCount: 5, rejectedFileCount: 3 });
    stream.complete();
    http.expectOne('/api/imports/b1').flush(BATCH);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.view()).toBe('unpacked');
    expect(text(el)).toContain('../../etc/cron.d/tache');
  });

  it('listens again when the stream is lost while the worker is still unpacking', async () => {
    const unpacking = { ...BATCH, status: 'UNPACKING' as const, rejectedEntries: [] };
    const el = await render(unpacking);
    const second = new Subject<ImportProgressEvent>();
    progress.mockReturnValue(second);
    vi.useFakeTimers();

    // A 502 during a redeploy: EventSource gives up, the worker does not.
    stream.error(new Error('Progress stream closed by the server.'));
    http.expectOne('/api/imports/b1').flush(unpacking);
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MS);

    expect(progress).toHaveBeenCalledTimes(2);
    second.next({ status: 'UNPACKING', entriesSeen: 300, fileCount: 290, rejectedFileCount: 10 });
    fixture.detectChanges();
    expect(text(el)).toMatch(/entrées examinées\s*300/);
  });

  it('stops listening again after a bounded number of losses', async () => {
    const unpacking = { ...BATCH, status: 'UNPACKING' as const, rejectedEntries: [] };
    await render(unpacking);
    progress.mockImplementation(() => throwError(() => new Error('refused')));
    vi.useFakeTimers();

    stream.error(new Error('refused'));
    for (let attempt = 0; attempt <= MAX_RECONNECTS; attempt++) {
      http.expectOne('/api/imports/b1').flush(unpacking);
      await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MS);
    }

    // The first stream, then one per reconnection, and no more.
    expect(progress).toHaveBeenCalledTimes(1 + MAX_RECONNECTS);
    http.expectNone('/api/imports/b1');
  });

  it('shows the measures of an archive a ceiling stopped (RG-07)', async () => {
    const el = await render({
      ...BATCH,
      status: 'FAILED',
      archiveLimit: 'DECOMPRESSION_RATIO',
      archiveSizeBytes: 12 * MB,
      extractedBytesAtAbort: 1.2 * 1024 * MB,
      observedRatio: 101.2,
      rejectedEntries: [{ path: 'bomb.pdf', sizeBytes: null, reason: 'ARCHIVE_LIMIT' }],
    });

    expect(fixture.componentInstance.view()).toBe('aborted');
    expect(text(el)).toContain('dépassait 100 fois la taille');
    expect(text(el)).toContain('12 Mo');
    expect(text(el)).toContain('1,2 Go');
    expect(text(el)).toContain('× 101,2');
    expect(text(el)).toContain('× 100');
    // The entry that tripped the ceiling is not a refusal of its own.
    expect(text(el)).not.toContain('bomb.pdf');
  });

  it('tells an unforeseen failure from a refused archive', async () => {
    const el = await render({ ...BATCH, status: 'FAILED', rejectedEntries: [] });

    expect(fixture.componentInstance.view()).toBe('failed');
    expect(text(el)).toContain("L'import a échoué");
  });
});
