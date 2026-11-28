import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class MediaUrlResolver {
  url(value: string | undefined): string {
    return value?.startsWith('asset:') ? '' : value || '';
  }
  reference(value: string): string {
    return value;
  }
  async resolve(value: string): Promise<string> {
    const url = this.url(value);
    if (!url) throw new Error('File is unavailable.');
    return url;
  }
}
