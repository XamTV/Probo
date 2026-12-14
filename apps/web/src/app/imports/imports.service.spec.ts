import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { ImportProgressEvent } from '@probo/shared';

import { type DepositEvent, ImportsService } from './imports.service';

/** Stands in for the browser's EventSource, which jsdom does not provide. */
class FakeEventSource {
  static readonly CLOSED = 2;
  static last: FakeEventSource | null = null;

  readyState = 1;
  onerror: (() => void) | null = null;
  private readonly listeners = new Map<string, (message: { data: string }) => void>();

  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }

  addEventListener(type: string, listener: (message: { data: string }) => void): void {
    this.listeners.set(type, listener);
  }

  close(): void {
    this.readyState = FakeEventSource.CLOSED;
  }

  emit(event: ImportProgressEvent): void {
    this.listeners.get('progress')?.({ data: JSON.stringify(event) });
  }
}

describe('ImportsService', () => {
  let service: ImportsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ImportsService);
    http = TestBed.inject(HttpTestingController);
    vi.stubGlobal('EventSource', FakeEventSource);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('sends the archive under the field the API reads, and reports its progress', () => {
    const archive = new File(['PK'], 'lot.zip', { type: 'application/zip' });
    const seen: DepositEvent[] = [];
    service.deposit('c1', archive).subscribe((event) => seen.push(event));

    const request = http.expectOne('/api/campaigns/c1/imports');
    const body = request.request.body as FormData;
    expect((body.get('archive') as File).name).toBe('lot.zip');

    request.event({ type: HttpEventType.UploadProgress, loaded: 1, total: 4 });
    request.flush({ id: 'b1' });

    expect(seen[0]).toEqual({ kind: 'sending', fraction: 0.25 });
    expect(seen[1]).toMatchObject({ kind: 'accepted', batch: { id: 'b1' } });
  });

  it('closes the progress stream itself once unpacking is over (Q-05)', () => {
    const seen: string[] = [];
    let completed = false;
    service.progress('b1').subscribe({
      next: (event) => seen.push(event.status),
      complete: () => (completed = true),
    });

    const source = FakeEventSource.last!;
    expect(source.url).toBe('/api/imports/b1/events');

    const counts = { entriesSeen: 3, fileCount: 2, rejectedFileCount: 1 };
    source.emit({ status: 'UNPACKING', ...counts });
    expect(source.readyState).not.toBe(FakeEventSource.CLOSED);

    // Left open, EventSource would read the server's end of stream as a
    // dropped connection and open it again, for ever.
    source.emit({ status: 'READING_IDENTITY', ...counts });
    expect(seen).toEqual(['UNPACKING', 'READING_IDENTITY']);
    expect(source.readyState).toBe(FakeEventSource.CLOSED);
    expect(completed).toBe(true);
  });

  it('closes the stream when the screen leaves', () => {
    const subscription = service.progress('b1').subscribe();
    subscription.unsubscribe();

    expect(FakeEventSource.last!.readyState).toBe(FakeEventSource.CLOSED);
  });
});
