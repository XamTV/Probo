import { HttpClient, HttpEventType } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ARCHIVE_FIELD,
  type ImportBatchDetail,
  type ImportBatchListItem,
  type ImportBatchView,
  type ImportProgressEvent,
  type IngestionLimitsView,
  isUnpacking,
} from '@probo/shared';
import { Observable, filter, firstValueFrom, map } from 'rxjs';

/** What an upload reports while the archive travels, then once it has landed. */
export type DepositEvent =
  { kind: 'sending'; fraction: number } | { kind: 'accepted'; batch: ImportBatchView };

/**
 * US-07 — the archive deposit and what becomes of it, over HTTP.
 *
 * Nothing here knows a ceiling: the screen announces the ones the server
 * returns, and the server enforces them whatever the screen says.
 */
@Injectable({ providedIn: 'root' })
export class ImportsService {
  private readonly http = inject(HttpClient);

  limits(): Promise<IngestionLimitsView> {
    return firstValueFrom(this.http.get<IngestionLimitsView>('/api/ingestion-limits'));
  }

  listForCampaign(campaignId: string): Promise<ImportBatchListItem[]> {
    return firstValueFrom(
      this.http.get<ImportBatchListItem[]>(`/api/campaigns/${campaignId}/imports`),
    );
  }

  findOne(id: string): Promise<ImportBatchDetail> {
    return firstValueFrom(this.http.get<ImportBatchDetail>(`/api/imports/${id}`));
  }

  /**
   * Sends the archive as multipart form data. An archive can weigh 3 GB, so
   * the upload reports how far it has gone: a bar that does not move for
   * minutes reads as a frozen page.
   */
  deposit(campaignId: string, archive: File): Observable<DepositEvent> {
    const body = new FormData();
    body.append(ARCHIVE_FIELD, archive, archive.name);

    return this.http
      .post<ImportBatchView>(`/api/campaigns/${campaignId}/imports`, body, {
        observe: 'events',
        reportProgress: true,
      })
      .pipe(
        map((event): DepositEvent | null => {
          if (event.type === HttpEventType.UploadProgress) {
            const total = event.total ?? archive.size;
            return { kind: 'sending', fraction: total > 0 ? event.loaded / total : 0 };
          }
          if (event.type === HttpEventType.Response && event.body !== null) {
            return { kind: 'accepted', batch: event.body };
          }
          return null;
        }),
        filter((event): event is DepositEvent => event !== null),
      );
  }

  /**
   * Q-05 — the progress stream of one batch, over Server-Sent Events.
   *
   * The session cookie travels with EventSource on the same origin. The
   * stream is closed here as soon as unpacking is over: the server ends it
   * too, but EventSource treats an ended stream as a dropped connection and
   * reconnects on its own.
   */
  progress(id: string): Observable<ImportProgressEvent> {
    return new Observable<ImportProgressEvent>((subscriber) => {
      const source = new EventSource(`/api/imports/${id}/events`);

      source.addEventListener('progress', (message) => {
        const event = JSON.parse((message as MessageEvent<string>).data) as ImportProgressEvent;
        subscriber.next(event);
        if (!isUnpacking(event.status)) {
          source.close();
          subscriber.complete();
        }
      });

      // A refused or lost stream: the screen falls back to reading the batch.
      source.onerror = () => {
        if (source.readyState === EventSource.CLOSED) {
          subscriber.error(new Error('Progress stream closed by the server.'));
        }
      };

      return () => source.close();
    });
  }
}
