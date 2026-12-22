import {
  BadRequestException,
  Controller,
  Get,
  Module,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@cps/database';
import { JwtAuthGuard, RolesGuard } from '../../auth/guards';
import { Roles } from '../../auth/roles.decorator';
import { FilesService } from '../files/files.module';

type MulterFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

/**
 * Stores a file in the school's own database (see FilesModule) and returns its
 * public URL. Shared with the mailbox module so an email attachment lands in the
 * same place as any other upload.
 *
 * Files uploaded before December 2026 stay on Cloudinary and keep their URLs;
 * nothing new is sent there.
 */
export async function storeFile(
  files: FilesService,
  file: MulterFile,
  _prefix = 'uploads',
): Promise<{ url: string; provider: 'database' }> {
  const { url } = await files.storeBuffer(file.originalname, file.mimetype, file.buffer);
  return { url, provider: 'database' };
}

export type StorableFile = MulterFile;

@ApiTags('media')
@Controller('media')
export class MediaController {
  constructor(private files: FilesService) {}

  /** Uploads always work now: files go to the database. */
  @Get('status')
  status() {
    return { uploadsEnabled: true, provider: 'database' };
  }

  /**
   * Kept so an admin page still open from before this change asks, is told
   * direct-to-Cloudinary is off, and falls back to the server path.
   */
  @Post('signature')
  signature() {
    return { enabled: false };
  }

  /** Single-request upload for small files; FileUpload uses the chunked /files/uploads route. */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.MARKETING_ADMIN, Role.CONTENT_EDITOR, Role.HR_ADMIN, Role.ADMISSIONS_ADMIN)
  @Post('upload')
  // multer buffers the whole file in memory, so this route stays capped.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  async upload(@UploadedFile() file: MulterFile, @Req() req: { user?: { id?: string } }) {
    if (!file) throw new BadRequestException('No file received.');
    const { url } = await this.files.storeBuffer(file.originalname, file.mimetype, file.buffer, req.user?.id ?? null);
    return { url, provider: 'database' };
  }
}

@Module({ controllers: [MediaController] })
export class MediaModule {}
