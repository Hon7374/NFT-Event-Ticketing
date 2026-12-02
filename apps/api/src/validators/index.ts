import { z } from 'zod';
import { addressSchema, idSchema } from '@nfticket/shared';
export const addressBody = z.object({ address: addressSchema }).strict();
export const authBody = z.object({ address: addressSchema, nonce: z.string().regex(/^[0-9a-f]{64}$/), signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/) }).strict();
export const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(50).default(12) });
export const eventQuery = pageSchema.extend({ search: z.string().max(120).optional(), status: z.enum(['open', 'upcoming', 'closed', 'paused', 'soldout', 'cancelled']).optional(), category: z.string().max(40).optional(), managed: z.enum(['true']).optional(), staff: z.enum(['true']).optional() });
export function parseId(value: unknown): string { return idSchema.parse(value); }
