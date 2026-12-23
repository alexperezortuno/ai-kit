#!/usr/bin/env node
import { createRequire } from 'node:module';
import { runCliInstallation } from './cli/program.js';

const require = createRequire(import.meta.url);
const packageMetadata = require('../../package.json') as { version: string };
const result = await runCliInstallation(
  process.argv.slice(2),
  packageMetadata.version,
);
if (result.code !== 0) process.exitCode = result.code;
