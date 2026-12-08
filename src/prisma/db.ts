import 'dotenv/config';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d.js';
// Plain JSON import: this project compiles to CommonJS, where `with { type: 'json' }`
// is not allowed (it only applies to ES modules). resolveJsonModule handles it.
import contractJson from './contract.json';

export const contract = contractFromJson<Contract>(contractJson);

export const db = postgres({
  contract,
  url: process.env['DATABASE_URL']!,
});
