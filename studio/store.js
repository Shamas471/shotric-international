import { useReducer, useCallback } from 'react';

const COALESCE_MS = 700;
const LIMIT = 100;

function reducer(s, a) {
  switch (a.type) {
    case 'set': {
      const next = typeof a.fn === 'function' ? a.fn(s.present) : a.fn;
      if (next === s.present) return s;
      const now = Date.now();
      const coalesce = a.key && a.key === s.key && now - s.t < COALESCE_MS;
      return { present: next, past: coalesce ? s.past : [...s.past, s.present].slice(-LIMIT), future: [], key: a.key || null, t: now };
    }
    case 'undo':
      if (!s.past.length) return s;
      return { present: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.present, ...s.future], key: null, t: 0 };
    case 'redo':
      if (!s.future.length) return s;
      return { present: s.future[0], past: [...s.past, s.present], future: s.future.slice(1), key: null, t: 0 };
    case 'load':
      return { present: a.design, past: [], future: [], key: null, t: 0 };
    case 'reset':
      return { present: a.design, past: [...s.past, s.present].slice(-LIMIT), future: [], key: null, t: 0 };
    default:
      return s;
  }
}

/** Design state with undo / redo. `set(fn, key)` coalesces rapid edits that share a key (slider drags). */
export function useDesign(initial) {
  const [s, dispatch] = useReducer(reducer, { present: initial, past: [], future: [], key: null, t: 0 });
  const set = useCallback((fn, key) => dispatch({ type: 'set', fn, key }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);
  const load = useCallback((design) => dispatch({ type: 'load', design }), []);
  const reset = useCallback((design) => dispatch({ type: 'reset', design }), []);
  return { design: s.present, set, undo, redo, load, reset, canUndo: s.past.length > 0, canRedo: s.future.length > 0 };
}
