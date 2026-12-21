import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { TestApp } from '@/test/TestApp';
import type { NsitePromptState } from '@/hooks/useNsiteSignerRpc';
import { NsitePermissionPrompt } from './NsitePermissionPrompt';

function show(prompt: Omit<NsitePromptState, 'id'>) {
  render(
    <TestApp>
      <NsitePermissionPrompt appName="Some Site" prompt={{ id: 1, ...prompt }} onResolve={vi.fn()} />
    </TestApp>,
  );
}

describe('NsitePermissionPrompt remember wording', () => {
  it('says a remembered decrypt lets the site read all encrypted messages', async () => {
    show({ type: 'nip44.decrypt', kind: null, rememberMode: 'always' });
    expect(await screen.findByLabelText('Always let this site read your encrypted messages')).toBeInTheDocument();
    expect(screen.queryByText('Remember for this site')).toBeNull();
  });

  it('says a remembered encrypt lets the site encrypt as the user', async () => {
    show({ type: 'nip04.encrypt', kind: null, rememberMode: 'always' });
    expect(await screen.findByLabelText('Always let this site encrypt messages as you')).toBeInTheDocument();
  });

  it('names the kind a remembered signature covers', async () => {
    show({ type: 'signEvent', kind: 7, event: { kind: 7, content: '+', tags: [] }, rememberMode: 'always' });
    expect(await screen.findByLabelText('Always let this site sign events of this kind (Reaction) as you')).toBeInTheDocument();
  });

  it('offers no remember option when the request is never remembered', async () => {
    show({ type: 'signEvent', kind: 5, event: { kind: 5, content: '', tags: [] }, rememberMode: 'never' });
    expect(await screen.findByText('Permission request')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
