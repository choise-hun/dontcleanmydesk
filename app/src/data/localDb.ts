import { NotesError, type LocalDb } from './notes';

// TODO(stub): WP-7 expo-sqlite 어댑터
const unavailable = () => Promise.reject(new NotesError('unavailable'));

export const localDb: LocalDb = {
  open: unavailable,
  loadAll: unavailable,
  transact: unavailable,
  readFile: unavailable,
  exportAll: unavailable,
  requestPersist: async () => null,
};
