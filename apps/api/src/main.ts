import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { CONFIG, type Config } from './config.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  logger: ['error', 'warn', 'log'],
});
const config = app.get<Config>(CONFIG);

app.set('trust proxy', 1); // solo Nginx está delante
app.disable('x-powered-by');
app.use(cookieParser());
app.use((_req: unknown, res: { setHeader(n: string, v: string): void }, next: () => void) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.setGlobalPrefix('api/v1');
app.useGlobalPipes(
  new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
);
app.enableShutdownHooks();

if (config.documentacion) {
  const doc = new DocumentBuilder().setTitle('CONSTRUCT COST').setVersion('1').build();
  SwaggerModule.setup('api/v1/documentacion', app, () => SwaggerModule.createDocument(app, doc));
}

await app.listen(config.puerto, '0.0.0.0');
