import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import type { ImportBatchListItem } from '@probo/shared';

import { LocaleService } from '../i18n/locale.service';
import { formatDateTime, formatNumber } from './format';
import { ImportsService } from './imports.service';

/**
 * US-07, US-02 — the batches imported into one campaign, newest first.
 *
 * Without it a batch could only be found again by keeping its address. Each
 * row names who imported it, and still does once their account is
 * deactivated: the batch remains theirs.
 */
@Component({
  selector: 'app-campaign-imports',
  imports: [RouterLink, TranslocoDirective],
  templateUrl: './campaign-imports.html',
})
export class CampaignImports {
  private readonly imports = inject(ImportsService);
  private readonly locale = inject(LocaleService).locale;

  readonly campaignId = input.required<string>();
  /** Whether the campaign takes imports now: it decides the empty state. */
  readonly open = input(false);

  protected readonly batches = signal<ImportBatchListItem[] | null>(null);

  constructor() {
    effect(() => {
      const id = this.campaignId();
      void this.imports.listForCampaign(id).then((list) => this.batches.set(list));
    });
  }

  /** A batch an archive ceiling stopped reads "refused", not "error". */
  protected statusKey(batch: ImportBatchListItem): string {
    return batch.status === 'FAILED' && batch.archiveLimit !== null
      ? 'import.list.archiveRefused'
      : `importBatchStatus.${batch.status}`;
  }

  protected date(iso: string): string {
    return formatDateTime(iso, this.locale());
  }

  protected count(value: number): string {
    return formatNumber(value, this.locale());
  }
}
