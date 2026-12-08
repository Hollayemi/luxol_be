import { BadRequestException } from "@nestjs/common";

export const ALLOWED_IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"];
export const IMAGE_LIMITS = { fileSize: 5 * 1024 * 1024 };

/** multer fileFilter: images only. Never trust the client for anything else. */
export const imageFileFilter = (
  _req: unknown,
  file: { mimetype: string },
  cb: (error: Error | null, accept: boolean) => void,
) => {
  if (!ALLOWED_IMAGE_MIME.includes(file.mimetype)) {
    return cb(new BadRequestException("Only JPEG, PNG or WebP images are allowed"), false);
  }
  cb(null, true);
};