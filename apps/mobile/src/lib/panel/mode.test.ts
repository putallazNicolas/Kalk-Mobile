import { describe, expect, it } from '@jest/globals';

import { panelModeFor, sidebarCompact } from './mode';

describe('panelModeFor', () => {
  it('is the panel only on the web at 1024 or more', () => {
    expect(panelModeFor({ os: 'web', width: 1024, panelBuild: true })).toBe('panel');
    expect(panelModeFor({ os: 'web', width: 1440, panelBuild: false })).toBe('panel');
  });

  it('is the phone note on a narrow browser of the panel build', () => {
    expect(panelModeFor({ os: 'web', width: 1023, panelBuild: true })).toBe('placeholder');
  });

  it('keeps the phone app on a narrow web build that is not the panel (the dev preview)', () => {
    expect(panelModeFor({ os: 'web', width: 393, panelBuild: false })).toBe('phone');
  });

  it('never leaves the phone app on native, whatever the width', () => {
    for (const os of ['ios', 'android'])
      for (const panelBuild of [true, false])
        for (const width of [393, 1024, 1440])
          expect(panelModeFor({ os, width, panelBuild })).toBe('phone');
  });

  it('has an icons-only sidebar below 1280', () => {
    expect(sidebarCompact(1024)).toBe(true);
    expect(sidebarCompact(1279)).toBe(true);
    expect(sidebarCompact(1280)).toBe(false);
  });
});
