import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

/** 테스트에서 in-memory 저장소 사용 */
export const STORAGE_USE_MEMORY = 'STORAGE_USE_MEMORY';

@Injectable()
export class SupabaseStorageService {
  private readonly logger = new Logger(SupabaseStorageService.name);
  private readonly client: SupabaseClient | null;
  private readonly bucket: string;
  private readonly memory = new Map<string, Buffer>();
  private readonly useMemory: boolean;

  constructor(private readonly config: ConfigService) {
    this.bucket =
      this.config.get<string>('SUPABASE_STORAGE_BUCKET') ?? 'uploads';
    this.useMemory =
      this.config.get<string>(STORAGE_USE_MEMORY) === 'true' ||
      this.config.get<string>('NODE_ENV') === 'test';

    const url = this.config.get<string>('SUPABASE_URL');
    const key = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.client =
      !this.useMemory && url && key ? createClient(url, key) : null;
  }

  async upload(path: string, buffer: Buffer, mimeType: string): Promise<void> {
    if (this.useMemory || !this.client) {
      this.memory.set(path, buffer);
      return;
    }

    const { error } = await this.client.storage
      .from(this.bucket)
      .upload(path, buffer, { contentType: mimeType, upsert: false });

    if (error) {
      this.logger.error(`Storage upload failed: ${error.message}`);
      throw error;
    }
  }

  async download(path: string): Promise<Buffer> {
    if (this.useMemory || !this.client) {
      const buf = this.memory.get(path);
      if (!buf) {
        throw new Error(`Storage object not found: ${path}`);
      }
      return buf;
    }

    const { data, error } = await this.client.storage
      .from(this.bucket)
      .download(path);

    if (error || !data) {
      throw error ?? new Error(`Storage download failed: ${path}`);
    }

    return Buffer.from(await data.arrayBuffer());
  }

  /** 테스트용: 업로드 직후 파싱에 buffer 전달 시 storage 우회 */
  seedMemory(path: string, buffer: Buffer): void {
    this.memory.set(path, buffer);
  }
}
