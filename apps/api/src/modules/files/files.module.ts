import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Global,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { IsInt, IsString, MaxLength, Min } from 'class-validator';
import type { Request, Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Files stored in the school's own database.
 *
 * Uploads arrive in pieces (start, send each chunk, complete), so a large video
 * never has to fit in one request: Cloudflare caps a request at 100 MB, and the
 * web proxy and the API would otherwise each hold the whole file in memory.
 * Downloads are streamed a chunk at a time and honour Range requests, which is
 * what lets a browser seek in a video.
 */

/** Size of one stored piece. Small enough to buffer, large enough to be few. */
export const CHUNK_SIZE = 8 * 1024 * 1024;
/** Largest file an admin may upload. */
const MAX_STAFF_BYTES = 300 * 1024 * 1024;
/** Largest file a visitor may attach on a public form (CV, birth certificate, photo). */
const MAX_PUBLIC_BYTES = 20 * 1024 * 1024;
/** What a visitor may upload: documents and pictures, nothing a browser would run. */
const PUBLIC_TYPES = /^(image\/(jpeg|png|gif|webp|heic|heif)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|application\/vnd\.ms-excel|text\/plain)$/;
/**
 * Types safe to show inline on our own origin. Anything else (HTML, SVG, scripts)
 * is served as a download, so an uploaded file can never run as part of the site.
 */
const INLINE_TYPES = /^(image\/(jpeg|png|gif|webp|avif|bmp|heic|heif)|video\/[\w.+-]+|audio\/[\w.+-]+|application\/pdf|text\/plain)$/;

const EXT_FOR_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'audio/mpeg': 'mp3',
  'application/pdf': 'pdf', 'text/plain': 'txt',
};

/** A filename safe for a URL path, keeping (or adding) its extension so type checks by extension work. */
function safeName(name: string, mimeType: string): string {
  let base = (name || 'file').normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!base) base = 'file';
  if (base.length > 80) base = base.slice(-80);
  if (!/\.[a-zA-Z0-9]{2,5}$/.test(base) && EXT_FOR_TYPE[mimeType]) base += `.${EXT_FOR_TYPE[mimeType]}`;
  return base;
}

/** Public origin for file links (emails and link previews need absolute URLs). */
function publicOrigin(): string {
  // The site's public address first: WEB_URL can be a platform hostname (Railway's), and a link
  // stored with that would break when the site moves.
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || process.env.WEB_URL || process.env.PUBLIC_WEB_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (!raw) return '';
  return /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
}

/** Prisma's Bytes type wants a Uint8Array over a plain ArrayBuffer, which a Node Buffer may not be. */
const bytes = (b: Buffer) => new Uint8Array(b);

export function fileUrl(id: string, fileName: string): string {
  return `${publicOrigin()}/api/files/${id}/${encodeURIComponent(fileName)}`;
}

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(private prisma: PrismaService) {}

  /** Starts a chunked upload. */
  async begin(input: { fileName: string; mimeType: string; size: number }, userId: string | null) {
    const mimeType = (input.mimeType || 'application/octet-stream').toLowerCase().slice(0, 120);
    const limit = userId ? MAX_STAFF_BYTES : MAX_PUBLIC_BYTES;
    if (!Number.isInteger(input.size) || input.size <= 0) throw new BadRequestException('The file is empty.');
    if (input.size > limit) {
      throw new BadRequestException(
        `This file is ${(input.size / 1048576).toFixed(1)} MB; the largest allowed is ${limit / 1048576} MB.`,
      );
    }
    if (!userId && !PUBLIC_TYPES.test(mimeType)) {
      throw new BadRequestException('Please attach a PDF, Word document or picture.');
    }
    void this.sweep();
    const file = await this.prisma.storedFile.create({
      data: {
        fileName: safeName(input.fileName, mimeType),
        mimeType,
        sizeBytes: input.size,
        chunkSize: CHUNK_SIZE,
        uploadedById: userId,
      },
    });
    return { id: file.id, chunkSize: CHUNK_SIZE, chunks: Math.ceil(input.size / CHUNK_SIZE) };
  }

  /** Stores one piece. Re-sending a piece (a retry) simply replaces it. */
  async putChunk(id: string, index: number, data: Buffer, userId: string | null) {
    const file = await this.prisma.storedFile.findUnique({ where: { id } });
    if (!file || file.complete) throw new NotFoundException('Upload not found.');
    if (file.uploadedById && file.uploadedById !== userId) throw new ForbiddenException();
    const chunks = Math.ceil(file.sizeBytes / file.chunkSize);
    if (index < 0 || index >= chunks) throw new BadRequestException('Piece out of range.');
    const expected = index === chunks - 1 ? file.sizeBytes - index * file.chunkSize : file.chunkSize;
    if (!Buffer.isBuffer(data) || data.length !== expected) {
      throw new BadRequestException(`Piece ${index} should be ${expected} bytes, got ${data?.length ?? 0}.`);
    }
    await this.prisma.storedFileChunk.upsert({
      where: { fileId_index: { fileId: id, index } },
      create: { fileId: id, index, data: bytes(data) },
      update: { data: bytes(data) },
    });
    return { ok: true };
  }

  /** Checks every piece arrived and makes the file live. */
  async complete(id: string, userId: string | null) {
    const file = await this.prisma.storedFile.findUnique({ where: { id } });
    if (!file) throw new NotFoundException('Upload not found.');
    if (file.uploadedById && file.uploadedById !== userId) throw new ForbiddenException();
    if (!file.complete) {
      const [row] = await this.prisma.$queryRaw<{ n: bigint; bytes: bigint }[]>`
        SELECT count(*)::bigint AS n, coalesce(sum(length(data)), 0)::bigint AS bytes
        FROM stored_file_chunks WHERE "fileId" = ${id}`;
      const chunks = Math.ceil(file.sizeBytes / file.chunkSize);
      if (Number(row.n) !== chunks || Number(row.bytes) !== file.sizeBytes) {
        throw new BadRequestException('Some of the file is missing; please upload it again.');
      }
      await this.prisma.storedFile.update({ where: { id }, data: { complete: true } });
    }
    return { url: fileUrl(file.id, file.fileName), id: file.id };
  }

  /** Stores a file already held in memory (mail attachments, the multipart route). */
  async storeBuffer(fileName: string, mimeType: string, buffer: Buffer, userId: string | null = null) {
    const type = (mimeType || 'application/octet-stream').toLowerCase();
    const name = safeName(fileName, type);
    const file = await this.prisma.$transaction(async (tx) => {
      const f = await tx.storedFile.create({
        data: { fileName: name, mimeType: type, sizeBytes: buffer.length, chunkSize: CHUNK_SIZE, uploadedById: userId },
      });
      const pieces = Math.max(1, Math.ceil(buffer.length / CHUNK_SIZE));
      for (let i = 0; i < pieces; i++) {
        await tx.storedFileChunk.create({
          data: { fileId: f.id, index: i, data: bytes(buffer.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)) },
        });
      }
      return tx.storedFile.update({ where: { id: f.id }, data: { complete: true } });
    }, { timeout: 120_000 });
    return { url: fileUrl(file.id, file.fileName), id: file.id };
  }

  async find(id: string) {
    const file = await this.prisma.storedFile.findUnique({ where: { id } });
    return file?.complete ? file : null;
  }

  /** Yields the bytes from `start` to `end` inclusive, one stored piece at a time. */
  async *read(file: { id: string; chunkSize: number }, start: number, end: number) {
    for (let i = Math.floor(start / file.chunkSize); i <= Math.floor(end / file.chunkSize); i++) {
      const chunk = await this.prisma.storedFileChunk.findUnique({
        where: { fileId_index: { fileId: file.id, index: i } },
        select: { data: true },
      });
      if (!chunk) return;
      const offset = i * file.chunkSize;
      const buf = Buffer.from(chunk.data);
      yield buf.subarray(Math.max(0, start - offset), Math.min(buf.length, end - offset + 1));
    }
  }

  /** Drops uploads abandoned for a day (a closed tab, a lost connection). */
  private async sweep() {
    try {
      const { count } = await this.prisma.storedFile.deleteMany({
        where: { complete: false, createdAt: { lt: new Date(Date.now() - 24 * 3600 * 1000) } },
      });
      if (count) this.logger.log(`Removed ${count} abandoned upload(s).`);
    } catch (e) {
      this.logger.warn(`Sweep failed: ${(e as Error).message}`);
    }
  }
}

/** Lets a request through with or without a login; `req.user` is set when there is one. */
@Injectable()
class OptionalJwtGuard extends AuthGuard('jwt') {
  handleRequest<T>(_err: unknown, user: T): T {
    return (user || null) as T;
  }
}

class BeginUploadDto {
  @IsString() @MaxLength(255) fileName!: string;
  @IsString() @MaxLength(120) mimeType!: string;
  @IsInt() @Min(1) size!: number;
}

type MaybeUser = Request & { user?: { id?: string; sub?: string } | null };
const uid = (req: MaybeUser) => req.user?.id ?? req.user?.sub ?? null;

@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private files: FilesService) {}

  @UseGuards(OptionalJwtGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('uploads')
  begin(@Body() dto: BeginUploadDto, @Req() req: MaybeUser) {
    return this.files.begin(dto, uid(req));
  }

  @UseGuards(OptionalJwtGuard)
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Put('uploads/:id/:index')
  chunk(@Param('id') id: string, @Param('index', ParseIntPipe) index: number, @Req() req: MaybeUser) {
    return this.files.putChunk(id, index, req.body as Buffer, uid(req));
  }

  @UseGuards(OptionalJwtGuard)
  @Post('uploads/:id/complete')
  complete(@Param('id') id: string, @Req() req: MaybeUser) {
    return this.files.complete(id, uid(req));
  }

  /** Public: the link itself (an unguessable id) is the permission, as with any media host. */
  @Get(':id/:name')
  async download(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const file = await this.files.find(id);
    if (!file) {
      res.status(404).json({ message: 'File not found.' });
      return;
    }
    const inline = INLINE_TYPES.test(file.mimeType);
    res.setHeader('Content-Type', inline ? file.mimeType : 'application/octet-stream');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${file.fileName}"`);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('ETag', `"${file.id}"`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    // A locked-down policy for everything but PDFs, whose built-in browser viewer it can break.
    if (file.mimeType === 'application/pdf') res.removeHeader('Content-Security-Policy');
    else res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    if (req.headers['if-none-match'] === `"${file.id}"`) {
      res.status(304).end();
      return;
    }

    let start = 0;
    let end = file.sizeBytes - 1;
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
    if (range && file.sizeBytes > 0) {
      if (range[1] === '') {
        start = Math.max(0, file.sizeBytes - Number(range[2]));
      } else {
        start = Number(range[1]);
        if (range[2] !== '') end = Math.min(end, Number(range[2]));
      }
      if (start > end || start >= file.sizeBytes) {
        res.status(416).setHeader('Content-Range', `bytes */${file.sizeBytes}`).end();
        return;
      }
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${file.sizeBytes}`);
    }
    res.setHeader('Content-Length', String(Math.max(0, end - start + 1)));
    if (req.method === 'HEAD' || file.sizeBytes === 0) {
      res.end();
      return;
    }

    let closed = false;
    req.on('close', () => { closed = true; });
    try {
      for await (const part of this.files.read(file, start, end)) {
        if (closed) break;
        if (!res.write(part)) await new Promise((r) => res.once('drain', r));
      }
    } finally {
      res.end();
    }
  }
}

@Global()
@Module({
  controllers: [FilesController],
  providers: [FilesService],
  exports: [FilesService],
})
export class FilesModule {}
