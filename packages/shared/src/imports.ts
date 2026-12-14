import type { ArchiveLimit, ImportBatchStatus, RejectionReason } from './enums.js';

/**
 * An import batch as the screens see it — US-07, lot 3.
 *
 * French counterpart: docs/analyse/user-stories.md (US-07) and
 * docs/analyse/regles-gestion.md (RG-07).
 */

/** The form field that carries the archive in the upload request. */
export const ARCHIVE_FIELD = 'archive';

export interface ImportBatchView {
  id: string;
  campaignId: string;
  archiveName: string;
  status: ImportBatchStatus;
  fileCount: number;
  rejectedFileCount: number;
  /** Set only on a batch RG-07 interrupted, with the three measures below. */
  archiveLimit: ArchiveLimit | null;
  archiveSizeBytes: number | null;
  extractedBytesAtAbort: number | null;
  observedRatio: number | null;
  createdAt: string;
  completedAt: string | null;
}

/**
 * A batch in the list of a campaign's imports. Who imported it stays on the
 * row after their account is deactivated (US-02): the batch is theirs still.
 */
export interface ImportBatchListItem extends ImportBatchView {
  /** Null only if the account itself no longer exists. */
  importedBy: { name: string; deactivated: boolean } | null;
}

export interface RejectedEntryView {
  path: string;
  sizeBytes: number | null;
  reason: RejectionReason;
}

export interface ImportBatchDetail extends ImportBatchView {
  rejectedEntries: RejectedEntryView[];
}

/**
 * What the progress stream pushes (Q-05, 11/11/2026). The first event is the
 * batch as stored, so closing the screen and opening it again loses nothing.
 */
export interface ImportProgressEvent {
  status: ImportBatchStatus;
  /** Entries examined so far, accepted or not. */
  entriesSeen: number;
  fileCount: number;
  rejectedFileCount: number;
}

/**
 * Whether a batch is still being unpacked — the only phase lot 3 reports on.
 * Past it the batch waits for the identity reading of lot 4, and the progress
 * stream closes: the screen must stop listening there too, or EventSource
 * reconnects on its own and reopens a stream that has nothing left to say.
 */
export function isUnpacking(status: ImportBatchStatus): boolean {
  return status === 'PENDING' || status === 'UNPACKING';
}

/**
 * The two refusals that are attacks rather than accidents. The worker writes
 * them to the audit log, and the import screen highlights them: one rule, so
 * the screen never says "logged" of an entry that was not.
 */
export function isSecurityIncident(reason: RejectionReason): boolean {
  return reason === 'PATH_ESCAPE' || reason === 'NOT_REGULAR_FILE';
}

/**
 * The RG-07 ceilings in force, as the deposit screen announces them. Read from
 * the server's environment, so that the screen never promises a limit the
 * server does not apply.
 */
export interface IngestionLimitsView {
  maxFileSizeBytes: number;
  maxFileCount: number;
  maxExtractedBytes: number;
  maxDecompressionRatio: number;
  maxArchiveBytes: number;
}

/**
 * Error codes the upload route answers with, translated by the screen under
 * `import.error.<code>`.
 */
export const ImportErrorCode = {
  NOT_A_ZIP: 'NOT_A_ZIP',
  CAMPAIGN_NOT_ACTIVE: 'CAMPAIGN_NOT_ACTIVE',
  ARCHIVE_MISSING: 'ARCHIVE_MISSING',
} as const;
export type ImportErrorCode = (typeof ImportErrorCode)[keyof typeof ImportErrorCode];
