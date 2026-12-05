import { Controller, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { AdminGuard } from './auth';
import { PublishService } from './publish.service';

@Controller('admin/publish')
@UseGuards(AdminGuard)
export class PublishController {
  constructor(private readonly publishing: PublishService) {}

  private assertLocal(): void {
    const host = process.env.HOST || '127.0.0.1';
    const loopback =
      host === 'localhost' || host === '::1' || host === '[::1]' || /^127\./.test(host);
    if (process.env.NODE_ENV === 'production' || !loopback) throw new NotFoundException();
  }

  @Post()
  start() {
    this.assertLocal();
    return this.publishing.start();
  }

  @Get('status')
  status() {
    this.assertLocal();
    return { job: this.publishing.status() };
  }

  @Get(':id/logs')
  logs(@Param('id') id: string) {
    this.assertLocal();
    const result = this.publishing.logs(id);
    if (!result) throw new NotFoundException('Publish job not found.');
    return result;
  }
}
