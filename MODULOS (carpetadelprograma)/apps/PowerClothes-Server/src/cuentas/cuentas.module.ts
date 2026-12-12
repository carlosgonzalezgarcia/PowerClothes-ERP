import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { CuentasController } from './cuentas.controller';

@Module({
  imports: [AuthModule],
  controllers: [CuentasController],
  providers: [PrismaService],
  exports: [PrismaService],
})
export class CuentasModule {}
