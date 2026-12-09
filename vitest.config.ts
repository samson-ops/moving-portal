import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 30_000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/moving_portal_test',
      ADMIN_2FA: 'false',
      CRM_MCP_URL: 'https://crm.test/mcp',
      CRM_MCP_KEY: 'test',
      CRM_CACHE_SECONDS: '0',
      WIDGET_DEFAULT_KEY: '',
      QUOTE_MODE: 'widget',
      // Test-only key. Never use this anywhere real.
      ENCRYPTION_KEY: 'dGVzdC1vbmx5LWtleS0tLS0tLS0tLS0tLS0tLS0tLS0=',
    },
  },
});
