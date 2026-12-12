import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { FacturacionController } from './facturacion.controller';

@Module({
  imports: [AuthModule],
  controllers: [FacturacionController],
  providers: [PrismaService],
  exports: [PrismaService],
})
export class FacturacionModule {}
