import { readFileSync } from 'node:fs';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { OnboardingModal } from '../OnboardingModal';

/** Walks every step and returns each step's title and text. */
async function walk(onClose = vi.fn(), onComplete = vi.fn()) {
  render(<OnboardingModal open onClose={onClose} onComplete={onComplete} />);
  const steps: Array<{ title: string; text: string }> = [];
  for (let i = 0; i < 20; i++) {
    steps.push({ title: screen.getByRole('heading').textContent ?? '', text: document.body.textContent ?? '' });
    const next = screen.queryByRole('button', { name: 'Next' });
    if (!next) break;
    await userEvent.click(next);
  }
  return { steps, onClose, onComplete };
}

describe('OnboardingModal', () => {
  it('describes only what exists today', async () => {
    const { steps } = await walk();
    expect(steps.map(s => s.title)).toEqual([
      'Welcome to Coach Core AI', 'Your team', 'Practice Planner', 'Smart Playbook', 'Not available yet', 'Ready to get started?',
    ]);
    const available = steps.filter(s => s.title !== 'Not available yet').map(s => s.text).join(' ');
    // Each of these was advertised before it was built. They may only appear on the "Not available yet" step.
    for (const claim of [/\bAI (suggestions|assistant|advice)/i, /AI-powered/i, /analytics/i, /offline/i, /push notifications/i, /demo mode/i, /join a team/i, /rosters?/i, /attendance/i, /share with your team/i]) {
      expect(available).not.toMatch(claim);
    }
  });

  it('says plainly which features are not built', async () => {
    const { steps } = await walk();
    const notYet = steps.find(s => s.title === 'Not available yet')!.text;
    for (const feature of [/AI advice/, /analytics/, /sharing plays/, /offline use/]) expect(notYet).toMatch(feature);
    expect(notYet).toMatch(/not built yet/);
  });

  it('explains who can create and manage a team, and restarts on a new visit', async () => {
    const onClose = vi.fn();
    const onComplete = vi.fn();
    const {rerender} = render(<OnboardingModal open onClose={onClose} onComplete={onComplete} />);
    expect(screen.getByRole('dialog', { name: 'Welcome to Coach Core AI' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const dialog = screen.getByRole('dialog', { name: 'Your team' });
    expect(dialog).toHaveAccessibleDescription(/verify your email.*administrator for coach approval.*Only the team owner/);
    expect(dialog).toHaveTextContent('Step 2 of 6');
    fireEvent(dialog, new Event('cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
    rerender(<OnboardingModal open={false} onClose={onClose} />);
    rerender(<OnboardingModal open onClose={onClose} />);
    expect(screen.getByRole('dialog')).toHaveTextContent('Step 1 of 6');
  });

  it('offers no demo mode and finishes by closing', async () => {
    const { onClose, onComplete } = await walk();
    expect(screen.queryByRole('button', { name: /demo/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Start using Coach Core' }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when closed', () => {
    const { container } = render(<OnboardingModal open={false} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('install prompt and web manifest', () => {
  it('do not promise features that are not built', () => {
    const manifest = readFileSync('public/manifest.json', 'utf8');
    const prompt = readFileSync('src/components/PWAInstallPrompt.tsx', 'utf8').split('<style>')[0];
    for (const claim of [/AI-powered/i, /AI assistant/i, /analytics/i]) expect(manifest).not.toMatch(claim);
    for (const claim of [/>Push notifications</i, />Offline access</i, /with offline access/i, />Faster loading</i]) expect(prompt).not.toMatch(claim);
  });
});
