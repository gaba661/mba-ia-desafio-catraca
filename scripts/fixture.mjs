#!/usr/bin/env node
// npm run fixture -- event [--organizer <email>] --capacity N --price-cents N --status draft|published|cancelled
//                          [--name <texto>] [--venue <texto>] [--starts-at <ISO com offset>]
// npm run fixture -- cancel-event <eventId>
// Roda dentro do app de pé; a última linha do stdout é um JSON. Use `npm run -s` para stdout limpo.
import { execInApp } from './lib/app-exec.mjs';

execInApp(['node', 'dist/cli/fixture.js', ...process.argv.slice(2)]);
