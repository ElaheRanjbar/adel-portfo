import { sectionOrder } from '../../../../shared/portfolio-content';
import { CaseSection } from '../../core/portfolio.models';
import { RichContent } from '../../shared/rich-content/rich-content';
import { Icon } from '../../shared/icon/icon';
import {
  Component,
  computed,
  inject,
  signal,
  effect,
  afterNextRender,
  DestroyRef,
  ElementRef,
  viewChild,
  afterEveryRender,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { PortfolioStore } from '../../core/portfolio-store';
import { MediaUrl } from '../../core/media-url';
import { PortfolioTag } from '../../shared/portfolio-tag/portfolio-tag';
import { PortfolioLink } from '../../core/portfolio-link';
import { SiteHeader } from '../../shared/site-header/site-header';
import { SiteFooter } from '../../shared/site-footer/site-footer';

@Component({
  selector: 'app-project-detail',
  imports: [RichContent, Icon, MediaUrl, PortfolioTag, SiteHeader, SiteFooter, PortfolioLink],
  templateUrl: './project-detail.html',
  styleUrl: './project-detail.css',
})
export class ProjectDetail {
  readonly store = inject(PortfolioStore);
  readonly sectionOrder = sectionOrder;
  readonly activeSection = signal('challenge');
  readonly activeSlides = signal<Record<string, number>>({});
  readonly expandedImage = signal<{ src: string; caption: string } | null>(null);
  readonly imageDialog = viewChild.required<ElementRef<HTMLDialogElement>>('imageDialog');
  private previousOverflow: string | undefined;
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  readonly project = computed(() => {
    const projects = this.store.data().detailedCaseStudies;
    return projects[this.params().get('id') || 'case-1'];
  });
  gallerySlides(section: CaseSection) {
    return section.gallery?.filter((slide) => !!slide.image) || [];
  }
  slideIndex(section: CaseSection) {
    return this.activeSlides()[section.id] || 0;
  }
  setSlide(section: CaseSection, index: number) {
    this.activeSlides.update((slides) => ({ ...slides, [section.id]: index }));
  }
  openImage(event: Event): void {
    const image = event.target;
    if (
      !(image instanceof HTMLImageElement) ||
      !image.closest('.detail-hero-image-box, .detail-content')
    )
      return;
    if (image.closest('a')) return;
    event.preventDefault();
    const caption = image.closest('figure')?.querySelector('figcaption')?.textContent || image.alt;
    this.expandedImage.set({ src: image.currentSrc || image.src, caption });
    this.previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    this.imageDialog().nativeElement.showModal();
  }
  closeImage(): void {
    this.imageDialog().nativeElement.close();
    this.restoreScrolling();
  }
  restoreScrolling(): void {
    if (this.previousOverflow === undefined) return;
    document.documentElement.style.overflow = this.previousOverflow;
    this.previousOverflow = undefined;
  }
  constructor() {
    this.destroyRef.onDestroy(() => this.restoreScrolling());
    afterEveryRender(() => {
      this.element.nativeElement
        .querySelectorAll('main .detail-hero-image-box img, main .detail-content img')
        .forEach((image) => {
          if (image.closest('a')) return;
          image.setAttribute('tabindex', '0');
          image.setAttribute('role', 'button');
          image.setAttribute(
            'aria-label',
            `Enlarge image: ${image.getAttribute('alt') || 'Case study'}`,
          );
        });
    });
    effect(() => this.activeSection.set(this.project()?.sections[0]?.id || ''));
    afterNextRender(() => {
      const update = () => {
        const sections = Array.from(
          this.element.nativeElement.querySelectorAll<HTMLElement>(
            '.narrative-block:not(.empty-narrative)',
          ),
        );
        const sidebar = this.element.nativeElement.querySelector<HTMLElement>('.detail-sidebar');
        const threshold =
          window.matchMedia('(max-width: 760px)').matches && sidebar
            ? sidebar.getBoundingClientRect().bottom + 24
            : 160;
        const current =
          sections.filter((section) => section.getBoundingClientRect().top <= threshold).at(-1) ||
          sections[0];
        if (current) this.activeSection.set(current.id);
      };
      let frame = 0;
      const schedule = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          update();
        });
      };
      window.addEventListener('scroll', schedule, { passive: true });
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('scroll', schedule);
        cancelAnimationFrame(frame);
      });
    });
  }
  slideBy(section: CaseSection, offset: number): void {
    const count = this.gallerySlides(section).length;
    if (count) this.setSlide(section, (this.slideIndex(section) + offset + count) % count);
  }
}
