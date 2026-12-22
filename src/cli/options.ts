export interface CliOptions {
  languages: string[];
  frameworks: string[];
  databases: string[];
  runtime: string;
  provider: string | null;
  workflow: string;
  skills: string[];
  target: string;
  dryRun: boolean;
  json: boolean;
}

export const defaultOptions: CliOptions = {
  languages: [],
  frameworks: [],
  databases: [],
  runtime: 'opencode',
  provider: null,
  workflow: 'simple',
  skills: [],
  target: '.',
  dryRun: false,
  json: false,
};

export class CliArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliArgumentError';
  }
}
