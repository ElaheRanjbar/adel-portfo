import { InjectionToken } from '@angular/core';
import { PortfolioData } from './portfolio.models';

export interface PortfolioSnapshot {
  data: PortfolioData;
  revision: number;
}

export interface PortfolioDataSource {
  load(): Promise<PortfolioSnapshot>;
  save(data: PortfolioData, expected: number): Promise<PortfolioSnapshot>;
  reset(expected: number): Promise<PortfolioSnapshot>;
}

export const PORTFOLIO_DATA_SOURCE = new InjectionToken<PortfolioDataSource>(
  'PORTFOLIO_DATA_SOURCE',
);
