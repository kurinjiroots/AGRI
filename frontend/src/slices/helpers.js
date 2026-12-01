import { createAsyncThunk } from '@reduxjs/toolkit';

// createAsyncThunk whose failures carry the service error as { message, status, data },
// so `dispatch(...).unwrap()` rejects with something a form can show.
export function thunk(type, run) {
  return createAsyncThunk(type, async (arg, api) => {
    try {
      return await run(arg, api);
    } catch (err) {
      return api.rejectWithValue({ message: err.message, status: err.status, data: err.data });
    }
  });
}

const keyOf = (arg) => JSON.stringify(arg ?? null);

// State for one piece of loaded data. `key` identifies the argument it was loaded for.
export const idle = () => ({ data: null, error: null, loading: false, key: null, requestId: null });

// Wires a load thunk to state[field]. Data is kept while the same thing reloads, cleared
// when something else is requested, and a slow old response never replaces a newer one.
export function addLoad(builder, loadThunk, field) {
  builder
    .addCase(loadThunk.pending, (state, { meta }) => {
      const key = keyOf(meta.arg);
      const data = state[field].key === key ? state[field].data : null;
      state[field] = { data, error: null, loading: true, key, requestId: meta.requestId };
    })
    .addCase(loadThunk.fulfilled, (state, { meta, payload }) => {
      if (state[field].requestId !== meta.requestId) return;
      state[field] = { ...state[field], data: payload, loading: false };
    })
    .addCase(loadThunk.rejected, (state, { meta, payload, error }) => {
      if (state[field].requestId !== meta.requestId) return;
      state[field] = { ...state[field], data: null, error: payload || { message: error.message }, loading: false };
    });
}

export { keyOf };
