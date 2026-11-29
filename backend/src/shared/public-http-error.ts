import { HttpException } from '@nestjs/common';

// Only explicitly authored public errors bypass the generic, sanitized HTTP error response.
export class PublicHttpError extends HttpException {
  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super({ error: { code, message, ...(fields ? { fields } : {}) } }, status);
  }
}
