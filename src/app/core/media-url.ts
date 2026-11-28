import { Pipe, PipeTransform, inject } from '@angular/core';
import { MediaUrlResolver } from './media-url-resolver';

@Pipe({ name: 'mediaUrl', pure: false })
export class MediaUrl implements PipeTransform {
  private readonly media = inject(MediaUrlResolver);
  transform(value: string | undefined): string {
    return this.media.url(value);
  }
}
