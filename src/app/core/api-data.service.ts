import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client';
import { PortfolioData } from './portfolio.models';
import { PortfolioDataSource, PortfolioSnapshot } from './portfolio-data-source';

@Injectable()
export class ApiDataService implements PortfolioDataSource {
  private readonly api = inject(ApiClient);
  load(): Promise<PortfolioSnapshot> {
    return this.api.request('/portfolio');
  }
  save(data: PortfolioData, expected: number): Promise<PortfolioSnapshot> {
    return this.api.request('/portfolio', { method: 'PUT', body: data, revision: expected });
  }
  reset(expected: number): Promise<PortfolioSnapshot> {
    return this.api.request('/portfolio/reset', { method: 'POST', revision: expected });
  }
}
