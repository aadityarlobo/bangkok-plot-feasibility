import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePending, waitReason } from './pending';

describe('presses made while loading', () => {
  beforeEach(() => usePending.setState({ site: false, map: false, queued: null }));

  it('say why the buttons wait', () => {
    expect(waitReason({ site: false, map: false })).toBe('Loading the site data');
    expect(waitReason({ site: true, map: false })).toBe('Loading the map');
    expect(waitReason({ site: true, map: true })).toBeNull();
  });

  it('are carried out once, as soon as the site data and the map are both ready', () => {
    const corners = vi.fn();
    usePending.getState().press(corners);
    usePending.getState().setReady('site');
    expect(corners).not.toHaveBeenCalled();
    usePending.getState().setReady('map');
    expect(corners).toHaveBeenCalledTimes(1);
    usePending.getState().setReady('map');
    expect(corners).toHaveBeenCalledTimes(1);
  });

  it('keep only the last press, and run at once when ready', () => {
    const example = vi.fn();
    const corners = vi.fn();
    usePending.getState().press(corners);
    usePending.getState().press(example);
    usePending.getState().setReady('map');
    usePending.getState().setReady('site');
    expect(corners).not.toHaveBeenCalled();
    expect(example).toHaveBeenCalledTimes(1);
    usePending.getState().press(corners);
    expect(corners).toHaveBeenCalledTimes(1);
  });
});
