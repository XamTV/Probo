import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ImportErrorCode, type IngestionLimitsView } from '@probo/shared';
import type { Subscription } from 'rxjs';

import { LocaleService } from '../i18n/locale.service';
import { CampaignsService, type CampaignView } from '../campaigns/campaigns.service';
import { formatNumber, formatSize } from './format';
import { ImportsService } from './imports.service';

/** Why a deposit did not go through, as a key under `import.error`. */
export type DepositError = ImportErrorCode | 'NOT_ZIP_NAME' | 'TOO_LARGE' | 'UNAVAILABLE';

/**
 * US-07 — depositing an archive into a campaign. CU-04, steps 1 to 3.
 *
 * The screen checks the name and the size before sending, to spare a 3 GB
 * upload that the server would refuse at its first byte. It decides nothing:
 * the server checks the same things again, and more.
 */
@Component({
  selector: 'app-import-deposit',
  imports: [RouterLink, TranslocoDirective],
  templateUrl: './import-deposit.html',
})
export class ImportDeposit {
  private readonly imports = inject(ImportsService);
  private readonly campaigns = inject(CampaignsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly locale = inject(LocaleService).locale;

  protected readonly campaign = signal<CampaignView | null>(null);
  protected readonly limits = signal<IngestionLimitsView | null>(null);
  protected readonly dragging = signal(false);
  /** Between 0 and 1 while the archive travels, null otherwise. */
  protected readonly sending = signal<number | null>(null);
  protected readonly error = signal<DepositError | null>(null);

  /** CU-04 2b: only an active campaign takes an import. */
  protected readonly open = computed(() => this.campaign()?.status === 'ACTIVE');
  protected readonly percent = computed(() => Math.round((this.sending() ?? 0) * 100));

  private upload: Subscription | null = null;

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id !== null) {
      void this.campaigns.findOne(id).then((c) => this.campaign.set(c));
      void this.imports.limits().then((l) => this.limits.set(l));
    }
    inject(DestroyRef).onDestroy(() => this.upload?.unsubscribe());
  }

  protected size(bytes: number): string {
    return formatSize(bytes, this.locale());
  }

  protected count(value: number): string {
    return formatNumber(value, this.locale());
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (this.open() && this.sending() === null) this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files.item(0);
    if (file) this.send(file);
  }

  protected onPick(input: HTMLInputElement): void {
    const file = input.files?.item(0);
    // Cleared, so that picking the same file again after a refusal fires.
    input.value = '';
    if (file) this.send(file);
  }

  /** Visible to the tests: it is the whole of the screen's own judgement. */
  send(file: File): void {
    const campaign = this.campaign();
    const limits = this.limits();
    if (campaign === null || !this.open() || this.sending() !== null) return;

    this.error.set(null);
    if (!file.name.toLowerCase().endsWith('.zip')) {
      this.error.set('NOT_ZIP_NAME');
      return;
    }
    if (limits !== null && file.size > limits.maxArchiveBytes) {
      this.error.set('TOO_LARGE');
      return;
    }

    this.sending.set(0);
    this.upload = this.imports.deposit(campaign.id, file).subscribe({
      next: (event) => {
        if (event.kind === 'sending') this.sending.set(event.fraction);
        else void this.router.navigate(['/imports', event.batch.id]);
      },
      error: (failure: unknown) => {
        this.sending.set(null);
        this.error.set(reasonOf(failure));
      },
    });
  }
}

function reasonOf(failure: unknown): DepositError {
  if (!(failure instanceof HttpErrorResponse)) return 'UNAVAILABLE';
  // Multer answers 413 once the stream passes the ceiling.
  if (failure.status === 413) return 'TOO_LARGE';
  const code = (failure.error as { message?: unknown } | null)?.message;
  return typeof code === 'string' && code in ImportErrorCode
    ? (code as ImportErrorCode)
    : 'UNAVAILABLE';
}
