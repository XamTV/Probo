import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco } from '@jsverse/transloco';
import { DEFAULT_LOCALE, type ImportBatchListItem, LOCALES } from '@probo/shared';

import { SharedTranslocoLoader } from '../i18n/transloco-loader';
import { CampaignImports } from './campaign-imports';

const BASE: ImportBatchListItem = {
  id: 'b1',
  campaignId: 'c1',
  archiveName: 'candidatures.zip',
  status: 'READING_IDENTITY',
  fileCount: 1248,
  rejectedFileCount: 7,
  archiveLimit: null,
  archiveSizeBytes: null,
  extractedBytesAtAbort: null,
  observedRatio: null,
  createdAt: '2026-12-14T09:14:00.000Z',
  completedAt: null,
  importedBy: { name: 'Claire Fontaine', deactivated: false },
};

describe('CampaignImports', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CampaignImports],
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
      ],
    }).compileComponents();
  });

  async function render(list: ImportBatchListItem[], open = true): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(CampaignImports);
    fixture.componentRef.setInput('campaignId', 'c1');
    fixture.componentRef.setInput('open', open);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne('/api/campaigns/c1/imports').flush(list);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (el: HTMLElement): string => (el.textContent ?? '').replace(/\s+/g, ' ');

  it('links each batch to its own screen', async () => {
    const el = await render([BASE]);

    const link = el.querySelector('a') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('candidatures.zip');
    expect(link.getAttribute('href')).toBe('/imports/b1');
    expect(text(el)).toContain('1 248');
  });

  it("keeps a deactivated account's batch attributed to it (US-02)", async () => {
    const el = await render([{ ...BASE, importedBy: { name: 'Marc Lefort', deactivated: true } }]);

    expect(text(el)).toContain('Marc Lefort · compte désactivé');
  });

  it('calls an archive a ceiling stopped refused, not an error', async () => {
    const el = await render([
      { ...BASE, id: 'b2', status: 'FAILED', archiveLimit: 'DECOMPRESSION_RATIO' },
      { ...BASE, id: 'b3', status: 'FAILED' },
    ]);

    expect(text(el)).toContain('Archive refusée');
    expect(text(el)).toContain('Erreur');
  });

  it('points to the deposit when an open campaign has no batch yet', async () => {
    expect(text(await render([], true))).toContain('Importer un lot');
  });
});
