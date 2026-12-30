export interface CliOptions {
  languages: string[];
  frameworks: string[];
  databases: string[];
  runtime: string;
  provider: string | null;
  workflow: string;
  skills: string[];
  kit: string | undefined;
  target: string;
  dryRun: boolean;
  json: boolean;
  apm: boolean;
  mcp: string[];
}

export const defaultOptions: CliOptions = {
  languages: [],
  frameworks: [],
  databases: [],
  runtime: 'opencode',
  provider: null,
  workflow: 'simple',
  skills: [],
  kit: undefined,
  target: '.',
  dryRun: false,
  json: false,
  apm: false,
  mcp: [],
};

export class CliArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliArgumentError';
  }
}
