import { Module, Controller, Get } from '@nestjs/common';
import { Database } from './database';
import { AuthController, AuthService, AdminGuard } from './auth';
import { PortfolioRepository } from './portfolio.repository';
import { PortfolioController } from './portfolio.controller';
import { MediaController } from './media.controller';
import { PublishController } from './publish.controller';
import { PublishService } from './publish.service';
@Controller('health')
class HealthController {
  constructor(private readonly database: Database) {}
  @Get() health() {
    this.database.sql.prepare('SELECT 1').get();
    return { status: 'ok' };
  }
}
@Module({
  controllers: [
    HealthController,
    AuthController,
    PortfolioController,
    MediaController,
    PublishController,
  ],
  providers: [Database, AuthService, AdminGuard, PortfolioRepository, PublishService],
})
export class AppModule {}
