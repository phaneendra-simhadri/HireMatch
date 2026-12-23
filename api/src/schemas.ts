import { z } from 'zod';
import type { NewCandidate, NewJob } from './types.ts';

const line = (max: number) => z.string().trim().min(1).max(max);

export const newJob: z.ZodType<NewJob> = z.strictObject({
  title: line(150),
  company: line(150),
  location: line(100),
  remote: z.boolean(),
  minYears: z.int().min(0).max(50),
  description: line(4000),
  requirements: z.array(line(300)).min(1).max(12),
});

export const newCandidate: z.ZodType<NewCandidate> = z.strictObject({
  name: line(150),
  headline: line(200),
  location: line(100),
  years: z.int().min(0).max(60),
  facts: z.array(line(400)).min(1).max(20),
});

export const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const matchQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  eligible: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});
