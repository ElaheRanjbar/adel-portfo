import { sectionHtml } from '../../../shared/portfolio-content';
import { TEXT_COLOR } from '../../../shared/text-color';
import { Injectable, inject } from '@angular/core';
import DOMPurify from 'dompurify';
import { MediaUrlResolver } from './media-url-resolver';
import { CaseSection } from './portfolio.models';

@Injectable({ providedIn: 'root' })
export class RichHtml {
  private readonly media = inject(MediaUrlResolver);

  sanitize(html: string): string {
    const clean = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe'],
      ALLOWED_URI_REGEXP:
        /^(?:(?:https?|mailto|tel|blob|asset):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    });
    const doc = new DOMParser().parseFromString(clean, 'text/html');
    // Keep editor text colors, alignment and media sizing, without arbitrary CSS.
    for (const element of doc.body.querySelectorAll<HTMLElement>('[style]')) {
      const style = element.style;
      const allowed: [string, string][] = [];
      for (const name of Array.from(style)) {
        const value = style.getPropertyValue(name).trim();
        if (
          (name === 'color' && TEXT_COLOR.test(value)) ||
          (name === 'text-align' && /^(left|right|center|justify|start|end)$/.test(value)) ||
          (['width', 'height', 'max-width', 'margin-left', 'margin-right'].includes(name) &&
            /^(auto|0|\d+(?:\.\d+)?(?:px|%|em|rem))$/.test(value)) ||
          (name === 'float' && /^(left|right|none)$/.test(value))
        )
          allowed.push([name, value]);
      }
      element.removeAttribute('style');
      for (const [name, value] of allowed) element.style.setProperty(name, value);
    }
    for (const anchor of doc.body.querySelectorAll('a')) {
      anchor.setAttribute('rel', 'noopener noreferrer');
      if (anchor.getAttribute('href')?.startsWith('asset:')) anchor.setAttribute('download', '');
    }
    return doc.body.innerHTML;
  }

  storage(html: string): string {
    return this.rewrite(this.sanitize(html), (url) => this.media.reference(url));
  }

  view(html: string): string {
    return this.sanitize(this.rewrite(html, (url) => this.media.url(url)));
  }

  async editable(html: string): Promise<string> {
    const references = [...new Set(html.match(/asset:[\w-]+/g) || [])];
    await Promise.all(references.map((id) => this.media.resolve(id)));
    return this.view(html);
  }

  section(section: CaseSection): string {
    return sectionHtml(section);
  }

  private rewrite(html: string, resolve: (url: string) => string): string {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const element of doc.body.querySelectorAll('img[src],a[href]')) {
      const attribute = element.tagName === 'IMG' ? 'src' : 'href';
      const value = element.getAttribute(attribute) || '';
      if (attribute === 'href' && value.startsWith('asset:')) element.setAttribute('download', '');
      element.setAttribute(attribute, resolve(value));
      // Uploaded images use a single persistent reference, never temporary srcset URLs.
      if (element.tagName === 'IMG' && (value.startsWith('asset:') || value.startsWith('blob:')))
        element.removeAttribute('srcset');
    }
    return doc.body.innerHTML;
  }
}
