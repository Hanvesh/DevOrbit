import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import App from './App';

const jsonResponse = (data: unknown) => ({ ok: true, json: async () => data });

describe('DevOrbit dashboard', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/projects')) return jsonResponse([]);
      if (url.endsWith('/ai/budget/summary')) return jsonResponse([]);
      if (url.endsWith('/health')) return jsonResponse({ status: 'ok' });
      if (url.endsWith('/ai/budget/policy')) return jsonResponse({ cap_percentage: 40 });
      return jsonResponse({});
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('loads the dashboard and default global budget policy', async () => {
    render(<App />);
    expect(screen.getByText('Developer Dashboard')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Connected')).toBeInTheDocument());
    expect(screen.getAllByText('40%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('No repositories yet')).toBeInTheDocument();
  });
});
