import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  type ImportBatchDetail,
  type ImportProgressEvent,
  type IngestionLimitsView,
  isSecurityIncident,
  isUnpacking,
  type RejectionReason,
} from '@probo/shared';
import type { Subscription } from 'rxjs';

import { LocaleService } from '../i18n/locale.service';
import { formatDateTime, formatNumber, formatSize } from './format';
import { ImportsService } from './imports.service';

/**
 * The four things a batch can be, for lot 3. Lot 4 adds the identity reading,
 * the reconciliation and the analysis after `unpacked`.
 */
export type BatchView = 'unpacking' | 'unpacked' | 'aborted' | 'failed';

/** How long to wait before listening again to a stream lost mid-unpacking. */
export const RECONNECT_DELAY_MS = 5_000;

/** Losses in a row after which the screen stops listening again. */
export const MAX_RECONNECTS = 5;

/**
 * US-07 — one batch, from the moment it is accepted. One screen and not
 * three: a batch moves from one state to the next under the user's eyes, and
 * the address they keep must not change with it.
 *
 * While unpacking it listens to the progress stream (Q-05); once that is
 * over it reads the batch again, for the refused entries the stream does not
 * carry.
 */
@Component({
  selector: 'app-import-batch',
  imports: [RouterLink, TranslocoDirective],
  templateUrl: './import-batch.html',
})
export class ImportBatch {
  private readonly imports = inject(ImportsService);
  private readonly route = inject(ActivatedRoute);
  private readonly locale = inject(LocaleService).locale;

  protected readonly batch = signal<ImportBatchDetail | null>(null);
  protected readonly live = signal<ImportProgressEvent | null>(null);
  protected readonly limits = signal<IngestionLimitsView | null>(null);

  readonly view = computed((): BatchView | null => {
    const batch = this.batch();
    if (batch === null) return null;
    const status = this.live()?.status ?? batch.status;
    if (isUnpacking(status)) return 'unpacking';
    if (status === 'FAILED') return batch.archiveLimit === null ? 'failed' : 'aborted';
    return 'unpacked';
  });

  /** The counts, live while unpacking, as stored afterwards. */
  protected readonly counts = computed(() => {
    const live = this.live();
    const batch = this.batch();
    return {
      seen: live?.entriesSeen ?? (batch ? batch.fileCount + batch.rejectedFileCount : 0),
      retained: live?.fileCount ?? batch?.fileCount ?? 0,
      refused: live?.rejectedFileCount ?? batch?.rejectedFileCount ?? 0,
    };
  });

  /** The entry that tripped a ceiling is shown on the refusal card, not here. */
  protected readonly refusedEntries = computed(
    () => this.batch()?.rejectedEntries.filter((e) => e.reason !== 'ARCHIVE_LIMIT') ?? [],
  );

  protected readonly anyIncident = computed(() =>
    this.refusedEntries().some((e) => isSecurityIncident(e.reason)),
  );

  private stream: Subscription | null = null;
  private reconnect: ReturnType<typeof setTimeout> | null = null;
  private losses = 0;
  private destroyed = false;

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id !== null) {
      void this.load(id);
      void this.imports.limits().then((l) => this.limits.set(l));
    }
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stream?.unsubscribe();
      if (this.reconnect !== null) clearTimeout(this.reconnect);
    });
  }

  private async load(id: string): Promise<void> {
    const batch = await this.imports.findOne(id);
    this.batch.set(batch);
    if (isUnpacking(batch.status)) this.listen(id);
  }

  private listen(id: string): void {
    if (this.destroyed) return;
    this.stream = this.imports.progress(id).subscribe({
      next: (event) => {
        this.losses = 0;
        this.live.set(event);
      },
      // Over, or lost: either way the stored batch is the truth from here.
      complete: () => void this.settle(id),
      error: () => void this.settle(id),
    });
  }

  private async settle(id: string): Promise<void> {
    const batch = await this.imports.findOne(id);
    this.batch.set(batch);
    if (!isUnpacking(batch.status)) {
      this.live.set(null);
      return;
    }

    // Lost while the worker is still unpacking — a 502 during a redeploy, say.
    // EventSource gives up on an HTTP error; the worker does not. Listen again,
    // a bounded number of times, so that a stream refused for good does not
    // become the reconnection loop the service closes the stream to avoid.
    if (this.losses >= MAX_RECONNECTS) return;
    this.losses += 1;
    this.reconnect = setTimeout(() => this.listen(id), RECONNECT_DELAY_MS);
  }

  protected incident(reason: RejectionReason): boolean {
    return isSecurityIncident(reason);
  }

  protected size(bytes: number | null): string {
    return bytes === null ? '—' : formatSize(bytes, this.locale());
  }

  protected count(value: number): string {
    return formatNumber(value, this.locale());
  }

  protected ratio(value: number | null): string {
    return value === null ? '—' : `× ${formatNumber(value, this.locale(), 1)}`;
  }

  protected date(iso: string): string {
    return formatDateTime(iso, this.locale());
  }

  /**
   * The ceiling that stopped the batch, in its own unit. `bare` drops the "×"
   * of a ratio, for the sentence that already says "times".
   */
  protected ceiling(bare = false): string {
    const batch = this.batch();
    const limits = this.limits();
    if (batch === null || limits === null) return '—';
    switch (batch.archiveLimit) {
      case 'DECOMPRESSION_RATIO':
        return bare
          ? this.count(limits.maxDecompressionRatio)
          : this.ratio(limits.maxDecompressionRatio);
      case 'EXTRACTED_SIZE':
        return this.size(limits.maxExtractedBytes);
      case 'FILE_COUNT':
        return this.count(limits.maxFileCount);
      default:
        return '—';
    }
  }

  /** The per-file ceiling, which the FILE_TOO_LARGE label quotes. */
  protected maxMb(): string {
    const limits = this.limits();
    return limits === null ? '—' : this.count(limits.maxFileSizeBytes / (1024 * 1024));
  }
}
