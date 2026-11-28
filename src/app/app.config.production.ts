import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { ViewportScroller } from '@angular/common';
import { provideRouter, TitleStrategy, withInMemoryScrolling } from '@angular/router';
import { PortfolioTitle } from './core/portfolio-title';
import { PortfolioStore } from './core/portfolio-store';
import { SmoothScroller } from './core/smooth-scroller';
import { PORTFOLIO_DATA_SOURCE } from './core/portfolio-data-source';
import { StaticDataService } from './core/static-data.service';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: TitleStrategy, useClass: PortfolioTitle },
    { provide: PORTFOLIO_DATA_SOURCE, useClass: StaticDataService },
    provideAppInitializer(() => inject(PortfolioStore).load()),
    { provide: ViewportScroller, useExisting: SmoothScroller },
    provideRouter(
      routes,
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
    ),
  ],
};
