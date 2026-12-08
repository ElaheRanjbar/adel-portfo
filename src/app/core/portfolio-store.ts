import { migrateCaseSections } from '../../../shared/portfolio-content';
import { Injectable, inject, signal } from '@angular/core';
import { PortfolioData } from './portfolio.models';
import { PORTFOLIO_DATA_SOURCE, PortfolioSnapshot } from './portfolio-data-source';
@Injectable({ providedIn: 'root' })
export class PortfolioStore {
  private readonly source = inject(PORTFOLIO_DATA_SOURCE);
  private readonly state = signal<PortfolioData>(null!);
  readonly data = this.state.asReadonly();
  readonly revision = signal(0);
  readonly loaded = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly saving = signal(false);
  private accept(snapshot: PortfolioSnapshot): void {
    if (!snapshot.data?.hero || !snapshot.data?.header || !Number.isInteger(snapshot.revision))
      throw new Error('The server returned invalid portfolio content.');
    for (const detail of Object.values(snapshot.data.detailedCaseStudies))
      migrateCaseSections(detail);
    this.state.set(snapshot.data);
    this.revision.set(snapshot.revision);
    this.loaded.set(true);
  }
  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.accept(await this.source.load());
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not load portfolio.');
    } finally {
      this.loading.set(false);
    }
  }
  draft(): PortfolioData {
    return structuredClone(this.data());
  }
  async save(data: PortfolioData, expected = this.revision()): Promise<void> {
    if (this.saving()) throw new Error('A save is already in progress.');
    this.saving.set(true);
    try {
      this.accept(await this.source.save(data, expected));
    } finally {
      this.saving.set(false);
    }
  }
  async reset(expected = this.revision()): Promise<void> {
    this.saving.set(true);
    try {
      this.accept(await this.source.reset(expected));
    } finally {
      this.saving.set(false);
    }
  }
}
