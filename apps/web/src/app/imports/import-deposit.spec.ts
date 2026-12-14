import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { provideTransloco } from '@jsverse/transloco';
import { DEFAULT_LOCALE, type IngestionLimitsView, LOCALES } from '@probo/shared';

import type { CampaignView } from '../campaigns/campaigns.service';
import { SharedTranslocoLoader } from '../i18n/transloco-loader';
import { ImportDeposit } from './import-deposit';

const MB = 1024 * 1024;

const CAMPAIGN = { id: 'c1', name: 'Mastère 2027', status: 'ACTIVE' } as CampaignView;

const LIMITS: IngestionLimitsView = {
  maxFileSizeBytes: 20 * MB,
  maxFileCount: 4000,
  maxExtractedBytes: 4096 * MB,
  maxDecompressionRatio: 100,
  maxArchiveBytes: 3072 * MB,
};

/** A file whose size is declared, not allocated: 3 GB of zeros would not fit. */
function archive(name: string, size = 10): File {
  const file = new File(['PK'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('ImportDeposit', () => {
  let fixture: ComponentFixture<ImportDeposit>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ImportDeposit],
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
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map([['id', 'c1']]) } } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  async function render(campaign: CampaignView = CAMPAIGN): Promise<HTMLElement> {
    fixture = TestBed.createComponent(ImportDeposit);
    http.expectOne('/api/campaigns/c1').flush(campaign);
    http.expectOne('/api/ingestion-limits').flush(LIMITS);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (el: HTMLElement): string => (el.textContent ?? '').replace(/\s+/g, ' ');

  it('announces the ceilings the server returns, not numbers of its own', async () => {
    const el = await render();

    expect(text(el)).toContain('3 Go');
    expect(text(el)).toContain('20 Mo');
    expect(text(el)).toContain('4 000');
  });

  it('refuses a file that is not named .zip, without sending it', async () => {
    const el = await render();

    fixture.componentInstance.send(archive('dossier.rar'));
    fixture.detectChanges();

    http.expectNone('/api/campaigns/c1/imports');
    expect(text(el)).toContain('Seule une archive .zip est acceptée.');
  });

  it('refuses an archive over the ceiling before a 3 GB upload starts', async () => {
    const el = await render();

    fixture.componentInstance.send(archive('lot.zip', 3072 * MB + 1));
    fixture.detectChanges();

    http.expectNone('/api/campaigns/c1/imports');
    expect(text(el)).toContain('Cette archive dépasse 3 Go');
  });

  it('opens the batch once the server has accepted the archive', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture.componentInstance.send(archive('lot.zip'));
    http.expectOne('/api/campaigns/c1/imports').flush({ id: 'b1' });

    expect(navigate).toHaveBeenCalledWith(['/imports', 'b1']);
  });

  it('says why the server refused, from its error code', async () => {
    const el = await render();

    fixture.componentInstance.send(archive('lot.zip'));
    http
      .expectOne('/api/campaigns/c1/imports')
      .flush({ message: 'NOT_A_ZIP' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(text(el)).toContain("Ce fichier n'est pas une archive ZIP lisible.");
  });

  it('takes no import into a campaign that is not active (CU-04 2b)', async () => {
    const el = await render({ ...CAMPAIGN, status: 'DRAFT' });

    fixture.componentInstance.send(archive('lot.zip'));

    http.expectNone('/api/campaigns/c1/imports');
    expect(text(el)).toContain('Seule une campagne active accepte un import.');
  });
});
