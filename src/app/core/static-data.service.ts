import { Injectable } from '@angular/core';
import { PortfolioData } from './portfolio.models';
import { PortfolioDataSource, PortfolioSnapshot } from './portfolio-data-source';

@Injectable()
export class StaticDataService implements PortfolioDataSource {
  async load(): Promise<PortfolioSnapshot> {
    const response = await fetch('/generated/portfolio.json', {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('Could not load published portfolio data.');
    return (await response.json()) as PortfolioSnapshot;
  }
  async save(_data: PortfolioData, _expected: number): Promise<PortfolioSnapshot> {
    throw new Error('Published portfolio data is read-only.');
  }
  async reset(_expected: number): Promise<PortfolioSnapshot> {
    throw new Error('Published portfolio data is read-only.');
  }
}
