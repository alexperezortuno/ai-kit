export interface McpServerDefinition {
  name: string;
  command: string;
  args: string[];
  transport: 'stdio' | 'http' | 'sse' | 'streamable-http';
  enabled: boolean;
  requiresFramework?: string;
  projectPathPlaceholder?: string;
}

export const mcpCatalog: ReadonlyArray<McpServerDefinition> = [
  {
    name: 'fetch',
    command: 'uvx',
    args: ['mcp-server-fetch'],
    transport: 'stdio',
    enabled: true,
  },
  {
    name: 'memory',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
    transport: 'stdio',
    enabled: true,
    projectPathPlaceholder: 'MEMORY_FILE_PATH',
  },
  {
    name: 'sequential-thinking',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking'],
    transport: 'stdio',
    enabled: true,
  },
  {
    name: 'filesystem',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem'],
    transport: 'stdio',
    enabled: true,
    projectPathPlaceholder: 'PROJECT_ROOT',
  },
  {
    name: 'time',
    command: 'uvx',
    args: ['mcp-server-time'],
    transport: 'stdio',
    enabled: true,
  },
  {
    name: 'angular',
    command: 'npx',
    args: ['-y', '@angular/cli', 'mcp'],
    transport: 'stdio',
    enabled: true,
    requiresFramework: 'angular',
  },
] as const;

export function findMcpServer(name: string): McpServerDefinition | undefined {
  return mcpCatalog.find((server) => server.name === name);
}

export function getMcpServerNames(): readonly string[] {
  return mcpCatalog.map((server) => server.name);
}