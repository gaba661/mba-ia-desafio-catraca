#!/usr/bin/env node
// npm run seed — reaplica a seed (idempotente) no app de pé.
import { execInApp } from './lib/app-exec.mjs';

execInApp(['node', 'dist/cli/seed.js']);
