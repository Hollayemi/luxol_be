import {
  Controller, Post, Delete, Param, Query, UseGuards,
  UploadedFile, UploadedFiles, UseInterceptors, BadRequestException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CloudinaryService } from './cloudinary.js';
import { IMAGE_LIMITS, imageFileFilter } from './image-upload.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../generated/prisma/enums.js';

const multerOpts = {
  storage: memoryStorage(),
  limits: IMAGE_LIMITS,
  fileFilter: imageFileFilter,
};

@Controller('upload')
export class CloudinaryController {
  constructor(private readonly cloudinary: CloudinaryService) {}

  // Single upload (any signed-in user) -> { url }
  @UseGuards(JwtAuthGuard)
  @Post()
  @UseInterceptors(FileInterceptor('file', multerOpts))
  async uploadOne(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file');
    const url = await this.cloudinary.upload(file);
    return { url };
  }

  // Bulk upload (staff only) -> { urls: [...] }
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  @Post('bulk')
  @UseInterceptors(FilesInterceptor('files', 10, multerOpts))
  async uploadBulk(@UploadedFiles() files: Express.Multer.File[]) {
    if (!files?.length) throw new BadRequestException('No files');
    const urls = await this.cloudinary.uploadMany(files);
    return { urls };
  }

  // Delete (staff only). The id must be URL-encoded, e.g. luxol%2Fabc123
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  @Delete(':publicId')
  async remove(@Param('publicId') publicId: string, @Query('type') type?: string) {
    const resourceType = type === 'video' || type === 'raw' ? type : 'image';
    return this.cloudinary.delete(decodeURIComponent(publicId), resourceType);
  }
}